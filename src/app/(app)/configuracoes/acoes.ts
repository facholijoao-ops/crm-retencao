"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { exigirPerfil } from "@/lib/sessao";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoAcao = { ok: boolean; mensagem: string } | null;

// campo vazio (ou select desabilitado, que nem vai no formulário) vira null
const uuidOuVazio = z
  .string()
  .optional()
  .transform((v) => v?.trim() || null)
  .pipe(z.uuid().nullable());

const esquemaUsuario = z
  .object({
    nome: z.string().trim().min(2, "Informe o nome"),
    perfil: z.enum(["vendedor", "supervisor", "chefe", "gerencia"]),
    regiao_id: uuidOuVazio,
    supervisor_id: uuidOuVazio,
  })
  .refine((u) => u.perfil === "gerencia" || u.regiao_id, {
    message: "Representante, supervisor e gerente regional precisam de região",
  })
  .transform((u) => ({
    ...u,
    regiao_id: u.perfil === "gerencia" ? null : u.regiao_id,
    // só representante tem supervisor
    supervisor_id: u.perfil === "vendedor" ? u.supervisor_id : null,
  }));

function primeiroErro(e: z.ZodError) {
  return e.issues[0]?.message ?? "Dados inválidos";
}

/** Cria o login (auth.users) com a service role e o cadastro em usuarios com a sessão da gerência. */
export async function criarUsuario(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const email = z.email("E-mail inválido").safeParse(
    String(form.get("email") ?? "")
      .trim()
      .toLowerCase(),
  );
  if (!email.success) return { ok: false, mensagem: primeiroErro(email.error) };
  const dados = esquemaUsuario.safeParse(Object.fromEntries(form));
  if (!dados.success) return { ok: false, mensagem: primeiroErro(dados.error) };

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      ok: false,
      mensagem:
        "Para cadastrar por aqui falta a chave SUPABASE_SERVICE_ROLE_KEY na Vercel. Enquanto isso, crie o login no painel do Supabase.",
    };
  }
  const admin = criarClienteAdmin();
  const { data: criado, error: erroAuth } = await admin.auth.admin.createUser({
    email: email.data,
    email_confirm: true,
    user_metadata: { nome: dados.data.nome },
  });
  if (erroAuth || !criado.user) {
    const jaExiste = erroAuth?.code === "email_exists" || /already/i.test(erroAuth?.message ?? "");
    return {
      ok: false,
      mensagem: jaExiste ? "Já existe um login com esse e-mail." : `Erro ao criar login: ${erroAuth?.message}`,
    };
  }

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("usuarios").insert({ id: criado.user.id, email: email.data, ...dados.data });
  if (error) {
    await admin.auth.admin.deleteUser(criado.user.id); // desfaz o login criado
    return { ok: false, mensagem: `Erro ao cadastrar: ${error.message}` };
  }

  revalidatePath("/configuracoes");
  return {
    ok: true,
    mensagem: `${dados.data.nome} cadastrado. Ele entra com o código que chega no e-mail.`,
  };
}

export async function atualizarUsuario(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  const eu = await exigirPerfil("gerencia");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { ok: false, mensagem: "Usuário inválido" };
  const dados = esquemaUsuario.safeParse(Object.fromEntries(form));
  if (!dados.success) return { ok: false, mensagem: primeiroErro(dados.error) };
  const ativo = form.get("ativo") === "on";

  if (id.data === eu.id && (!ativo || dados.data.perfil !== "gerencia")) {
    return {
      ok: false,
      mensagem: "Você não pode tirar o seu próprio acesso de gerência.",
    };
  }

  const supabase = await criarClienteServidor();
  // vendedor que muda de perfil ou de região deixaria a carteira com um vendedor de fora
  const { data: antes } = await supabase.from("usuarios").select("perfil, regiao_id").eq("id", id.data).single();
  if (antes?.perfil === "vendedor" && (dados.data.perfil !== "vendedor" || dados.data.regiao_id !== antes.regiao_id)) {
    const { count } = await supabase
      .from("clientes")
      .select("id", { count: "exact", head: true })
      .eq("vendedor_id", id.data);
    if ((count ?? 0) > 0) {
      return {
        ok: false,
        mensagem: `Este representante tem ${count} clientes na carteira. Reatribua os clientes antes de mudar perfil ou região.`,
      };
    }
  }

  const { error } = await supabase
    .from("usuarios")
    .update({ ...dados.data, ativo })
    .eq("id", id.data);
  if (error)
    return {
      ok: false,
      mensagem: error.code === "23514" ? "O supervisor precisa ser da mesma região do representante." : error.message,
    };

  revalidatePath("/configuracoes");
  return { ok: true, mensagem: "Salvo." };
}

const esquemaRegiao = z.object({
  id: uuidOuVazio,
  nome: z.string().trim().min(2, "Informe o nome da região"),
  chefe_id: uuidOuVazio,
  gerente_id: uuidOuVazio,
  piloto: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

export async function salvarRegiao(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const dados = esquemaRegiao.safeParse(Object.fromEntries(form));
  if (!dados.success) return { ok: false, mensagem: primeiroErro(dados.error) };
  const { id, ...campos } = dados.data;

  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("regioes").update(campos).eq("id", id)
    : await supabase.from("regioes").insert(campos);
  if (error) {
    return {
      ok: false,
      mensagem: error.code === "23505" ? "Já existe uma região com esse nome." : error.message,
    };
  }
  revalidatePath("/configuracoes");
  revalidatePath("/painel");
  return { ok: true, mensagem: id ? "Região salva." : "Região criada." };
}

const esquemaRegras = z.object({
  prazo_vendedor_dias: z.coerce.number().int().min(1, "Prazo do representante: pelo menos 1 dia").max(60),
  prazo_chefe_dias: z.coerce.number().int().min(1, "Prazo de cada escalada: pelo menos 1 dia").max(60),
  multiplicador_inativo: z.coerce.number().min(1, "Multiplicador: pelo menos 1").max(10),
  inicio_safra_mes: z.coerce.number().int().min(1).max(12),
  periodo_meses: z.coerce.number().pipe(z.union([z.literal(6), z.literal(12)], "Período: 6 ou 12 meses")),
  antecedencia_janela_dias: z.coerce
    .number()
    .int()
    .min(0, "Aviso da janela: 0 a 120 dias")
    .max(120, "Aviso da janela: 0 a 120 dias"),
  credito_tolerancia_dias: z.coerce
    .number()
    .int()
    .min(0, "Tolerância de atraso: 0 a 60 dias")
    .max(60, "Tolerância de atraso: 0 a 60 dias"),
  credito_alerta_pct: z.coerce
    .number()
    .int()
    .min(50, "Alerta de limite: 50% a 100%")
    .max(100, "Alerta de limite: 50% a 100%"),
  bom_pagador_pct: z.coerce.number().int().min(50, "Bom pagador: 50% a 100%").max(100, "Bom pagador: 50% a 100%"),
});

/** Prazos da régua (linha única de regras_regua). */
export async function salvarRegras(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const lido = esquemaRegras.safeParse({
    prazo_vendedor_dias: form.get("prazo_vendedor_dias"),
    prazo_chefe_dias: form.get("prazo_chefe_dias"),
    multiplicador_inativo: String(form.get("multiplicador_inativo") ?? "").replace(",", "."),
    inicio_safra_mes: form.get("inicio_safra_mes"),
    periodo_meses: form.get("periodo_meses"),
    antecedencia_janela_dias: form.get("antecedencia_janela_dias"),
    credito_tolerancia_dias: form.get("credito_tolerancia_dias"),
    credito_alerta_pct: form.get("credito_alerta_pct"),
    bom_pagador_pct: form.get("bom_pagador_pct"),
  });
  if (!lido.success) return { ok: false, mensagem: primeiroErro(lido.error) };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("regras_regua").update(lido.data).eq("id", 1);
  if (error) return { ok: false, mensagem: "Não foi possível salvar os prazos." };
  revalidatePath("/configuracoes");
  revalidatePath("/painel");
  return {
    ok: true,
    mensagem:
      "Regras salvas. Os prazos e o crédito valem a partir da próxima rodada da régua; o período da retenção, já nos painéis.",
  };
}

/** Roda a régua agora, com a data de hoje. Útil para testar; a rodada automática é às 6h. */
export async function rodarReguaAgora(): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("rodar_regua_agora");
  if (error || !data) return { ok: false, mensagem: "Não foi possível rodar a régua." };
  revalidatePath("/", "layout");
  return {
    ok: true,
    mensagem: `Régua rodada: ${data.tarefas_novas} tarefas novas, ${data.tarefas_janela ?? 0} de janela de compra, ${data.escaladas_para_supervisor ?? 0} escaladas para supervisores, ${data.escaladas_para_chefe} para gerentes regionais, ${data.escaladas_para_gerencia} para a gerência, ${data.novos_em_risco} clientes passaram a em risco e ${data.novos_inativos} a inativos.`,
  };
}
