"use client";

import { useActionState, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { CalendarioSafra, Cultura } from "@/lib/database.types";
import { ETAPAS_SAFRA, MESES_CURTOS, mesesDaJanela, ROTULO_ETAPA_SAFRA } from "@/lib/safra";
import { cn } from "@/lib/utils";

import type { EstadoAcao } from "../acoes";
import { excluirJanela, salvarCultura, salvarJanela } from "./acoes";

type Opcao = { id: string; nome: string };

function Mensagem({ estado }: { estado: EstadoAcao }) {
  if (!estado) return null;
  return (
    <p role="status" className={cn("text-sm", estado.ok ? "text-primary" : "text-destructive")}>
      {estado.mensagem}
    </p>
  );
}

function ticketBr(v: number) {
  return String(Number(v)).replace(".", ",");
}

/** Nome, base (hectare ou cabeça) e ticket médio anual da cultura. */
export function FormCultura({ cultura }: { cultura: Cultura | null }) {
  const [estado, acao, pendente] = useActionState(salvarCultura, null);
  return (
    <form action={acao} className="grid items-end gap-2 sm:grid-cols-[1fr_9rem_9rem_auto]">
      <input type="hidden" name="original" value={cultura?.nome ?? ""} />
      <label className="space-y-1">
        <span className="text-muted-foreground text-xs">{cultura ? "Cultura" : "Nova cultura"}</span>
        <Input name="nome" defaultValue={cultura?.nome ?? ""} placeholder="Ex.: feijão" required maxLength={40} />
      </label>
      <label className="space-y-1">
        <span className="text-muted-foreground text-xs">Potencial por</span>
        <NativeSelect name="base" defaultValue={cultura?.base ?? "ha"} className="h-9">
          <option value="ha">hectare</option>
          <option value="cabeca">cabeça</option>
        </NativeSelect>
      </label>
      <label className="space-y-1">
        <span className="text-muted-foreground text-xs">Ticket médio/ano (R$)</span>
        <Input
          name="ticket_medio"
          inputMode="decimal"
          defaultValue={cultura ? ticketBr(cultura.ticket_medio) : ""}
          placeholder="Ex.: 2500"
          className="tabular-nums"
          required
        />
      </label>
      <Button type="submit" variant={cultura ? "outline" : "default"} disabled={pendente}>
        {cultura ? "Salvar" : "Criar"}
      </Button>
      {estado && (
        <div className="sm:col-span-4">
          <Mensagem estado={estado} />
        </div>
      )}
    </form>
  );
}

/** Faixa de 12 meses começando no início da safra; meses da janela pintados. */
export function LinhaDoTempo({
  inicio,
  fim,
  compra,
  inicioSafra,
}: {
  inicio: number;
  fim: number;
  compra: boolean;
  inicioSafra: number;
}) {
  const meses = new Set(mesesDaJanela(inicio, fim));
  const ordem = Array.from({ length: 12 }, (_, i) => ((inicioSafra - 1 + i) % 12) + 1);
  return (
    <div className="grid grid-cols-12 gap-0.5" aria-hidden>
      {ordem.map((m) => (
        <div
          key={m}
          className={cn(
            "h-2.5 rounded-sm",
            meses.has(m) ? (compra ? "bg-primary" : "bg-muted-foreground/40") : "bg-muted",
          )}
          title={MESES_CURTOS[m - 1]}
        />
      ))}
    </div>
  );
}

export function CabecalhoMeses({ inicioSafra }: { inicioSafra: number }) {
  const ordem = Array.from({ length: 12 }, (_, i) => ((inicioSafra - 1 + i) % 12) + 1);
  return (
    <div className="text-muted-foreground grid grid-cols-12 gap-0.5 text-center text-[0.65rem]">
      {ordem.map((m) => (
        <span key={m}>{MESES_CURTOS[m - 1]}</span>
      ))}
    </div>
  );
}

/** Uma janela do calendário: etapa, meses, região e se é janela de compra. */
export function FormJanela({
  janela,
  cultura,
  regioes,
  inicioSafra,
}: {
  janela: CalendarioSafra | null;
  cultura: string;
  regioes: Opcao[];
  inicioSafra: number;
}) {
  const [estado, acao, pendente] = useActionState(salvarJanela, null);
  const [excluindo, iniciar] = useTransition();
  const [erroExcluir, setErroExcluir] = useState<string | null>(null);
  const [inicio, setInicio] = useState(janela?.mes_inicio ?? 1);
  const [fim, setFim] = useState(janela?.mes_fim ?? 2);
  const [compra, setCompra] = useState(janela?.compra ?? true);

  return (
    <form action={acao} className={cn("space-y-2 rounded-lg border p-3", !janela && "border-dashed")}>
      <input type="hidden" name="id" value={janela?.id ?? ""} />
      <input type="hidden" name="cultura" value={cultura} />
      <div className="grid items-end gap-2 sm:grid-cols-[9.5rem_1fr_5.5rem_5.5rem_auto_auto]">
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Etapa</span>
          <NativeSelect name="etapa" defaultValue={janela?.etapa ?? "pre_plantio"} className="h-9">
            {ETAPAS_SAFRA.map((e) => (
              <option key={e} value={e}>
                {ROTULO_ETAPA_SAFRA[e]}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Região</span>
          <NativeSelect name="regiao_id" defaultValue={janela?.regiao_id ?? ""} className="h-9">
            <option value="">Todas (padrão)</option>
            {regioes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">De</span>
          <NativeSelect
            name="mes_inicio"
            value={inicio}
            onChange={(e) => setInicio(Number(e.target.value))}
            className="h-9"
          >
            {MESES_CURTOS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Até</span>
          <NativeSelect name="mes_fim" value={fim} onChange={(e) => setFim(Number(e.target.value))} className="h-9">
            {MESES_CURTOS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm whitespace-nowrap">
          <input
            type="checkbox"
            name="compra"
            checked={compra}
            onChange={(e) => setCompra(e.target.checked)}
            className="size-4"
          />
          Janela de compra
        </label>
        <div className="flex gap-1">
          <Button type="submit" size="sm" variant={janela ? "outline" : "default"} disabled={pendente} className="h-9">
            {janela ? "Salvar" : "Adicionar"}
          </Button>
          {janela && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-perigo h-9"
              aria-label="Excluir janela"
              disabled={excluindo}
              onClick={() =>
                iniciar(async () => {
                  const r = await excluirJanela(janela.id);
                  if (!r?.ok) setErroExcluir(r?.mensagem ?? "Não foi possível excluir.");
                })
              }
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </div>
      <LinhaDoTempo inicio={inicio} fim={fim} compra={compra} inicioSafra={inicioSafra} />
      <Mensagem estado={estado} />
      {erroExcluir && <p className="text-destructive text-sm">{erroExcluir}</p>}
    </form>
  );
}
