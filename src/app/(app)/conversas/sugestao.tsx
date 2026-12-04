"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Send, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { aprovarSugestao, descartarSugestao } from "./acoes";

/** Mensagem que a régua sugeriu: o vendedor lê e decide. Nada sai sem esta aprovação. */
export function CartaoSugestao({
  id,
  clienteId,
  cliente,
  telefone,
  motivo,
  modelo,
  texto,
}: {
  id: string;
  clienteId: string;
  cliente: string;
  telefone: string;
  motivo: string | null;
  modelo: string;
  texto: string;
}) {
  const [pendente, iniciar] = useTransition();
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string; conversaId?: string } | null>(null);
  const resolvida = resultado?.ok;

  return (
    <article className={cn("bg-card space-y-3 rounded-xl border p-4", resolvida && "opacity-70")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link href={`/clientes/${clienteId}`} className="block truncate font-semibold hover:underline">
            {cliente}
          </Link>
          <div className="text-muted-foreground text-xs">
            {telefone} · {modelo}
          </div>
        </div>
      </div>
      {motivo && <p className="text-muted-foreground text-xs">Motivo: {motivo}</p>}
      <p className="bg-sucesso-suave rounded-lg rounded-tl-none px-3 py-2 text-sm whitespace-pre-wrap">{texto}</p>
      {resultado ? (
        <p role="status" className={cn("text-sm", resultado.ok ? "text-primary" : "text-destructive")}>
          {resultado.ok && <Check className="mr-1 inline size-4" />}
          {resultado.texto}{" "}
          {resultado.conversaId && (
            <Link href={`/conversas/${resultado.conversaId}`} className="font-medium underline">
              abrir conversa
            </Link>
          )}
        </p>
      ) : null}
      {!resolvida && (
        <div className="flex gap-2">
          <Button
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                const r = await aprovarSugestao(id);
                setResultado(r ? { ok: r.ok, texto: r.mensagem, conversaId: r.conversaId } : null);
              })
            }
          >
            <Send /> {pendente ? "Enviando…" : "Aprovar e enviar"}
          </Button>
          <Button
            variant="ghost"
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                const r = await descartarSugestao(id);
                setResultado(r ? { ok: r.ok, texto: r.mensagem } : null);
              })
            }
          >
            <X /> Descartar
          </Button>
        </div>
      )}
    </article>
  );
}
