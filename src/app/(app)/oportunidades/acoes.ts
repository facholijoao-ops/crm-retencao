"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoAcao = { ok: boolean; mensagem: string; id?: string } | null;

const esquemaItem = z.object({
  produto_id: z.uuid().nullable(),
  descricao: z.string().trim().min(1, "Item sem descrição"),
  unidade: z.string().trim().min(1).max(10).default("un"),
  quantidade: z.number().positive("Quantidade precisa ser maior que zero"),
  preco_unitario: z.number().min(0, "Preço não pode ser negativo"),
  desconto_pct: z.number().min(0).max(100, "Desconto vai de 0 a 100%").default(0),
});

const esquemaOportunidade = z.object({
  id: z.uuid().nullable(),
  cliente_id: z.uuid("Escolha o cliente"),
  vendedor_id: z.uuid().nullable(),
  etapa_id: z.uuid("Escolha a etapa"),
  titulo: z.string().trim().max(120).nullable(),
  data_prevista: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  observacao: z.string().trim().max(2000).nullable(),
  valor_manual: z.number().min(0).nullable(),
  itens: z.array(esquemaItem).max(60),
  /** visita técnica que originou a oportunidade */
  visita_id: z.uuid().nullable().optional(),
  /** o vendedor viu a situação de crédito do cliente (e confirmou, se estava ruim) */
  credito_conferido: z.boolean().optional(),
});

export type DadosOportunidade = z.input<typeof esquemaOportunidade>;

function mensagemErro(m: string): string {
  if (/row-level security|42501/i.test(m)) return "Você não tem permissão para esta oportunidade ou cliente.";
  return m;
}

/** Cria ou atualiza a oportunidade e troca os itens de uma vez. */
export async function salvarOportunidade(dados: DadosOportunidade): Promise<EstadoAcao> {
  const usuario = await usuarioAtual();
  const lido = esquemaOportunidade.safeParse(dados);
  if (!lido.success) return { ok: false, mensagem: lido.error.issues[0]?.message ?? "Dados inválidos" };
  const d = lido.data;
  const supabase = await criarClienteServidor();

  let vendedorId = d.vendedor_id;
  if (!vendedorId || usuario.perfil === "vendedor") {
    if (usuario.perfil === "vendedor") vendedorId = usuario.id;
    else {
      const { data: cli } = await supabase.from("clientes").select("vendedor_id").eq("id", d.cliente_id).maybeSingle();
      vendedorId = cli?.vendedor_id ?? usuario.id;
    }
  }

  const campos = {
    cliente_id: d.cliente_id,
    vendedor_id: vendedorId,
    etapa_id: d.etapa_id,
    titulo: d.titulo || null,
    data_prevista: d.data_prevista,
    observacao: d.observacao || null,
    ...(d.itens.length === 0 && d.valor_manual !== null ? { valor_previsto: d.valor_manual } : {}),
    ...(!d.id && d.visita_id ? { visita_id: d.visita_id } : {}),
    // o banco recusa proposta para cliente estourado ou inadimplente sem esta confirmação
    ...(d.credito_conferido ? { credito_conferido_em: new Date().toISOString() } : {}),
  };

  let id = d.id;
  if (id) {
    const { error } = await supabase.from("oportunidades").update(campos).eq("id", id);
    if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  } else {
    const { data: nova, error } = await supabase.from("oportunidades").insert(campos).select("id").single();
    if (error || !nova) return { ok: false, mensagem: mensagemErro(error?.message ?? "Não foi possível salvar") };
    id = nova.id;
    if (d.visita_id) await supabase.from("visitas").update({ oportunidade_id: id }).eq("id", d.visita_id);
  }

  const { data: atuais } = await supabase.from("itens_oportunidade").select("id").eq("oportunidade_id", id);
  const mudouItens = d.itens.length > 0 || (atuais?.length ?? 0) > 0;
  if (mudouItens) {
    if (atuais?.length) {
      const { error } = await supabase.from("itens_oportunidade").delete().eq("oportunidade_id", id);
      if (error) return { ok: false, mensagem: mensagemErro(error.message), id };
    }
    if (d.itens.length) {
      const { error } = await supabase
        .from("itens_oportunidade")
        .insert(d.itens.map((it, ordem) => ({ ...it, oportunidade_id: id!, ordem })));
      if (error) return { ok: false, mensagem: mensagemErro(error.message), id };
    }
  }

  revalidatePath("/oportunidades");
  revalidatePath(`/clientes/${d.cliente_id}`);
  return { ok: true, mensagem: "Oportunidade salva.", id };
}

const esquemaMover = z.object({
  id: z.uuid(),
  etapa_id: z.uuid(),
  motivo_perda: z.enum(["preco", "prazo", "concorrente", "credito", "outro"]).nullable().optional(),
  obs_perda: z.string().trim().max(500).nullable().optional(),
});

/** Muda a etapa (arrastar no kanban ou botões da oportunidade). Perda exige motivo (o banco também confere). */
export async function moverEtapa(dados: z.input<typeof esquemaMover>): Promise<EstadoAcao> {
  await usuarioAtual();
  const lido = esquemaMover.safeParse(dados);
  if (!lido.success) return { ok: false, mensagem: "Dados inválidos" };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("oportunidades")
    .update({
      etapa_id: lido.data.etapa_id,
      motivo_perda: lido.data.motivo_perda ?? null,
      obs_perda: lido.data.obs_perda || null,
    })
    .eq("id", lido.data.id)
    .select("id, cliente_id");
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  if (!data?.length) return { ok: false, mensagem: "Oportunidade não encontrada." };
  revalidatePath("/oportunidades");
  revalidatePath(`/oportunidades/${lido.data.id}`);
  revalidatePath(`/clientes/${data[0].cliente_id}`);
  return { ok: true, mensagem: "Etapa atualizada." };
}

export async function excluirOportunidade(id: string): Promise<EstadoAcao> {
  await usuarioAtual();
  if (!z.uuid().safeParse(id).success) return { ok: false, mensagem: "Dados inválidos" };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("oportunidades").delete().eq("id", id).select("id");
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  if (!data?.length)
    return { ok: false, mensagem: "Sem permissão para excluir (pedido já faturado ou de outra pessoa)." };
  revalidatePath("/oportunidades");
  return { ok: true, mensagem: "Oportunidade excluída." };
}
