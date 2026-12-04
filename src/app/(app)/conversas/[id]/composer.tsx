"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, Archive, RotateCcw, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { ROTULO_PERFIL } from "@/lib/formato";
import type { Perfil } from "@/lib/database.types";
import { cn } from "@/lib/utils";

import { enviarMensagem, mudarSituacaoConversa, transferirConversa } from "../acoes";

type ModeloOpcao = { id: string; rotulo: string; previa: string };

/** Campo de resposta: texto livre dentro da janela de 24 h; fora dela, só modelo aprovado. */
export function Composer({
  conversaId,
  janelaHoras,
  modelos,
}: {
  conversaId: string;
  janelaHoras: number | null;
  modelos: ModeloOpcao[];
}) {
  const aberta = janelaHoras !== null;
  const [modo, setModo] = useState<"texto" | "modelo">(aberta ? "texto" : "modelo");
  const [texto, setTexto] = useState("");
  const [modeloId, setModeloId] = useState(modelos[0]?.id ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const router = useRouter();
  const escolhido = modelos.find((m) => m.id === modeloId);

  function enviar() {
    setErro(null);
    iniciar(async () => {
      const r = await enviarMensagem(modo === "texto" ? { conversaId, texto } : { conversaId, modeloId });
      if (r?.ok) setTexto("");
      else setErro(r?.mensagem ?? "Não foi possível enviar.");
      router.refresh();
    });
  }

  return (
    <div className="bg-card sticky bottom-20 space-y-2 rounded-xl border p-3 shadow-sm md:bottom-4">
      <div className="flex items-center gap-2 text-xs">
        <div className="flex gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={modo === "texto"}
            disabled={!aberta}
            onClick={() => setModo("texto")}
            className={cn(
              "rounded-full px-2.5 py-1",
              modo === "texto" ? "bg-accent text-accent-foreground font-medium" : "hover:bg-muted",
              !aberta && "opacity-50",
            )}
          >
            Texto
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modo === "modelo"}
            onClick={() => setModo("modelo")}
            className={cn(
              "rounded-full px-2.5 py-1",
              modo === "modelo" ? "bg-accent text-accent-foreground font-medium" : "hover:bg-muted",
            )}
          >
            Modelo aprovado
          </button>
        </div>
        <span className="text-muted-foreground ml-auto">
          {aberta
            ? `Janela aberta: mais ${janelaHoras} h para texto livre`
            : "Mais de 24 h sem mensagem do cliente: só modelo aprovado"}
        </span>
      </div>

      {modo === "texto" ? (
        <div className="flex items-end gap-2">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && texto.trim()) {
                e.preventDefault();
                enviar();
              }
            }}
            rows={2}
            maxLength={4096}
            placeholder="Escreva a resposta"
            aria-label="Mensagem"
            className="border-input bg-background min-h-11 flex-1 resize-none rounded-md border px-3 py-2 text-sm"
          />
          <Button onClick={enviar} disabled={pendente || !texto.trim()} size="lg" className="h-11" aria-label="Enviar">
            <Send />
          </Button>
        </div>
      ) : modelos.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nenhum modelo ligado ainda. A gerência liga os modelos aprovados na Meta em Configurações → WhatsApp.
        </p>
      ) : (
        <div className="space-y-2">
          <NativeSelect value={modeloId} onChange={(e) => setModeloId(e.target.value)} aria-label="Modelo">
            {modelos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.rotulo}
              </option>
            ))}
          </NativeSelect>
          {escolhido && (
            <p className="bg-sucesso-suave rounded-lg px-3 py-2 text-sm whitespace-pre-wrap">{escolhido.previa}</p>
          )}
          <Button onClick={enviar} disabled={pendente || !modeloId}>
            <Send /> {pendente ? "Enviando…" : "Enviar modelo"}
          </Button>
        </div>
      )}
      {erro && (
        <p role="alert" className="text-destructive text-sm">
          {erro}
        </p>
      )}
    </div>
  );
}

/** Transferir (vendedor ↔ chefe) e encerrar/reabrir. */
export function AcoesConversa({
  conversaId,
  status,
  destinos,
}: {
  conversaId: string;
  status: "aberta" | "encerrada";
  destinos: { id: string; nome: string; perfil: Perfil }[];
}) {
  const [para, setPara] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const router = useRouter();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {destinos.length > 0 && (
        <>
          <NativeSelect
            value={para}
            onChange={(e) => setPara(e.target.value)}
            className="h-9 w-56"
            aria-label="Transferir para"
          >
            <option value="">Transferir para…</option>
            {destinos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome} ({ROTULO_PERFIL[d.perfil].toLowerCase()})
              </option>
            ))}
          </NativeSelect>
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            disabled={!para || pendente}
            onClick={() =>
              iniciar(async () => {
                const r = await transferirConversa(conversaId, para);
                setMsg(r ? { ok: r.ok, texto: r.mensagem } : null);
                if (r?.ok) setPara("");
                router.refresh();
              })
            }
          >
            <ArrowRightLeft /> Transferir
          </Button>
        </>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-9"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await mudarSituacaoConversa(conversaId, status === "aberta" ? "encerrada" : "aberta");
            setMsg(r ? { ok: r.ok, texto: r.mensagem } : null);
            router.refresh();
          })
        }
      >
        {status === "aberta" ? <Archive /> : <RotateCcw />}
        {status === "aberta" ? "Encerrar" : "Reabrir"}
      </Button>
      {msg && <span className={cn("text-sm", msg.ok ? "text-primary" : "text-destructive")}>{msg.texto}</span>}
    </div>
  );
}
