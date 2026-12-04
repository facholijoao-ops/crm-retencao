"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { exigirPerfil } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { contarVariaveis } from "@/lib/whatsapp";

import type { EstadoAcao } from "../acoes";

const VARIAVEIS = ["cliente_nome", "vendedor_nome", "cultura", "empresa_nome"] as const;

const esquema = z.object({
  id: z.uuid().nullable(),
  nome: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,250}$/, "Nome na Meta: só letras minúsculas, números e _ (igual ao modelo criado lá)"),
  rotulo: z.string().trim().min(1, "Dê um nome para a equipe reconhecer").max(80),
  idioma: z.string().trim().min(2).max(10).default("pt_BR"),
  categoria: z.enum(["utility", "marketing"]),
  finalidade: z.enum(["recompra", "oferta_safra", "pos_venda", "outro"]),
  corpo: z.string().trim().min(1, "Cole o texto do modelo").max(1024),
  variaveis: z.array(z.enum(VARIAVEIS)).max(10),
  ativo: z.boolean(),
});

/** Cria ou altera um modelo (o mesmo texto aprovado na Meta). */
export async function salvarModelo(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const lido = esquema.safeParse({
    id: (form.get("id") as string) || null,
    nome: form.get("nome"),
    rotulo: form.get("rotulo"),
    idioma: form.get("idioma") || "pt_BR",
    categoria: form.get("categoria"),
    finalidade: form.get("finalidade"),
    corpo: form.get("corpo"),
    variaveis: form.getAll("variaveis").filter(Boolean),
    ativo: form.get("ativo") === "on",
  });
  if (!lido.success) return { ok: false, mensagem: lido.error.issues[0]?.message ?? "Dados inválidos" };
  const d = lido.data;
  const n = contarVariaveis(d.corpo);
  if (n !== d.variaveis.length) {
    return {
      ok: false,
      mensagem: `O texto usa ${n} variável(is) ({{1}}, {{2}}…) e você escolheu ${d.variaveis.length}. Escolha uma para cada.`,
    };
  }
  const supabase = await criarClienteServidor();
  const { id, ...resto } = d;
  const campos = { ...resto, atualizado_em: new Date().toISOString() };
  const { error } = id
    ? await supabase.from("modelos_whatsapp").update(campos).eq("id", id)
    : await supabase.from("modelos_whatsapp").insert(campos);
  if (error) {
    return {
      ok: false,
      mensagem: /duplicate|unique/i.test(error.message) ? "Já existe um modelo com esse nome." : error.message,
    };
  }
  revalidatePath("/configuracoes/whatsapp");
  return { ok: true, mensagem: "Modelo salvo." };
}
