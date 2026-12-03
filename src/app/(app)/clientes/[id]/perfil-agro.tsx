"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, Pencil, Plus, Sprout, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EtapaSafra } from "@/lib/database.types";
import { capitalizar, formatarData, formatarMoeda, formatarMoedaCurta, formatarNumero } from "@/lib/formato";
import { lerValorBr } from "@/lib/importacao/validacao";
import { calcularPotencial, ROTULO_ETAPA_SAFRA, type CulturaTicket } from "@/lib/safra";
import { cn } from "@/lib/utils";

import { salvarPerfilAgro } from "./acoes";

export type JanelaCliente = { cultura: string; etapa: EtapaSafra; inicio: string; dias: number; faixa: string };

type Props = {
  clienteId: string;
  cultura: string | null;
  culturas: string[];
  area: number | null;
  cabecas: number | null;
  comprado12m: number;
  tabela: CulturaTicket[];
  janelas: JanelaCliente[];
};

function numeroBr(v: number | null) {
  return v === null ? "" : String(v).replace(".", ",");
}

/** Lavoura, rebanho, potencial de compra (share of wallet) e próximas janelas de compra do cliente. */
export function PerfilAgro(p: Props) {
  const [editando, setEditando] = useState(false);
  const potencial = calcularPotencial(p.culturas, p.area, p.cabecas, p.tabela);
  const share = potencial ? Math.min(1, p.comprado12m / potencial) : null;
  const temGado = p.culturas.some((c) => p.tabela.find((t) => t.nome === c)?.base === "cabeca");
  const temLavoura = p.culturas.some((c) => p.tabela.find((t) => t.nome === c)?.base !== "cabeca");

  return (
    <section className="bg-card rounded-xl border">
      <div className="flex items-center gap-3 border-b px-4 py-3 md:px-5">
        <Sprout className="text-muted-foreground size-5" />
        <h2 className="flex-1 font-semibold">Lavoura e potencial</h2>
        {!editando && (
          <Button size="sm" variant="outline" onClick={() => setEditando(true)}>
            <Pencil /> Editar
          </Button>
        )}
      </div>

      {editando ? (
        <FormPerfil {...p} aoFechar={() => setEditando(false)} />
      ) : (
        <div className="space-y-4 p-4 md:p-5">
          {p.culturas.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Sem culturas cadastradas. Informe as culturas e a área para calcular o potencial e avisar antes das
              janelas de compra.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {p.culturas.map((c) => (
                <span
                  key={c}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-sm",
                    c === p.cultura ? "bg-primary text-primary-foreground font-medium" : "bg-muted",
                  )}
                >
                  {capitalizar(c)}
                  {c === p.cultura && " · safra principal"}
                </span>
              ))}
            </div>
          )}

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(temLavoura || !temGado) && (
              <Dado rotulo="Área plantada">{p.area !== null ? `${formatarNumero(p.area)} ha` : "—"}</Dado>
            )}
            {(temGado || p.cabecas !== null) && (
              <Dado rotulo="Cabeças de gado">{p.cabecas !== null ? formatarNumero(p.cabecas) : "—"}</Dado>
            )}
            <Dado rotulo="Potencial por ano">{potencial ? formatarMoedaCurta(potencial) : "—"}</Dado>
            <Dado rotulo="Comprou nos últimos 12 meses">{formatarMoedaCurta(p.comprado12m)}</Dado>
          </dl>

          {potencial ? (
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span>
                  <b className="tabular-nums">{Math.round((share ?? 0) * 100)}%</b> do potencial compra com a gente
                </span>
                {share !== null && share < 1 && (
                  <span className="text-muted-foreground tabular-nums">
                    faltam {formatarMoedaCurta(potencial - p.comprado12m)}
                  </span>
                )}
              </div>
              <div
                className="bg-muted h-2.5 overflow-hidden rounded-full"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round((share ?? 0) * 100)}
                aria-label="Share of wallet"
              >
                <div
                  className={cn("h-full rounded-full", (share ?? 0) < 0.3 ? "bg-alerta" : "bg-primary")}
                  style={{ width: `${Math.max(2, (share ?? 0) * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            p.culturas.length > 0 && (
              <p className="text-muted-foreground text-sm">
                Informe a {temGado && !temLavoura ? "quantidade de cabeças" : "área plantada"} para calcular o
                potencial.
              </p>
            )
          )}

          {p.janelas.length > 0 && (
            <div>
              <h3 className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                <CalendarRange className="size-3.5" /> Próximas janelas de compra
              </h3>
              <ul className="divide-y rounded-lg border text-sm">
                {p.janelas.map((j) => (
                  <li key={`${j.cultura}-${j.etapa}`} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium">{ROTULO_ETAPA_SAFRA[j.etapa]}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {capitalizar(j.cultura)} · {j.faixa}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                        j.dias <= 30 ? "bg-alerta-suave text-alerta" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {j.dias === 0 ? "começa hoje" : `${formatarData(j.inicio)} · em ${j.dias} dias`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function FormPerfil(p: Props & { aoFechar: () => void }) {
  const router = useRouter();
  const [culturas, setCulturas] = useState<string[]>(p.culturas);
  const [principal, setPrincipal] = useState<string | null>(p.cultura);
  const [area, setArea] = useState(numeroBr(p.area));
  const [cabecas, setCabecas] = useState(p.cabecas === null ? "" : String(p.cabecas));
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const areaNum = area.trim() ? lerValorBr(area) : null;
  const cabNum = cabecas.trim() ? lerValorBr(cabecas) : null;
  const previa = calcularPotencial(culturas, areaNum, cabNum, p.tabela);
  const conhecidas = p.tabela.map((t) => t.nome).filter((n) => !culturas.includes(n));

  function alternar(c: string) {
    setCulturas((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));
  }
  function adicionar() {
    const c = nova.trim().toLowerCase();
    if (c && !culturas.includes(c)) setCulturas((l) => [...l, c]);
    setNova("");
  }
  function salvar() {
    setErro(null);
    if (area.trim() && areaNum === null) return setErro("Área inválida. Use números, ex.: 1.250,5");
    if (cabecas.trim() && cabNum === null) return setErro("Cabeças inválidas. Use números inteiros.");
    iniciar(async () => {
      const r = await salvarPerfilAgro({
        clienteId: p.clienteId,
        cultura: principal,
        culturas,
        area_ha: areaNum,
        cabecas: cabNum,
      });
      if (!r?.ok) setErro(r?.mensagem ?? "Não foi possível salvar.");
      else {
        p.aoFechar();
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4 p-4 md:p-5">
      <div>
        <div className="text-muted-foreground mb-1.5 text-xs">
          Culturas e atividades (toque na estrela para a safra principal)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {culturas.map((c) => (
            <span
              key={c}
              className={cn(
                "inline-flex items-center overflow-hidden rounded-full border text-sm",
                c === principal ? "border-primary bg-primary text-primary-foreground" : "bg-muted",
              )}
            >
              <button
                type="button"
                onClick={() => setPrincipal(c)}
                className="px-2.5 py-1"
                aria-pressed={c === principal}
                title="Marcar como safra principal"
              >
                {c === principal ? "★ " : ""}
                {capitalizar(c)}
              </button>
              <button
                type="button"
                onClick={() => alternar(c)}
                className="hover:bg-black/10 py-1 pr-2 pl-1"
                aria-label={`Tirar ${c}`}
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          {conhecidas.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => alternar(c)}
              className="text-muted-foreground hover:bg-muted inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-sm"
            >
              <Plus className="size-3.5" />
              {capitalizar(c)}
            </button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <Input
            value={nova}
            onChange={(e) => setNova(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                adicionar();
              }
            }}
            placeholder="Outra cultura (ex.: feijão)"
            className="max-w-xs"
            maxLength={40}
          />
          <Button type="button" variant="outline" onClick={adicionar} disabled={!nova.trim()}>
            Adicionar
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground text-xs">Área plantada (ha)</span>
          <Input value={area} onChange={(e) => setArea(e.target.value)} inputMode="decimal" placeholder="Ex.: 850" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground text-xs">Cabeças de gado</span>
          <Input
            value={cabecas}
            onChange={(e) => setCabecas(e.target.value)}
            inputMode="numeric"
            placeholder="Ex.: 400"
          />
        </label>
        <div className="space-y-1 text-sm">
          <span className="text-muted-foreground text-xs">Potencial por ano</span>
          <div className="flex h-9 items-center font-semibold tabular-nums">{previa ? formatarMoeda(previa) : "—"}</div>
        </div>
      </div>

      {erro && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-lg px-3 py-2 text-sm">
          {erro}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={p.aoFechar} disabled={pendente}>
          Cancelar
        </Button>
        <Button onClick={salvar} disabled={pendente}>
          {pendente ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </div>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
