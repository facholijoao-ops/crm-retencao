import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";

import type { Perfil, Usuario } from "@/lib/database.types";
import { criarClienteServidor } from "@/lib/supabase/server";

/**
 * Usuário logado com o cadastro em public.usuarios. Sem login → /login.
 * Logado mas sem cadastro ativo → /sem-acesso.
 */
export const usuarioAtual = cache(async (): Promise<Usuario> => {
  const supabase = await criarClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: usuario } = await supabase.from("usuarios").select("*").eq("id", user.id).maybeSingle();
  if (!usuario || !usuario.ativo) redirect("/sem-acesso");
  return usuario;
});

/** Garante o perfil; quem não tem é mandado para a página inicial do próprio perfil. */
export async function exigirPerfil(...perfis: Perfil[]): Promise<Usuario> {
  const usuario = await usuarioAtual();
  if (!perfis.includes(usuario.perfil)) redirect("/");
  return usuario;
}
