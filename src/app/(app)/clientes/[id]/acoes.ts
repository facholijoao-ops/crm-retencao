"use server";

import { revalidatePath } from "next/cache";

import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoAcao = { ok: boolean; mensagem: string } | null;

/** Chefe (na própria região) e gerência trocam o vendedor. RLS e trigger no banco garantem as regras. */
export async function reatribuirVendedor(_anterior: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  const usuario = await usuarioAtual();
  if (usuario.perfil !== "chefe" && usuario.perfil !== "gerencia") {
    return { ok: false, mensagem: "Só o chefe da região ou a gerência podem trocar o vendedor." };
  }
  const clienteId = String(form.get("cliente_id") ?? "");
  const vendedorId = String(form.get("vendedor_id") ?? "") || null;

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("clientes")
    .update({ vendedor_id: vendedorId })
    .eq("id", clienteId)
    .select("id");

  if (error) return { ok: false, mensagem: error.message };
  if (!data?.length) return { ok: false, mensagem: "Cliente não encontrado na sua região." };

  revalidatePath(`/clientes/${clienteId}`);
  return { ok: true, mensagem: "Vendedor atualizado." };
}
