import { redirect } from "next/navigation";

import { usuarioAtual } from "@/lib/sessao";

// Página inicial: todos começam pelas tarefas do dia. Na Fase 3 chefe e gerência passam a cair nos painéis.
export default async function Inicio() {
  await usuarioAtual();
  redirect("/tarefas");
}
