"use client";

import { useRouter } from "next/navigation";
import { Filter } from "lucide-react";

/** Chefe e gerência: ver as próprias tarefas, as da equipe toda ou as de uma pessoa. */
export function FiltroResponsavel({
  valor,
  opcoes,
  rotuloEquipe,
}: {
  valor: string;
  opcoes: { id: string; nome: string }[];
  rotuloEquipe: string;
}) {
  const router = useRouter();
  return (
    <label className="bg-card relative flex items-center rounded-lg border shadow-xs">
      <Filter className="text-muted-foreground pointer-events-none absolute left-3 size-4" />
      <span className="sr-only">De quem são as tarefas</span>
      <select
        value={valor}
        onChange={(e) => router.push(e.target.value === "eu" ? "/tarefas" : `/tarefas?de=${e.target.value}`)}
        className="h-9 w-full appearance-none rounded-lg bg-transparent pr-8 pl-9 text-sm outline-none"
      >
        <option value="eu">Minhas tarefas</option>
        <option value="equipe">{rotuloEquipe}</option>
        {opcoes.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </select>
    </label>
  );
}
