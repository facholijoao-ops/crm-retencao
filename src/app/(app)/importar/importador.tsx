"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ResultadoImportacao } from "@/lib/database.types";
import { formatarNumero } from "@/lib/formato";
import type { AbaLida, ErroLinha, LinhaCliente, LinhaCompra } from "@/lib/importacao/layout";
import { gerarModelo, lerArquivos } from "@/lib/importacao/planilha";
import { validarClientes, validarCompras } from "@/lib/importacao/validacao";
import { criarClienteNavegador } from "@/lib/supabase/client";

// Lotes pequenos para cada chamada ao banco caber no tempo limite de uma requisição do Supabase.
const LOTE = 400;
const PREVIA = 20;

type Analise = {
  arquivos: string;
  clientes: AbaLida | null;
  compras: AbaLida | null;
  validosClientes: LinhaCliente[];
  validosCompras: LinhaCompra[];
  erros: ErroLinha[];
  avisos: string[];
};

type Relatorio = Omit<ResultadoImportacao, "erros"> & { erros: ErroLinha[]; linhasComErro: number };

function partes<T>(lista: T[], tamanho: number): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) r.push(lista.slice(i, i + tamanho));
  return r;
}

function ordenarErros(erros: ErroLinha[]) {
  return [...erros].sort((a, b) => a.aba.localeCompare(b.aba) || (a.linha ?? 0) - (b.linha ?? 0));
}

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

export function Importador() {
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [lendo, setLendo] = useState(false);
  const [progresso, setProgresso] = useState<{ feito: number; total: number } | null>(null);
  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const [falha, setFalha] = useState<string | null>(null);

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(e.target.files ?? []);
    setAnalise(null);
    setRelatorio(null);
    setFalha(null);
    if (!arquivos.length) return;
    setLendo(true);
    try {
      const lido = await lerArquivos(arquivos);
      const vc = lido.clientes ? validarClientes(lido.clientes) : { validas: [], erros: [] };
      const vp = lido.compras ? validarCompras(lido.compras) : { validas: [], erros: [] };
      const avisos = [...lido.avisos];
      if (!lido.clientes && !lido.compras) avisos.push("Não encontrei as abas clientes nem compras.");
      setAnalise({
        arquivos: arquivos.map((a) => a.name).join(", "),
        clientes: lido.clientes,
        compras: lido.compras,
        validosClientes: vc.validas,
        validosCompras: vp.validas,
        erros: ordenarErros([...vc.erros, ...vp.erros]),
        avisos,
      });
    } catch (err) {
      setFalha(`Não consegui ler o arquivo: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLendo(false);
    }
  }

  async function importar() {
    if (!analise) return;
    const supabase = criarClienteNavegador();
    const lotesClientes = partes(analise.validosClientes, LOTE);
    const lotesCompras = partes(analise.validosCompras, LOTE);
    const total = lotesClientes.length + lotesCompras.length;
    const soma: Relatorio = {
      clientes_criados: 0,
      clientes_atualizados: 0,
      clientes_sem_alteracao: 0,
      compras_novas: 0,
      compras_ignoradas: 0,
      clientes_recalculados: 0,
      erros: [...analise.erros],
      linhasComErro: 0,
    };
    setFalha(null);
    setProgresso({ feito: 0, total });

    // clientes antes das compras: a compra precisa achar o cliente recém-criado
    const chamadas = [
      ...lotesClientes.map((l) => ({ p_clientes: l, p_compras: [] })),
      ...lotesCompras.map((l) => ({ p_clientes: [], p_compras: l })),
    ];
    for (let i = 0; i < chamadas.length; i++) {
      const { data, error } = await supabase.rpc("importar_erp", chamadas[i]);
      if (error || !data) {
        setFalha(
          `A importação parou no lote ${i + 1} de ${total}: ${error?.message ?? "sem resposta"}. ` +
            "Os lotes anteriores já foram gravados; pode enviar o mesmo arquivo de novo, nada duplica.",
        );
        break;
      }
      const r = data as ResultadoImportacao;
      soma.clientes_criados += r.clientes_criados;
      soma.clientes_atualizados += r.clientes_atualizados;
      soma.clientes_sem_alteracao += r.clientes_sem_alteracao;
      soma.compras_novas += r.compras_novas;
      soma.compras_ignoradas += r.compras_ignoradas;
      soma.clientes_recalculados += r.clientes_recalculados;
      soma.erros.push(...r.erros);
      setProgresso({ feito: i + 1, total });
    }
    soma.erros = ordenarErros(soma.erros);
    soma.linhasComErro = soma.erros.length;
    setRelatorio(soma);
    setProgresso(null);
  }

  function baixarErros(erros: ErroLinha[]) {
    const linhas = [["aba", "linha", "motivo"], ...erros.map((e) => [e.aba, String(e.linha ?? ""), e.motivo])];
    const csv = linhas.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\r\n");
    baixar(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), "erros-importacao.csv");
  }

  const importando = progresso !== null;
  const totalValidas = (analise?.validosClientes.length ?? 0) + (analise?.validosCompras.length ?? 0);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="flex-1">
            <span className="sr-only">Arquivo do ERP</span>
            <Input
              type="file"
              accept=".xlsx,.csv"
              multiple
              onChange={aoEscolher}
              disabled={lendo || importando}
              aria-label="Arquivo do ERP"
            />
          </label>
          <Button variant="outline" onClick={async () => baixar(await gerarModelo(), "modelo-importacao-crm.xlsx")}>
            <Download /> Baixar modelo vazio
          </Button>
        </CardContent>
      </Card>

      {lendo && <p className="text-muted-foreground text-sm">Lendo o arquivo…</p>}
      {falha && <Alert variant="destructive">{falha}</Alert>}

      {analise && !relatorio && (
        <>
          {analise.avisos.map((a) => (
            <Alert key={a}>{a}</Alert>
          ))}
          <div className="grid gap-4 md:grid-cols-2">
            <Resumo titulo="Clientes" aba={analise.clientes} validas={analise.validosClientes.length} />
            <Resumo titulo="Compras" aba={analise.compras} validas={analise.validosCompras.length} />
          </div>

          {analise.clientes && <Previa titulo="Prévia · clientes" aba={analise.clientes} />}
          {analise.compras && <Previa titulo="Prévia · compras" aba={analise.compras} />}

          {analise.erros.length > 0 && (
            <ListaErros titulo="Linhas com erro (não serão gravadas)" erros={analise.erros} onBaixar={baixarErros} />
          )}

          <div className="bg-background sticky bottom-0 flex flex-col gap-2 border-t py-3 sm:flex-row sm:items-center">
            <Button size="lg" onClick={importar} disabled={importando || totalValidas === 0}>
              <Upload />
              {importando
                ? `Importando… lote ${progresso.feito} de ${progresso.total}`
                : `Importar ${formatarNumero(totalValidas)} linhas`}
            </Button>
            {analise.erros.length > 0 && (
              <span className="text-muted-foreground text-sm">
                As {formatarNumero(analise.erros.length)} linhas com erro ficam de fora.
              </span>
            )}
          </div>
        </>
      )}

      {relatorio && (
        <Card>
          <CardHeader>
            <CardTitle>Importação concluída</CardTitle>
            <CardDescription>{analise?.arquivos}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Numero rotulo="Clientes criados" valor={relatorio.clientes_criados} />
              <Numero rotulo="Clientes atualizados" valor={relatorio.clientes_atualizados} />
              <Numero rotulo="Clientes sem alteração" valor={relatorio.clientes_sem_alteracao} />
              <Numero rotulo="Compras novas" valor={relatorio.compras_novas} />
              <Numero rotulo="Compras já existentes (ignoradas)" valor={relatorio.compras_ignoradas} />
              <Numero rotulo="Linhas com erro" valor={relatorio.linhasComErro} destaque={relatorio.linhasComErro > 0} />
            </div>
            {relatorio.erros.length > 0 && (
              <ListaErros titulo="Linhas com erro" erros={relatorio.erros} onBaixar={baixarErros} />
            )}
            <Button
              variant="outline"
              onClick={() => {
                setAnalise(null);
                setRelatorio(null);
              }}
            >
              <FileSpreadsheet /> Importar outro arquivo
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Resumo({ titulo, aba, validas }: { titulo: string; aba: AbaLida | null; validas: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        <CardDescription>
          {aba
            ? `${formatarNumero(aba.linhas.length)} linhas · ${formatarNumero(validas)} prontas para importar`
            : "Aba não enviada"}
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function Previa({ titulo, aba }: { titulo: string; aba: AbaLida }) {
  const colunas = aba.cabecalho.filter(Boolean);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        <CardDescription>
          {aba.linhas.length > PREVIA ? `Primeiras ${PREVIA} de ${formatarNumero(aba.linhas.length)} linhas` : "Todas as linhas"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>linha</TableHead>
              {colunas.map((c) => (
                <TableHead key={c}>{c}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {aba.linhas.slice(0, PREVIA).map((l) => (
              <TableRow key={l.linha}>
                <TableCell className="text-muted-foreground">{l.linha}</TableCell>
                {colunas.map((c) => (
                  <TableCell key={c} className="whitespace-nowrap">
                    {l.valores[c]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function ListaErros({
  titulo,
  erros,
  onBaixar,
}: {
  titulo: string;
  erros: ErroLinha[];
  onBaixar: (erros: ErroLinha[]) => void;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-destructive">
          {titulo} · {formatarNumero(erros.length)}
        </CardTitle>
        <Button variant="outline" size="sm" onClick={() => onBaixar(erros)}>
          <Download /> Baixar
        </Button>
      </CardHeader>
      <CardContent>
        <div className="max-h-80 overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Aba</TableHead>
                <TableHead>Linha</TableHead>
                <TableHead>Motivo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {erros.map((e, i) => (
                <TableRow key={`${e.aba}-${e.linha}-${i}`}>
                  <TableCell>{e.aba}</TableCell>
                  <TableCell>{e.linha ?? "—"}</TableCell>
                  <TableCell>{e.motivo}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function Numero({ rotulo, valor, destaque }: { rotulo: string; valor: number; destaque?: boolean }) {
  return (
    <div className="bg-muted rounded-lg px-3 py-2">
      <div className="text-muted-foreground text-xs">{rotulo}</div>
      <div className={destaque ? "text-destructive text-lg font-semibold" : "text-lg font-semibold"}>
        {formatarNumero(valor)}
      </div>
    </div>
  );
}
