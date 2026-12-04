"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Package,
  RefreshCw,
  UserPlus,
} from "lucide-react";

import { KpiCard } from "@/components/kpi-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type {
  ResultadoImportacao,
  ResultadoImportacaoCredito,
  ResultadoImportacaoPerfil,
  ResultadoImportacaoProdutos,
} from "@/lib/database.types";
import { formatarDataHora, formatarNumero } from "@/lib/formato";
import { dicaErro } from "@/lib/importacao/dicas";
import type { AbaLida, ErroLinha, LinhaCliente, LinhaCompra, LinhaProduto, LinhaTitulo } from "@/lib/importacao/layout";
import { gerarModelo, lerArquivos } from "@/lib/importacao/planilha";
import { validarClientes, validarCompras, validarProdutos, validarTitulos } from "@/lib/importacao/validacao";
import { criarClienteNavegador } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

// Lotes pequenos para cada chamada ao banco caber no tempo limite de uma requisição do Supabase.
const LOTE = 400;
const PREVIA = 20;

type Analise = {
  arquivos: string;
  clientes: AbaLida | null;
  compras: AbaLida | null;
  produtos: AbaLida | null;
  titulos: AbaLida | null;
  validosClientes: LinhaCliente[];
  validosCompras: LinhaCompra[];
  validosProdutos: LinhaProduto[];
  validosTitulos: LinhaTitulo[];
  novos: number;
  existentes: number;
  erros: ErroLinha[];
  avisos: string[];
};

type Relatorio = Omit<ResultadoImportacao, "erros"> &
  Omit<ResultadoImportacaoProdutos, "erros"> &
  Omit<ResultadoImportacaoPerfil, "erros"> &
  Omit<ResultadoImportacaoCredito, "erros"> & { erros: ErroLinha[]; concluidaEm: string };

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

/** Quantos códigos da planilha já existem no banco (para a prévia "novos x atualizações"). */
async function contarExistentes(codigos: string[]) {
  const supabase = criarClienteNavegador();
  let existentes = 0;
  for (const lote of partes(codigos, 200)) {
    const { count } = await supabase
      .from("clientes")
      .select("id", { count: "exact", head: true })
      .in("codigo_erp", lote);
    existentes += count ?? 0;
  }
  return existentes;
}

export function Importador() {
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [lendo, setLendo] = useState(false);
  const [progresso, setProgresso] = useState<{ feito: number; total: number } | null>(null);
  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const [falha, setFalha] = useState<string | null>(null);

  const etapa = relatorio ? 3 : analise ? 2 : 1;

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    setAnalise(null);
    setRelatorio(null);
    setFalha(null);
    if (!arquivos.length) return;
    setLendo(true);
    try {
      const lido = await lerArquivos(arquivos);
      const vc = lido.clientes ? validarClientes(lido.clientes) : { validas: [], erros: [] };
      const vp = lido.compras ? validarCompras(lido.compras) : { validas: [], erros: [] };
      const vprod = lido.produtos ? validarProdutos(lido.produtos) : { validas: [], erros: [] };
      const vtit = lido.titulos ? validarTitulos(lido.titulos) : { validas: [], erros: [] };
      const avisos = [...lido.avisos];
      if (!lido.clientes && !lido.compras && !lido.produtos && !lido.titulos)
        avisos.push("Não encontrei as abas clientes, compras, produtos nem titulos.");
      const existentes = await contarExistentes(vc.validas.map((c) => c.codigo_erp));
      setAnalise({
        arquivos: arquivos.map((a) => a.name).join(", "),
        clientes: lido.clientes,
        compras: lido.compras,
        produtos: lido.produtos,
        titulos: lido.titulos,
        validosClientes: vc.validas,
        validosCompras: vp.validas,
        validosProdutos: vprod.validas,
        validosTitulos: vtit.validas,
        novos: vc.validas.length - existentes,
        existentes,
        erros: ordenarErros([...vc.erros, ...vp.erros, ...vprod.erros, ...vtit.erros]),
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
    const comPerfil = analise.validosClientes
      .filter((c) => c.culturas || c.area_ha || c.cabecas || c.latitude)
      .map((c) => ({
        linha: c.linha,
        codigo_erp: c.codigo_erp,
        culturas: c.culturas,
        area_ha: c.area_ha,
        cabecas: c.cabecas,
        latitude: c.latitude,
        longitude: c.longitude,
      }));
    const comLimite = analise.validosClientes
      .filter((c) => c.limite_credito)
      .map((c) => ({ linha: c.linha, codigo_erp: c.codigo_erp, limite_credito: c.limite_credito }));
    const chamadas: (
      | { p_clientes: unknown[]; p_compras: unknown[] }
      | { p_produtos: unknown[] }
      | { p_linhas: unknown[] }
      | { p_limites: unknown[]; p_titulos: unknown[] }
    )[] = [
      // catálogo primeiro (independente); clientes antes das compras: a compra precisa achar o cliente recém-criado
      ...partes(analise.validosProdutos, LOTE).map((l) => ({ p_produtos: l })),
      ...partes(analise.validosClientes, LOTE).map((l) => ({ p_clientes: l, p_compras: [] })),
      // culturas, área e cabeças depois que o cliente existe
      ...partes(comPerfil, LOTE).map((l) => ({ p_linhas: l })),
      ...partes(analise.validosCompras, LOTE).map((l) => ({ p_clientes: [], p_compras: l })),
      // crédito por último: limite e contas a receber recalculam a situação de cada cliente
      ...partes(comLimite, LOTE).map((l) => ({ p_limites: l, p_titulos: [] })),
      ...partes(analise.validosTitulos, LOTE).map((l) => ({ p_limites: [], p_titulos: l })),
    ];
    const soma: Relatorio = {
      clientes_criados: 0,
      clientes_atualizados: 0,
      clientes_sem_alteracao: 0,
      compras_novas: 0,
      compras_ignoradas: 0,
      clientes_recalculados: 0,
      produtos_criados: 0,
      produtos_atualizados: 0,
      perfis_atualizados: 0,
      limites_atualizados: 0,
      titulos_novos: 0,
      titulos_atualizados: 0,
      erros: [...analise.erros],
      concluidaEm: "",
    };
    setFalha(null);
    setProgresso({ feito: 0, total: chamadas.length });

    for (let i = 0; i < chamadas.length; i++) {
      const chamada = chamadas[i];
      const { data, error } =
        "p_produtos" in chamada
          ? await supabase.rpc("importar_produtos", chamada)
          : "p_linhas" in chamada
            ? await supabase.rpc("importar_perfil_agro", chamada)
            : "p_titulos" in chamada
              ? await supabase.rpc("importar_credito", chamada)
              : await supabase.rpc("importar_erp", chamada);
      if (error || !data) {
        setFalha(
          `A importação parou no lote ${i + 1} de ${chamadas.length}: ${error?.message ?? "sem resposta"}. ` +
            "Os lotes anteriores já foram gravados; pode enviar o mesmo arquivo de novo, nada duplica.",
        );
        break;
      }
      if ("p_linhas" in chamada) {
        const rl = data as ResultadoImportacaoPerfil;
        soma.perfis_atualizados += rl.perfis_atualizados;
        // cliente com erro na aba já aparece no relatório; não repete "não encontrado"
        soma.erros.push(...rl.erros.filter((e) => !/não encontrado/.test(e.motivo)));
        setProgresso({ feito: i + 1, total: chamadas.length });
        continue;
      }
      if ("p_titulos" in chamada) {
        const rc = data as ResultadoImportacaoCredito;
        soma.limites_atualizados += rc.limites_atualizados;
        soma.titulos_novos += rc.titulos_novos;
        soma.titulos_atualizados += rc.titulos_atualizados;
        // cliente com erro na aba clientes já aparece no relatório; não repete "não encontrado" do limite
        soma.erros.push(...rc.erros.filter((e) => e.aba === "titulos" || !/não encontrado/.test(e.motivo)));
        setProgresso({ feito: i + 1, total: chamadas.length });
        continue;
      }
      if ("p_produtos" in chamada) {
        const rp = data as ResultadoImportacaoProdutos;
        soma.produtos_criados += rp.produtos_criados;
        soma.produtos_atualizados += rp.produtos_atualizados;
        soma.erros.push(...rp.erros);
        setProgresso({ feito: i + 1, total: chamadas.length });
        continue;
      }
      const r = data as ResultadoImportacao;
      soma.clientes_criados += r.clientes_criados;
      soma.clientes_atualizados += r.clientes_atualizados;
      soma.clientes_sem_alteracao += r.clientes_sem_alteracao;
      soma.compras_novas += r.compras_novas;
      soma.compras_ignoradas += r.compras_ignoradas;
      soma.clientes_recalculados += r.clientes_recalculados;
      soma.erros.push(...r.erros);
      setProgresso({ feito: i + 1, total: chamadas.length });
    }
    soma.erros = ordenarErros(soma.erros);
    soma.concluidaEm = new Date().toISOString();
    setRelatorio(soma);
    setProgresso(null);
  }

  function baixarErros(erros: ErroLinha[]) {
    const linhas = [
      ["aba", "linha", "motivo", "como corrigir"],
      ...erros.map((e) => [e.aba, String(e.linha ?? ""), e.motivo, dicaErro(e.motivo)]),
    ];
    const csv = linhas.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\r\n");
    baixar(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), "erros-importacao.csv");
  }

  function recomecar() {
    setAnalise(null);
    setRelatorio(null);
    setFalha(null);
  }

  const importando = progresso !== null;
  const totalValidas =
    (analise?.validosClientes.length ?? 0) +
    (analise?.validosCompras.length ?? 0) +
    (analise?.validosProdutos.length ?? 0) +
    (analise?.validosTitulos.length ?? 0);

  return (
    <div className="space-y-5">
      <Etapas atual={etapa} />

      {falha && <Alert variant="destructive">{falha}</Alert>}

      {etapa === 1 && (
        <section className="bg-card space-y-4 rounded-xl border p-5">
          <TituloEtapa n={1} titulo="Escolher arquivo">
            Um .xlsx com as abas <b>clientes</b> e <b>compras</b> (e, se quiser, <b>produtos</b> e <b>titulos</b> a
            receber), ou os .csv. Nada é gravado antes da revisão.
          </TituloEtapa>
          <label
            className={cn(
              "hover:bg-muted/40 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center",
              lendo && "pointer-events-none opacity-60",
            )}
          >
            <CloudUpload className="text-primary size-10" />
            <span className="font-semibold">{lendo ? "Lendo o arquivo…" : "Clique para escolher a planilha"}</span>
            <span className="text-muted-foreground text-sm">.xlsx ou .csv · importar de novo não duplica compras</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              multiple
              onChange={aoEscolher}
              className="sr-only"
              disabled={lendo}
            />
          </label>
          <Button variant="outline" onClick={async () => baixar(await gerarModelo(), "modelo-importacao-crm.xlsx")}>
            <Download /> Baixar modelo vazio
          </Button>
        </section>
      )}

      {etapa === 2 && analise && (
        <>
          <section className="bg-card space-y-4 rounded-xl border p-5">
            <TituloEtapa n={2} titulo="Revisar e confirmar">
              {analise.arquivos}
            </TituloEtapa>
            {analise.avisos.map((a) => (
              <Alert key={a}>{a}</Alert>
            ))}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard
                rotulo="Novos clientes"
                valor={formatarNumero(analise.novos)}
                tom="sucesso"
                icone={<UserPlus />}
              />
              <KpiCard
                rotulo="Atualizações"
                valor={formatarNumero(analise.existentes)}
                tom="sucesso"
                icone={<RefreshCw />}
              />
              <KpiCard rotulo="Compras" valor={formatarNumero(analise.validosCompras.length)} icone={<Package />} />
              <KpiCard
                rotulo="Linhas com erro"
                valor={formatarNumero(analise.erros.length)}
                tom={analise.erros.length ? "perigo" : "neutro"}
                icone={<AlertTriangle />}
              />
            </div>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="bg-sucesso-suave flex flex-1 gap-2 rounded-lg px-4 py-3 text-sm">
                <Info className="text-sucesso mt-0.5 size-4 shrink-0" />
                <span>
                  Você vai importar <b>{formatarNumero(totalValidas)} linhas</b> ({formatarNumero(analise.novos)}{" "}
                  clientes novos, {formatarNumero(analise.existentes)} atualizações e{" "}
                  {formatarNumero(analise.validosCompras.length)} compras
                  {analise.validosProdutos.length > 0 &&
                    `, ${formatarNumero(analise.validosProdutos.length)} produtos do catálogo`}
                  {analise.validosTitulos.length > 0 &&
                    `, ${formatarNumero(analise.validosTitulos.length)} títulos a receber`}
                  ). Compras que já existem são ignoradas.
                  {analise.erros.length > 0 &&
                    ` As ${formatarNumero(analise.erros.length)} linhas com erro ficam de fora.`}
                </span>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="lg" onClick={recomecar} disabled={importando}>
                  <ArrowLeft /> Outro arquivo
                </Button>
                <Button size="lg" onClick={importar} disabled={importando || totalValidas === 0}>
                  <CloudUpload />
                  {importando
                    ? `Importando… ${progresso.feito} de ${progresso.total}`
                    : `Importar ${formatarNumero(totalValidas)} linhas`}
                </Button>
              </div>
            </div>
          </section>

          {analise.erros.length > 0 && (
            <RelatorioErros
              titulo="Linhas com erro (não serão gravadas)"
              erros={analise.erros}
              onBaixar={baixarErros}
            />
          )}
          {analise.clientes && <Previa titulo="Prévia · clientes" aba={analise.clientes} />}
          {analise.compras && <Previa titulo="Prévia · compras" aba={analise.compras} />}
          {analise.produtos && <Previa titulo="Prévia · produtos" aba={analise.produtos} />}
          {analise.titulos && <Previa titulo="Prévia · títulos a receber" aba={analise.titulos} />}
        </>
      )}

      {etapa === 3 && relatorio && (
        <>
          <section className="bg-card space-y-4 rounded-xl border p-5">
            <div className="flex flex-wrap items-start gap-4">
              <span
                className={cn(
                  falha ? "bg-perigo-suave" : "bg-sucesso-suave",
                  "flex size-12 items-center justify-center rounded-full",
                )}
              >
                {falha ? (
                  <AlertTriangle className="text-perigo size-7" />
                ) : (
                  <CheckCircle2 className="text-sucesso size-7" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-bold">{falha ? "Importação interrompida" : "Importação concluída"}</h2>
                <p className="text-muted-foreground text-sm">
                  {falha
                    ? "Só o que aparece abaixo foi gravado. Envie o mesmo arquivo de novo para terminar."
                    : "Os dados válidos foram gravados e o ritmo de compra dos clientes foi recalculado."}
                </p>
              </div>
              <div className="text-muted-foreground text-right text-xs">
                {falha ? "Parou em" : "Concluída em"} {formatarDataHora(relatorio.concluidaEm)}
                <br />
                Arquivo: {analise?.arquivos}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <KpiCard
                rotulo="Novos clientes"
                valor={formatarNumero(relatorio.clientes_criados)}
                tom="sucesso"
                icone={<UserPlus />}
              />
              <KpiCard
                rotulo="Atualizações"
                valor={formatarNumero(relatorio.clientes_atualizados)}
                icone={<RefreshCw />}
              />
              <KpiCard
                rotulo="Compras novas"
                valor={formatarNumero(relatorio.compras_novas)}
                tom="sucesso"
                icone={<Package />}
              />
              <KpiCard rotulo="Já existiam" valor={formatarNumero(relatorio.compras_ignoradas)} icone={<Check />} />
              <KpiCard
                rotulo="Com erro"
                valor={formatarNumero(relatorio.erros.length)}
                tom={relatorio.erros.length ? "perigo" : "neutro"}
                icone={<AlertTriangle />}
              />
            </div>
            {relatorio.produtos_criados + relatorio.produtos_atualizados > 0 && (
              <p className="text-muted-foreground text-sm">
                Catálogo: {formatarNumero(relatorio.produtos_criados)} produtos novos e{" "}
                {formatarNumero(relatorio.produtos_atualizados)} atualizados.
              </p>
            )}
            {relatorio.limites_atualizados + relatorio.titulos_novos + relatorio.titulos_atualizados > 0 && (
              <p className="text-muted-foreground text-sm">
                Crédito: limite atualizado em {formatarNumero(relatorio.limites_atualizados)} clientes,{" "}
                {formatarNumero(relatorio.titulos_novos)} títulos novos e{" "}
                {formatarNumero(relatorio.titulos_atualizados)} atualizados (pagamentos e vencimentos).
              </p>
            )}
            {relatorio.perfis_atualizados > 0 && (
              <p className="text-muted-foreground text-sm">
                Culturas, área ou cabeças atualizadas em {formatarNumero(relatorio.perfis_atualizados)} clientes.
              </p>
            )}
            {relatorio.clientes_sem_alteracao > 0 && (
              <p className="text-muted-foreground text-sm">
                {formatarNumero(relatorio.clientes_sem_alteracao)} clientes da planilha já estavam iguais no CRM.
              </p>
            )}
            <Button variant="outline" onClick={recomecar}>
              <FileSpreadsheet /> Importar outro arquivo
            </Button>
          </section>
          {relatorio.erros.length > 0 && (
            <RelatorioErros titulo="Relatório de erros" erros={relatorio.erros} onBaixar={baixarErros} />
          )}
        </>
      )}
    </div>
  );
}

function Etapas({ atual }: { atual: number }) {
  const nomes = ["Escolher arquivo", "Revisar", "Resultado"];
  return (
    <ol className="flex items-center gap-2 text-sm">
      {nomes.map((nome, i) => {
        const n = i + 1;
        const feito = n < atual;
        return (
          <li key={nome} className="flex flex-1 items-center gap-2 last:flex-none">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full border-2 font-semibold",
                feito && "border-sucesso text-sucesso",
                n === atual && "bg-primary border-primary text-primary-foreground",
                n > atual && "text-muted-foreground",
              )}
            >
              {feito ? <Check className="size-4" /> : n}
            </span>
            <span
              className={cn(
                "hidden whitespace-nowrap sm:inline",
                n === atual ? "font-semibold" : "text-muted-foreground",
              )}
            >
              {nome}
            </span>
            {n < nomes.length && <span className="bg-border h-px flex-1" />}
          </li>
        );
      })}
    </ol>
  );
}

function TituloEtapa({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full font-semibold">
        {n}
      </span>
      <div>
        <h2 className="text-lg font-bold">{titulo}</h2>
        <p className="text-muted-foreground text-sm">{children}</p>
      </div>
    </div>
  );
}

function Previa({ titulo, aba }: { titulo: string; aba: AbaLida }) {
  const colunas = aba.cabecalho.filter(Boolean);
  return (
    <section className="bg-card rounded-xl border">
      <div className="px-5 pt-4 pb-2">
        <h3 className="font-semibold">{titulo}</h3>
        <p className="text-muted-foreground text-sm">
          {aba.linhas.length > PREVIA
            ? `Primeiras ${PREVIA} de ${formatarNumero(aba.linhas.length)} linhas`
            : "Todas as linhas"}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">linha</th>
              {colunas.map((c) => (
                <th key={c} className="px-3 py-2 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {aba.linhas.slice(0, PREVIA).map((l) => (
              <tr key={l.linha}>
                <td className="text-muted-foreground px-3 py-2">{l.linha}</td>
                {colunas.map((c) => (
                  <td key={c} className="px-3 py-2 whitespace-nowrap">
                    {l.valores[c]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RelatorioErros({
  titulo,
  erros,
  onBaixar,
}: {
  titulo: string;
  erros: ErroLinha[];
  onBaixar: (erros: ErroLinha[]) => void;
}) {
  return (
    <section className="bg-card rounded-xl border">
      <div className="flex items-start gap-3 px-5 pt-4 pb-3">
        <FileText className="text-muted-foreground mt-0.5 size-5" />
        <div className="flex-1">
          <h3 className="font-semibold">
            {titulo} <span className="text-muted-foreground font-normal">({formatarNumero(erros.length)} linhas)</span>
          </h3>
          <p className="text-muted-foreground text-sm">O que impediu cada linha de entrar e como corrigir.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onBaixar(erros)}>
          <Download /> Baixar (CSV)
        </Button>
      </div>
      {/* computador */}
      <div className="hidden max-h-96 overflow-y-auto md:block">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground bg-muted/50 sticky top-0 text-left">
            <tr>
              <th className="px-4 py-2 font-medium">Linha</th>
              <th className="px-4 py-2 font-medium">Aba</th>
              <th className="px-4 py-2 font-medium">Motivo</th>
              <th className="px-4 py-2 font-medium">Como corrigir</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {erros.map((e, i) => (
              <tr key={`${e.aba}-${e.linha}-${i}`}>
                <td className="px-4 py-2 tabular-nums">{e.linha ?? "—"}</td>
                <td className="px-4 py-2">
                  <span className="bg-muted rounded px-1.5 py-0.5 text-xs">{e.aba}</span>
                </td>
                <td className="px-4 py-2">
                  <span className="text-perigo inline-flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {e.motivo}
                  </span>
                </td>
                <td className="text-muted-foreground px-4 py-2">{dicaErro(e.motivo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* celular */}
      <ul className="max-h-[28rem] space-y-2 overflow-y-auto px-3 pb-3 md:hidden">
        {erros.map((e, i) => (
          <li key={`${e.aba}-${e.linha}-${i}`} className="rounded-lg border p-3 text-sm">
            <div className="flex items-center gap-2 font-semibold">
              Linha {e.linha ?? "—"}
              <span className="bg-muted rounded px-1.5 py-0.5 text-xs font-normal">{e.aba}</span>
            </div>
            <div className="text-perigo mt-1">{e.motivo}</div>
            <div className="text-muted-foreground mt-0.5">{dicaErro(e.motivo)}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
