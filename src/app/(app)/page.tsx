import { redirect } from "next/navigation";

import { usuarioAtual } from "@/lib/sessao";

// Página inicial por perfil. Na Fase 2 o vendedor passa a cair em "Minhas tarefas de hoje"
// e na Fase 3 chefe e gerência caem nos painéis.
export default async function Inicio() {
  await usuarioAtual();
  redirect("/clientes");
}
