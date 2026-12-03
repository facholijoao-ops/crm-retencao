import { redirect } from "next/navigation";

import { usuarioAtual } from "@/lib/sessao";

// Página inicial: o vendedor começa pelas tarefas do dia; chefe e gerência, pelo painel.
export default async function Inicio() {
  const usuario = await usuarioAtual();
  redirect(usuario.perfil === "vendedor" ? "/tarefas" : "/painel");
}
