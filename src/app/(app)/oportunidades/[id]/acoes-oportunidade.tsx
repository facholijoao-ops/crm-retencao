"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, FileDown, Share2, Trash2, Trophy, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { EtapaFunil, TipoEtapa } from "@/lib/database.types";
import { cn } from "@/lib/utils";

import { excluirOportunidade, moverEtapa } from "../acoes";
import { DialogoPerda } from "../dialogo-perda";

/** Linha de etapas (toque para mudar), ganhar/perder e excluir. */
export function EtapasOportunidade({ id, etapaId, etapas }: { id: string; etapaId: string; etapas: EtapaFunil[] }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [perguntarPerda, setPerguntarPerda] = useState(false);
  const atual = etapas.find((e) => e.id === etapaId);
  const abertas = etapas.filter((e) => e.tipo === "aberta" && (e.ativa || e.id === etapaId));
  const deTipo = (t: TipoEtapa) => etapas.find((e) => e.tipo === t);
  const idxAtual = abertas.findIndex((e) => e.id === etapaId);

  function ir(etapa: string, motivo?: Parameters<typeof moverEtapa>[0]["motivo_perda"], obs?: string) {
    setErro(null);
    iniciar(async () => {
      const r = await moverEtapa({ id, etapa_id: etapa, motivo_perda: motivo ?? null, obs_perda: obs ?? null });
      if (!r?.ok) setErro(r?.mensagem ?? "Não foi possível mudar a etapa.");
      else router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <ol className="flex gap-1 overflow-x-auto">
        {abertas.map((e, i) => {
          const feito = atual?.tipo === "ganho" || (atual?.tipo === "aberta" && i < idxAtual);
          return (
            <li key={e.id} className="min-w-24 flex-1">
              <button
                type="button"
                disabled={pendente || e.id === etapaId}
                onClick={() => ir(e.id)}
                className={cn(
                  "flex h-10 w-full items-center justify-center gap-1 rounded-md px-2 text-sm font-medium",
                  e.id === etapaId
                    ? "bg-primary text-primary-foreground"
                    : feito
                      ? "bg-accent text-accent-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/70",
                )}
              >
                {feito && <Check className="size-3.5" />}
                {e.nome}
              </button>
            </li>
          );
        })}
      </ol>
      {atual?.tipo === "aberta" ? (
        <div className="flex gap-2">
          {deTipo("ganho") && (
            <Button
              className="bg-sucesso hover:bg-sucesso/90 h-11 flex-1 text-white"
              disabled={pendente}
              onClick={() => ir(deTipo("ganho")!.id)}
            >
              <Trophy /> Ganhou: virar pedido
            </Button>
          )}
          {deTipo("perdido") && (
            <Button
              variant="outline"
              className="text-perigo h-11 flex-1"
              disabled={pendente}
              onClick={() => setPerguntarPerda(true)}
            >
              <XCircle /> Perdeu
            </Button>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          Para mudar os itens ou o valor, volte para uma etapa em andamento acima.
        </p>
      )}
      {erro && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-lg px-4 py-2 text-sm">
          {erro}
        </p>
      )}
      {perguntarPerda && deTipo("perdido") && (
        <DialogoPerda
          ocupado={pendente}
          aoCancelar={() => setPerguntarPerda(false)}
          aoConfirmar={(m, o) => {
            setPerguntarPerda(false);
            ir(deTipo("perdido")!.id, m, o);
          }}
        />
      )}
    </div>
  );
}

/** Baixar e compartilhar o PDF (no celular abre o menu de compartilhar, com WhatsApp). */
export function BotoesProposta({ id, arquivo, podeExcluir }: { id: string; arquivo: string; podeExcluir: boolean }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const url = `/oportunidades/${id}/proposta`;

  async function compartilhar() {
    setMsg(null);
    setOcupado(true);
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error();
      const blob = await resp.blob();
      const file = new File([blob], arquivo, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: arquivo });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = arquivo;
        a.click();
        setMsg("PDF baixado. Anexe no WhatsApp ou no e-mail.");
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setMsg("Não foi possível gerar o PDF agora.");
    } finally {
      setOcupado(false);
    }
  }

  async function excluir() {
    if (!window.confirm("Excluir esta oportunidade? Não dá para desfazer.")) return;
    const r = await excluirOportunidade(id);
    if (r?.ok) router.push("/oportunidades");
    else setMsg(r?.mensagem ?? "Não foi possível excluir.");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="h-11 flex-1 sm:flex-none">
          <a href={url} target="_blank" rel="noopener">
            <FileDown /> Proposta em PDF
          </a>
        </Button>
        <Button variant="outline" className="h-11 flex-1 sm:flex-none" onClick={compartilhar} disabled={ocupado}>
          <Share2 /> {ocupado ? "Gerando…" : "Compartilhar"}
        </Button>
        {podeExcluir && (
          <Button
            variant="ghost"
            className="text-muted-foreground hover:text-perigo h-11"
            onClick={excluir}
            aria-label="Excluir"
          >
            <Trash2 />
          </Button>
        )}
      </div>
      {msg && <p className="text-muted-foreground text-sm">{msg}</p>}
    </div>
  );
}
