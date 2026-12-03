"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { MotivoPerda } from "@/lib/database.types";
import { MOTIVOS, ROTULO_MOTIVO } from "@/lib/funil";
import { cn } from "@/lib/utils";

/** Pergunta o motivo da perda (obrigatório). "Outro" pede uma descrição curta. */
export function DialogoPerda({
  aoConfirmar,
  aoCancelar,
  ocupado,
}: {
  aoConfirmar: (motivo: MotivoPerda, obs: string) => void;
  aoCancelar: () => void;
  ocupado?: boolean;
}) {
  const [motivo, setMotivo] = useState<MotivoPerda | null>(null);
  const [obs, setObs] = useState("");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && aoCancelar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aoCancelar]);
  const pronto = motivo && (motivo !== "outro" || obs.trim().length > 2);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal>
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/40" onClick={aoCancelar} />
      <div className="bg-card relative w-full max-w-md rounded-t-2xl p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Por que perdemos?</h2>
            <p className="text-muted-foreground text-sm">O motivo entra no relatório de perdas.</p>
          </div>
          <button type="button" onClick={aoCancelar} className="hover:bg-muted rounded-md p-1.5" aria-label="Fechar">
            <X className="size-5" />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {MOTIVOS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMotivo(m)}
              aria-pressed={motivo === m}
              className={cn(
                "h-12 rounded-lg border text-sm font-medium",
                motivo === m ? "border-perigo bg-perigo-suave text-perigo" : "hover:bg-muted",
                m === "outro" && "col-span-2",
              )}
            >
              {ROTULO_MOTIVO[m]}
            </button>
          ))}
        </div>
        <label className="mt-3 block text-sm">
          <span className="text-muted-foreground">Detalhe {motivo === "outro" ? "(obrigatório)" : "(opcional)"}</span>
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ex.: concorrente fez 8% abaixo"
            className="border-input mt-1 w-full rounded-md border bg-transparent px-3 py-2 text-base outline-none md:text-sm"
          />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={aoCancelar}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!pronto || ocupado}
            onClick={() => motivo && aoConfirmar(motivo, obs)}
          >
            Marcar como perdida
          </Button>
        </div>
      </div>
    </div>
  );
}
