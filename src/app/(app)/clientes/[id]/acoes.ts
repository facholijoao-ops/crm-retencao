"use server";

import { revalidatePath } from "next/cache";

import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoAcao = { ok: boolean; mensagem: string } | null;

/** Chefe (na própria região) e gerência trocam o vendedor. RLS e trigger no banco garantem as regras. */
export async function reatribuirVendedor(_anterior: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  const usuario = await usuarioAtual();
  if (usuario.perfil !== "chefe" && usuario.perfil !== "gerencia") {
    return { ok: false, mensagem: "Só o gerente regional ou a gerência podem trocar o representante." };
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
  return { ok: true, mensagem: "Representante atualizado." };
}

export type DadosPerfilAgro = {
  clienteId: string;
  cultura: string | null;
  culturas: string[];
  area_ha: number | null;
  cabecas: number | null;
};

/** Culturas, área e rebanho do cliente. Quem pode ver o cliente na própria carteira pode editar (RLS decide). */
export async function salvarPerfilAgro(d: DadosPerfilAgro): Promise<EstadoAcao> {
  await usuarioAtual();
  const culturas = [...new Set(d.culturas.map((c) => c.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
  if (culturas.some((c) => c.length > 40)) return { ok: false, mensagem: "Nome de cultura muito longo." };
  const area = d.area_ha === null || Number.isNaN(d.area_ha) ? null : d.area_ha;
  const cabecas = d.cabecas === null || Number.isNaN(d.cabecas) ? null : Math.round(d.cabecas);
  if ((area !== null && (area < 0 || area > 10_000_000)) || (cabecas !== null && (cabecas < 0 || cabecas > 10_000_000)))
    return { ok: false, mensagem: "Área ou cabeças fora do esperado." };
  const cultura = d.cultura && culturas.includes(d.cultura) ? d.cultura : (culturas[0] ?? null);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("clientes")
    .update({ cultura, culturas, area_ha: area, cabecas })
    .eq("id", d.clienteId)
    .select("id");
  if (error) return { ok: false, mensagem: "Não foi possível salvar." };
  if (!data?.length) return { ok: false, mensagem: "Sem permissão para editar este cliente." };
  revalidatePath(`/clientes/${d.clienteId}`);
  return { ok: true, mensagem: "Dados da lavoura salvos." };
}
