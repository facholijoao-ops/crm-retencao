"use client";

import { useEffect, useState } from "react";
import { Download, Share } from "lucide-react";

import { cn } from "@/lib/utils";

/** Registra o service worker (só em produção, para não atrapalhar o desenvolvimento). */
export function RegistrarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * "Instalar app": no Android/Chrome usa o convite do navegador; no iPhone explica o caminho
 * (Compartilhar → Adicionar à Tela de Início). Some quando o app já está instalado.
 */
export function InstalarApp({ className, compacto }: { className?: string; compacto?: boolean }) {
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [ios, setIos] = useState(false);
  const [dica, setDica] = useState(false);

  useEffect(() => {
    const instalado =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (instalado) return;
    const guardar = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoInstalar);
    };
    window.addEventListener("beforeinstallprompt", guardar);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- detecção do aparelho só existe no navegador
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    return () => window.removeEventListener("beforeinstallprompt", guardar);
  }, []);

  if (!evento && !ios) return null;

  async function instalar() {
    if (evento) {
      await evento.prompt();
      await evento.userChoice;
      setEvento(null);
    } else {
      setDica((d) => !d);
    }
  }

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        onClick={instalar}
        className={cn(
          "text-primary hover:bg-accent flex items-center gap-2 rounded-lg text-sm font-medium",
          compacto ? "p-2" : "w-full px-3 py-2",
        )}
        aria-label="Instalar app"
        title="Instalar app"
      >
        <Download className="size-4" /> {!compacto && "Instalar app"}
      </button>
      {dica && (
        <p
          className={cn(
            "bg-popover text-popover-foreground absolute right-0 z-30 w-64 rounded-lg border p-3 text-xs shadow-md",
            compacto ? "top-full mt-2" : "bottom-full mb-2",
          )}
        >
          No iPhone: toque em <Share className="inline size-3.5" /> <b>Compartilhar</b> e depois em{" "}
          <b>Adicionar à Tela de Início</b>.
        </p>
      )}
    </div>
  );
}
