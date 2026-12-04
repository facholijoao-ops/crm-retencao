"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { Conversa, ModeloWhatsApp, Usuario } from "@/lib/database.types";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { janelaAberta, numeroWhatsApp, parametrosModelo, preencherModelo } from "@/lib/whatsapp";
import { enviarWhatsApp } from "@/lib/whatsapp-api";

export type EstadoConversa = { ok: boolean; mensagem: string; conversaId?: string } | null;

type Supa = Awaited<ReturnType<typeof criarClienteServidor>>;

function mensagemErro(m: string): string {
  if (/row-level security|42501/i.test(m)) return "Você não tem permissão para esta conversa.";
  return m;
}

async function dadosModelo(supabase: Supa, usuario: Usuario, clienteId: string | null) {
  const [{ data: cliente }, { data: empresa }] = await Promise.all([
    clienteId
      ? supabase.from("clientes").select("nome, cultura").eq("id", clienteId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("empresa").select("nome").eq("id", 1).maybeSingle(),
  ]);
  return {
    cliente_nome: cliente?.nome ?? null,
    cultura: cliente?.cultura ?? null,
    vendedor_nome: usuario.nome,
    empresa_nome: empresa?.nome ?? null,
  };
}

/**
 * Grava a mensagem no histórico (pendente), manda pela Meta e completa com o resultado.
 * Mesmo quando a Meta recusa, a tentativa fica no histórico com o motivo.
 */
async function enviarNaConversa(
  supabase: Supa,
  usuario: Usuario,
  conversa: Pick<Conversa, "id" | "telefone" | "cliente_id" | "ultima_entrada_em">,
  envio: { texto: string } | { modelo: ModeloWhatsApp },
): Promise<{ ok: boolean; mensagem: string; mensagemId?: string }> {
  let texto: string;
  let chamada: Parameters<typeof enviarWhatsApp>[1];
  if ("texto" in envio) {
    if (!janelaAberta(conversa.ultima_entrada_em)) {
      return {
        ok: false,
        mensagem: "Faz mais de 24 h que o cliente não escreve: a Meta só deixa mandar um modelo aprovado.",
      };
    }
    texto = envio.texto;
    chamada = { texto };
  } else {
    const m = envio.modelo;
    if (!m.ativo) return { ok: false, mensagem: "Este modelo está desligado em Configurações → WhatsApp." };
    const parametros = parametrosModelo(m.variaveis, await dadosModelo(supabase, usuario, conversa.cliente_id));
    texto = preencherModelo(m.corpo, parametros);
    chamada = { modelo: m.nome, idioma: m.idioma, parametros, marketing: m.categoria === "marketing" };
  }

  const { data: msg, error } = await supabase
    .from("mensagens")
    .insert({
      conversa_id: conversa.id,
      direcao: "saida",
      tipo: "texto" in envio ? "texto" : "modelo",
      texto,
      modelo_id: "modelo" in envio ? envio.modelo.id : null,
      autor_id: usuario.id,
    })
    .select("id")
    .single();
  if (error || !msg)
    return { ok: false, mensagem: mensagemErro(error?.message ?? "Não foi possível gravar a mensagem.") };

  const r = await enviarWhatsApp(conversa.telefone, chamada);
  await supabase
    .from("mensagens")
    .update(r.ok ? { status: "enviada", wa_id: r.waId } : { status: "falhou", erro: r.erro })
    .eq("id", msg.id);
  return r.ok
    ? { ok: true, mensagem: "Mensagem enviada.", mensagemId: msg.id }
    : { ok: false, mensagem: r.erro, mensagemId: msg.id };
}

const esquemaEnvio = z.object({
  conversaId: z.uuid(),
  texto: z.string().trim().max(4096).optional(),
  modeloId: z.uuid().optional(),
});

/** Resposta pela caixa de entrada: texto livre (janela de 24 h aberta) ou modelo aprovado. */
export async function enviarMensagem(dados: z.input<typeof esquemaEnvio>): Promise<EstadoConversa> {
  const usuario = await usuarioAtual();
  const lido = esquemaEnvio.safeParse(dados);
  if (!lido.success || (!lido.data.texto && !lido.data.modeloId)) return { ok: false, mensagem: "Escreva a mensagem." };
  const supabase = await criarClienteServidor();
  const { data: conversa } = await supabase
    .from("conversas")
    .select("id, telefone, cliente_id, ultima_entrada_em")
    .eq("id", lido.data.conversaId)
    .maybeSingle();
  if (!conversa) return { ok: false, mensagem: "Conversa não encontrada." };

  let envio: { texto: string } | { modelo: ModeloWhatsApp };
  if (lido.data.modeloId) {
    const { data: modelo } = await supabase
      .from("modelos_whatsapp")
      .select("*")
      .eq("id", lido.data.modeloId)
      .maybeSingle();
    if (!modelo) return { ok: false, mensagem: "Modelo não encontrado." };
    envio = { modelo };
  } else envio = { texto: lido.data.texto! };

  const r = await enviarNaConversa(supabase, usuario, conversa, envio);
  revalidatePath(`/conversas/${conversa.id}`);
  revalidatePath("/conversas");
  return { ok: r.ok, mensagem: r.mensagem, conversaId: conversa.id };
}

/** Conversa com o cliente (acha a que já existe pelo número ou cria). */
async function conversaDoCliente(supabase: Supa, clienteId: string, responsavelId: string) {
  const { data: cliente } = await supabase.from("clientes").select("id, telefone").eq("id", clienteId).maybeSingle();
  if (!cliente) return { erro: "Cliente não encontrado." } as const;
  const numero = numeroWhatsApp(cliente.telefone);
  if (!numero) return { erro: "O cliente não tem um celular válido no cadastro." } as const;
  const { data: existente } = await supabase
    .from("conversas")
    .select("id, telefone, cliente_id, ultima_entrada_em")
    .eq("telefone", numero)
    .maybeSingle();
  if (existente) return { conversa: existente } as const;
  const { data: nova, error } = await supabase
    .from("conversas")
    .insert({ telefone: numero, cliente_id: cliente.id, responsavel_id: responsavelId })
    .select("id, telefone, cliente_id, ultima_entrada_em")
    .single();
  if (error || !nova) {
    return {
      erro: /duplicate|unique/i.test(error?.message ?? "")
        ? "Esse número já tem conversa com outra pessoa. Peça para a gerência transferir."
        : mensagemErro(error?.message ?? "Não foi possível abrir a conversa."),
    } as const;
  }
  return { conversa: nova } as const;
}

/** Começar conversa a partir da ficha do cliente: sempre com modelo aprovado. */
export async function iniciarConversa(clienteId: string, modeloId: string): Promise<EstadoConversa> {
  const usuario = await usuarioAtual();
  if (!z.uuid().safeParse(clienteId).success || !z.uuid().safeParse(modeloId).success) {
    return { ok: false, mensagem: "Escolha o modelo." };
  }
  const supabase = await criarClienteServidor();
  const achada = await conversaDoCliente(supabase, clienteId, usuario.id);
  if ("erro" in achada) return { ok: false, mensagem: achada.erro! };
  const { data: modelo } = await supabase.from("modelos_whatsapp").select("*").eq("id", modeloId).maybeSingle();
  if (!modelo) return { ok: false, mensagem: "Modelo não encontrado." };
  const r = await enviarNaConversa(supabase, usuario, achada.conversa, { modelo });
  revalidatePath("/conversas");
  revalidatePath(`/clientes/${clienteId}`);
  return { ok: r.ok, mensagem: r.mensagem, conversaId: achada.conversa.id };
}

/** O vendedor aprova a mensagem que a régua sugeriu: só aqui ela sai. */
export async function aprovarSugestao(id: string): Promise<EstadoConversa> {
  const usuario = await usuarioAtual();
  if (!z.uuid().safeParse(id).success) return { ok: false, mensagem: "Sugestão inválida." };
  const supabase = await criarClienteServidor();
  const { data: s } = await supabase
    .from("envios_sugeridos")
    .select("id, cliente_id, modelo_id, status, responsavel_id")
    .eq("id", id)
    .maybeSingle();
  if (!s || s.status !== "pendente") return { ok: false, mensagem: "Essa sugestão já foi resolvida." };
  const { data: modelo } = await supabase.from("modelos_whatsapp").select("*").eq("id", s.modelo_id).maybeSingle();
  if (!modelo) return { ok: false, mensagem: "O modelo da sugestão não existe mais." };
  const achada = await conversaDoCliente(supabase, s.cliente_id, s.responsavel_id);
  if ("erro" in achada) return { ok: false, mensagem: achada.erro! };
  const r = await enviarNaConversa(supabase, usuario, achada.conversa, { modelo });
  await supabase
    .from("envios_sugeridos")
    .update({
      status: r.ok ? "enviado" : "falhou",
      decidido_por: usuario.id,
      decidido_em: new Date().toISOString(),
      mensagem_id: r.mensagemId ?? null,
    })
    .eq("id", id);
  revalidatePath("/conversas");
  return { ok: r.ok, mensagem: r.ok ? "Mensagem enviada ao cliente." : r.mensagem, conversaId: achada.conversa.id };
}

export async function descartarSugestao(id: string): Promise<EstadoConversa> {
  const usuario = await usuarioAtual();
  if (!z.uuid().safeParse(id).success) return { ok: false, mensagem: "Sugestão inválida." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("envios_sugeridos")
    .update({ status: "descartado", decidido_por: usuario.id, decidido_em: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pendente");
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Sugestão descartada." };
}

/** Passa a conversa para outra pessoa (vendedor ↔ chefe). Fica uma nota no histórico. */
export async function transferirConversa(conversaId: string, usuarioId: string): Promise<EstadoConversa> {
  await usuarioAtual();
  if (!z.uuid().safeParse(conversaId).success || !z.uuid().safeParse(usuarioId).success) {
    return { ok: false, mensagem: "Escolha para quem transferir." };
  }
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("conversas")
    .update({ responsavel_id: usuarioId })
    .eq("id", conversaId)
    .select("id");
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  if (!data?.length) return { ok: false, mensagem: "Você não pode transferir esta conversa." };
  revalidatePath(`/conversas/${conversaId}`);
  revalidatePath("/conversas");
  return { ok: true, mensagem: "Conversa transferida." };
}

export async function mudarSituacaoConversa(
  conversaId: string,
  status: "aberta" | "encerrada",
): Promise<EstadoConversa> {
  await usuarioAtual();
  if (!z.uuid().safeParse(conversaId).success) return { ok: false, mensagem: "Conversa inválida." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("conversas").update({ status }).eq("id", conversaId);
  if (error) return { ok: false, mensagem: mensagemErro(error.message) };
  revalidatePath(`/conversas/${conversaId}`);
  revalidatePath("/conversas");
  return { ok: true, mensagem: status === "encerrada" ? "Conversa encerrada." : "Conversa reaberta." };
}
