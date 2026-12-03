"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { exigirPerfil } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import type { EstadoAcao } from "./acoes";

const esquemaEtapa = z.object({
  id: z
    .string()
    .optional()
    .transform((v) => v?.trim() || null)
    .pipe(z.uuid().nullable()),
  nome: z.string().trim().min(2, "Informe o nome da etapa").max(40),
  ordem: z.coerce.number().int().min(1).max(999),
  ativa: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

/** Etapas em andamento: criar, renomear, reordenar, desligar. Ganho e Perdido só mudam de nome. */
export async function salvarEtapa(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const lido = esquemaEtapa.safeParse(Object.fromEntries(form));
  if (!lido.success) return { ok: false, mensagem: lido.error.issues[0]?.message ?? "Dados inválidos" };
  const { id, nome, ordem, ativa } = lido.data;
  const supabase = await criarClienteServidor();
  if (id) {
    const { data: atual } = await supabase.from("etapas_funil").select("tipo").eq("id", id).maybeSingle();
    if (!atual) return { ok: false, mensagem: "Etapa não encontrada." };
    const campos = atual.tipo === "aberta" ? { nome, ordem, ativa } : { nome };
    const { error } = await supabase.from("etapas_funil").update(campos).eq("id", id);
    if (error) return { ok: false, mensagem: "Não foi possível salvar a etapa." };
  } else {
    const { error } = await supabase.from("etapas_funil").insert({ nome, ordem, tipo: "aberta", ativa: true });
    if (error) return { ok: false, mensagem: "Não foi possível criar a etapa." };
  }
  revalidatePath("/configuracoes");
  revalidatePath("/oportunidades");
  return { ok: true, mensagem: id ? "Etapa salva." : "Etapa criada." };
}

const opcional = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => v?.trim() || null)
    .pipe(z.string().max(max).nullable());

const esquemaEmpresa = z.object({
  nome: z.string().trim().min(2, "Informe o nome da empresa").max(120),
  cnpj: opcional(20),
  telefone: opcional(40),
  endereco: opcional(200),
  condicoes: opcional(2000),
  validade_proposta_dias: z.coerce.number().int().min(1, "Validade: pelo menos 1 dia").max(180),
  // "" mantém, "remover" apaga, data URL troca
  logo: z.string().optional(),
});

/** Nome, contatos, logo e condições que saem na proposta em PDF. */
export async function salvarEmpresa(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const lido = esquemaEmpresa.safeParse(Object.fromEntries(form));
  if (!lido.success) return { ok: false, mensagem: lido.error.issues[0]?.message ?? "Dados inválidos" };
  const { logo, ...campos } = lido.data;
  let logoCampo: { logo?: string | null } = {};
  if (logo === "remover") logoCampo = { logo: null };
  else if (logo) {
    if (!/^data:image\/(png|jpeg);base64,/.test(logo)) return { ok: false, mensagem: "Logo precisa ser PNG ou JPG." };
    if (logo.length > 400_000) return { ok: false, mensagem: "Logo grande demais; use uma imagem menor." };
    logoCampo = { logo };
  }
  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("empresa")
    .update({ ...campos, ...logoCampo })
    .eq("id", 1);
  if (error) return { ok: false, mensagem: "Não foi possível salvar os dados da empresa." };
  revalidatePath("/configuracoes");
  return { ok: true, mensagem: "Dados da proposta salvos." };
}
