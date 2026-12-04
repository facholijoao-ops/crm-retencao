"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BadgeCheck, Landmark } from "lucide-react";

import type { CreditoCliente } from "@/lib/database.types";
import {
  type AlertaProposta,
  CLASSE_TOM,
  explicarCredito,
  ROTULO_SITUACAO_CREDITO,
  TOM_SITUACAO_CREDITO,
} from "@/lib/credito";
import { formatarMoeda } from "@/lib/formato";
import { criarClienteNavegador } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

/** Busca o crédito do cliente escolhido (a RLS limita à carteira de quem está vendo). */
export function useCreditoCliente(clienteId: string | null) {
  const [estado, setEstado] = useState<{ id: string | null; credito: CreditoCliente | null; erro: boolean }>({
    id: null,
    credito: null,
    erro: false,
  });
  useEffect(() => {
    if (!clienteId) return;
    let vivo = true;
    criarClienteNavegador()
      .rpc("credito_de", { p_cliente: clienteId })
      .maybeSingle()
      .then(({ data, error }) => {
        if (vivo) setEstado({ id: clienteId, credito: (data as CreditoCliente | null) ?? null, erro: !!error });
      });
    return () => {
      vivo = false;
    };
  }, [clienteId]);
  const pronto = !!clienteId && estado.id === clienteId;
  return { credito: pronto ? estado.credito : null, carregando: !!clienteId && !pronto, erro: pronto && estado.erro };
}

/** Quadro de crédito no formulário da proposta: o vendedor sempre vê antes de salvar. */
export function CreditoProposta({
  clienteId,
  credito,
  carregando,
  erro,
  alerta,
  conferido,
  aoConferir,
}: {
  clienteId: string;
  credito: CreditoCliente | null;
  carregando: boolean;
  erro: boolean;
  alerta: AlertaProposta;
  conferido: boolean;
  aoConferir: (v: boolean) => void;
}) {
  if (carregando)
    return (
      <div className="text-muted-foreground flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm">
        <Landmark className="size-4" /> Consultando o crédito do cliente…
      </div>
    );
  if (erro || !credito)
    return (
      <div className="bg-alerta-suave text-alerta flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm">
        <AlertTriangle className="size-4 shrink-0" /> Não consegui consultar o crédito agora. Confira com o financeiro
        antes de enviar a proposta.
      </div>
    );

  const tom = TOM_SITUACAO_CREDITO[credito.situacao];
  const bloqueio = alerta.nivel === "bloqueio";
  return (
    <div
      className={cn(
        "space-y-2 rounded-lg border px-3 py-2.5 text-sm",
        bloqueio
          ? "border-perigo/40 bg-perigo-suave"
          : alerta.nivel === "aviso"
            ? "bg-alerta-suave border-alerta/30"
            : "",
      )}
      role={bloqueio ? "alert" : undefined}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Landmark className="text-muted-foreground size-4" />
        <span className="font-semibold">Crédito</span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", CLASSE_TOM[tom])}>
          {ROTULO_SITUACAO_CREDITO[credito.situacao]}
        </span>
        {credito.bom_pagador && (
          <span className="text-sucesso inline-flex items-center gap-1 text-xs font-medium">
            <BadgeCheck className="size-3.5" /> Bom pagador
          </span>
        )}
        <Link href={`/clientes/${clienteId}#titulo-credito`} className="text-primary ml-auto text-xs font-medium">
          Ver ficha
        </Link>
      </div>
      {credito.situacao !== "sem_dados" && (
        <div className="grid grid-cols-3 gap-2 tabular-nums">
          <div>
            <div className="text-muted-foreground text-xs">Limite</div>
            <div className="font-medium">{credito.limite === null ? "—" : formatarMoeda(credito.limite)}</div>
          </div>
          <div>
            <div className="text-muted-foreground text-xs">Disponível</div>
            <div className={cn("font-medium", Number(credito.disponivel) < 0 && "text-perigo")}>
              {credito.disponivel === null ? "—" : formatarMoeda(credito.disponivel)}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground text-xs">Vencidos</div>
            <div className={cn("font-medium", credito.vencidos > 0 && "text-perigo")}>
              {formatarMoeda(credito.vencido)}
            </div>
          </div>
        </div>
      )}
      {alerta.mensagens.length > 0 ? (
        <ul className={cn("space-y-0.5", bloqueio ? "text-perigo" : "text-alerta")}>
          {alerta.mensagens.map((m) => (
            <li key={m} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              {m}
            </li>
          ))}
        </ul>
      ) : (
        credito.situacao === "sem_dados" && <p className="text-muted-foreground">{explicarCredito(credito)}</p>
      )}
      {bloqueio && (
        <label className="flex items-start gap-2 pt-1 font-medium">
          <input
            type="checkbox"
            checked={conferido}
            onChange={(e) => aoConferir(e.target.checked)}
            className="accent-primary mt-0.5 size-5 shrink-0"
          />
          Vi a situação de crédito e vou seguir com a proposta (combinar pagamento com o financeiro).
        </label>
      )}
    </div>
  );
}
