"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Search, X } from "lucide-react";

import { cn } from "@/lib/utils";

/** Busca de cliente que abre no lugar (lupa dos mockups). Enter leva para a lista de clientes filtrada. */
export function BuscaRapida({ className }: { className?: string }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (aberta) campo.current?.focus();
  }, [aberta]);

  if (!aberta) {
    return (
      <button
        type="button"
        onClick={() => setAberta(true)}
        className={cn("bg-card hover:bg-muted rounded-lg border p-2 shadow-xs", className)}
        aria-label="Buscar cliente"
        title="Buscar cliente"
      >
        <Search className="size-4.5" />
      </button>
    );
  }
  return (
    <form
      role="search"
      className={cn("bg-card flex items-center gap-1 rounded-lg border pl-2.5 shadow-xs", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const q = campo.current?.value.trim() ?? "";
        setAberta(false);
        router.push(q ? `/clientes?q=${encodeURIComponent(q)}` : "/clientes");
      }}
    >
      <Search className="text-muted-foreground size-4 shrink-0" />
      <input
        ref={campo}
        name="q"
        placeholder="Cliente, código ou município"
        className="h-9 w-56 bg-transparent text-sm outline-none max-md:w-40"
        onKeyDown={(e) => e.key === "Escape" && setAberta(false)}
      />
      <button type="button" onClick={() => setAberta(false)} className="p-2" aria-label="Fechar busca">
        <X className="text-muted-foreground size-4" />
      </button>
    </form>
  );
}

/** Sino: leva às tarefas; ponto vermelho quando há tarefa vencendo hoje ou atrasada. */
export function SinoTarefas({ pendentes }: { pendentes: number }) {
  const titulo = pendentes
    ? `${pendentes} ${pendentes === 1 ? "tarefa vence hoje ou está atrasada" : "tarefas vencem hoje ou estão atrasadas"}`
    : "Nenhuma tarefa vencendo";
  return (
    <Link
      href="/tarefas"
      className="bg-card hover:bg-muted relative rounded-lg border p-2 shadow-xs"
      aria-label={titulo}
      title={titulo}
    >
      <Bell className="size-4.5" />
      {pendentes > 0 && <span className="bg-perigo ring-card absolute top-1.5 right-1.5 size-2 rounded-full ring-2" />}
    </Link>
  );
}
