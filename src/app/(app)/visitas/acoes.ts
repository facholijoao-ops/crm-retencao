"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoVisita = { ok: boolean; mensagem: string } | null;

const esquemaPlanejar = z.object({
  cliente_id: z.uuid("Escolha o cliente"),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha a data"),
  usuario_id: z.uuid().nullable(),
  tipo: z.enum(["comercial", "tecnica"]).default("comercial"),
});

function mensagemErro(m: string): string {
  if (/row-level security|42501/i.test(m)) return "Você não tem permissão para planejar visita para este cliente.";
  return m;
}

/** Planeja uma visita. Vendedor planeja para si; chefe e gerência podem planejar para a equipe. */
export async function planejarVisita(dados: z.input<typeof esquemaPlanejar>): Promise<EstadoVisita> {
  const usuario = await usuarioAtual();
  const lido = esquemaPlanejar.safeParse(dados);
  if (!lido.success) return { ok: false, mensagem: lido.error.issues[0]?.message ?? "Dados inválidos" };
  const d = lido.data;
  const supabase = await criarClienteServidor();

  let responsavel = usuario.perfil === "vendedor" ? usuario.id : d.usuario_id;
  if (!responsavel) {
    const { data: cli } = await supabase.from("clientes").select("vendedor_id").eq("id", d.cliente_id).maybeSingle();
    responsavel = cli?.vendedor_id ?? usuario.id;
  }
  const { error } = await supabase
    .from("visitas")
    .insert({ cliente_id: d.cliente_id, usuario_id: responsavel, planejada_para: d.data, tipo: d.tipo });
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  revalidatePath("/visitas");
  revalidatePath(`/clientes/${d.cliente_id}`);
  return { ok: true, mensagem: "Visita planejada." };
}

/** Cancela uma visita planejada (não apaga: fica no histórico do planejamento). */
export async function cancelarVisita(id: string): Promise<EstadoVisita> {
  if (!z.uuid().safeParse(id).success) return { ok: false, mensagem: "Visita inválida" };
  await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("visitas")
    .update({ status: "cancelada" })
    .eq("id", id)
    .eq("status", "planejada")
    .select("cliente_id");
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  if (!data?.length) return { ok: false, mensagem: "Só dá para cancelar visita que ainda não começou." };
  revalidatePath("/visitas");
  revalidatePath(`/clientes/${data[0].cliente_id}`);
  return { ok: true, mensagem: "Visita cancelada." };
}

/** Marca a localização da fazenda na ficha (com o GPS do celular ou digitando). */
export async function salvarLocalizacao(
  clienteId: string,
  lat: number | null,
  lng: number | null,
): Promise<EstadoVisita> {
  const ok = z
    .object({
      clienteId: z.uuid(),
      lat: z.number().min(-90).max(90).nullable(),
      lng: z.number().min(-180).max(180).nullable(),
    })
    .safeParse({ clienteId, lat, lng });
  if (!ok.success || (lat === null) !== (lng === null)) return { ok: false, mensagem: "Localização inválida" };
  await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("clientes")
    .update({ latitude: lat, longitude: lng })
    .eq("id", clienteId)
    .select("id");
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  if (!data?.length) return { ok: false, mensagem: "Você não pode alterar este cliente." };
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/visitas/mapa");
  return { ok: true, mensagem: lat === null ? "Localização apagada." : "Localização salva." };
}
