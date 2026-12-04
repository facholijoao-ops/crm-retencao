"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessagesSquare, Send, X } from "lucide-react";

import { iniciarConversa } from "@/app/(app)/conversas/acoes";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";

/** Conversa pelo número oficial (fica no histórico). Começa sempre com um modelo aprovado. */
export function WhatsAppCrm({
  clienteId,
  conversaId,
  modelos,
  temCelular,
}: {
  clienteId: string;
  conversaId: string | null;
  modelos: { id: string; rotulo: string; previa: string }[];
  temCelular: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [modeloId, setModeloId] = useState(modelos[0]?.id ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const router = useRouter();

  if (conversaId)
    return (
      <Button asChild variant="outline" size="lg" className="bg-card col-span-2 h-12 text-base lg:col-span-1">
        <Link href={`/conversas/${conversaId}`}>
          <MessagesSquare /> Conversa no CRM
        </Link>
      </Button>
    );
  if (!temCelular) return null;
  if (!aberto)
    return (
      <Button
        variant="outline"
        size="lg"
        className="bg-card col-span-2 h-12 text-base lg:col-span-1"
        onClick={() => setAberto(true)}
      >
        <MessagesSquare /> WhatsApp pelo CRM
      </Button>
    );

  const escolhido = modelos.find((m) => m.id === modeloId);
  return (
    <div className="bg-card col-span-2 space-y-2 rounded-xl border p-3 lg:col-span-1">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">Mensagem pelo CRM</span>
        <button
          type="button"
          onClick={() => setAberto(false)}
          aria-label="Fechar"
          className="hover:bg-muted rounded p-1"
        >
          <X className="size-4" />
        </button>
      </div>
      {modelos.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nenhum modelo aprovado ligado ainda (a gerência liga em Configurações → WhatsApp).
        </p>
      ) : (
        <>
          <NativeSelect value={modeloId} onChange={(e) => setModeloId(e.target.value)} aria-label="Modelo">
            {modelos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.rotulo}
              </option>
            ))}
          </NativeSelect>
          {escolhido && <p className="bg-sucesso-suave rounded-lg px-3 py-2 text-sm">{escolhido.previa}</p>}
          <Button
            className="w-full"
            disabled={pendente || !modeloId}
            onClick={() =>
              iniciar(async () => {
                setErro(null);
                const r = await iniciarConversa(clienteId, modeloId);
                if (r?.conversaId) router.push(`/conversas/${r.conversaId}`);
                if (!r?.ok) setErro(r?.mensagem ?? "Não foi possível enviar.");
              })
            }
          >
            <Send /> {pendente ? "Enviando…" : "Enviar"}
          </Button>
        </>
      )}
      {erro && <p className="text-destructive text-sm">{erro}</p>}
    </div>
  );
}
