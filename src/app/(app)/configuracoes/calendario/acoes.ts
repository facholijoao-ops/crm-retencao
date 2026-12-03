"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { exigirPerfil } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import type { EstadoAcao } from "../acoes";

const uuidOpcional = z
  .string()
  .optional()
  .transform((v) => v?.trim() || null)
  .pipe(z.uuid().nullable());

const esquemaCultura = z.object({
  original: z
    .string()
    .optional()
    .transform((v) => v?.trim() || null),
  nome: z
    .string()
    .trim()
    .min(2, "Informe o nome da cultura")
    .max(40)
    .transform((v) => v.toLowerCase()),
  base: z.enum(["ha", "cabeca"]),
  ticket_medio: z
    .string()
    .transform((v) => Number(v.replace(/\./g, "").replace(",", ".")))
    .pipe(z.number("Ticket inválido").min(0, "Ticket não pode ser negativo").max(10_000_000)),
});

function revalidar() {
  revalidatePath("/configuracoes");
  revalidatePath("/configuracoes/calendario");
  revalidatePath("/painel");
}

/** Cria a cultura ou muda nome, base e ticket médio (renomear leva junto o calendário). */
export async function salvarCultura(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const lido = esquemaCultura.safeParse(Object.fromEntries(form));
  if (!lido.success) return { ok: false, mensagem: lido.error.issues[0]?.message ?? "Dados inválidos" };
  const { original, ...campos } = lido.data;
  const supabase = await criarClienteServidor();
  const { error } = original
    ? await supabase
        .from("culturas")
        .update({ ...campos, atualizada_em: new Date().toISOString() })
        .eq("nome", original)
    : await supabase.from("culturas").insert(campos);
  if (error)
    return {
      ok: false,
      mensagem: error.code === "23505" ? "Já existe uma cultura com esse nome." : "Não foi possível salvar a cultura.",
    };
  revalidar();
  return { ok: true, mensagem: original ? "Cultura salva." : "Cultura criada." };
}

const esquemaJanela = z
  .object({
    id: uuidOpcional,
    cultura: z.string().trim().min(1),
    regiao_id: uuidOpcional,
    etapa: z.enum(["pre_plantio", "plantio", "cobertura", "colheita", "seca", "aguas", "outra"]),
    mes_inicio: z.coerce.number().int().min(1).max(12),
    mes_fim: z.coerce.number().int().min(1).max(12),
    compra: z
      .string()
      .optional()
      .transform((v) => v === "on"),
  })
  .refine(
    (d) => ((d.mes_fim - d.mes_inicio + 12) % 12) + 1 <= 11,
    "A janela não pode durar o ano todo: escolha meses de início e fim diferentes ou mais curtos.",
  );

/** Janela do calendário (cultura × etapa × região). Sem região = vale para todas. */
export async function salvarJanela(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const lido = esquemaJanela.safeParse(Object.fromEntries(form));
  if (!lido.success) return { ok: false, mensagem: lido.error.issues[0]?.message ?? "Dados inválidos" };
  const { id, ...campos } = lido.data;
  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("calendario_safra").update(campos).eq("id", id)
    : await supabase.from("calendario_safra").insert(campos);
  if (error)
    return {
      ok: false,
      mensagem:
        error.code === "23505"
          ? "Essa cultura já tem essa etapa nessa região. Edite a linha que já existe."
          : "Não foi possível salvar a janela.",
    };
  revalidar();
  return { ok: true, mensagem: id ? "Janela salva." : "Janela criada." };
}

export async function excluirJanela(id: string): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  if (!z.uuid().safeParse(id).success) return { ok: false, mensagem: "Dados inválidos" };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("calendario_safra").delete().eq("id", id);
  if (error) return { ok: false, mensagem: "Não foi possível excluir." };
  revalidar();
  return { ok: true, mensagem: "Janela excluída." };
}
