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
    perfil: z.enum(["vendedor", "chefe", "gerencia"]),
    regiao_id: uuidOuVazio,
  })
  .refine((u) => u.perfil === "gerencia" || u.regiao_id, { message: "Vendedor e chefe precisam de região" })
  .transform((u) => ({ ...u, regiao_id: u.perfil === "gerencia" ? null : u.regiao_id }));

function primeiroErro(e: z.ZodError) {
  return e.issues[0]?.message ?? "Dados inválidos";
}

/** Cria o login (auth.users) com a service role e o cadastro em usuarios com a sessão da gerência. */
export async function criarUsuario(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  await exigirPerfil("gerencia");
  const email = z.email("E-mail inválido").safeParse(String(form.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { ok: false, mensagem: primeiroErro(email.error) };
  const dados = esquemaUsuario.safeParse(Object.fromEntries(form));
  if (!dados.success) return { ok: false, mensagem: primeiroErro(dados.error) };

  const admin = criarClienteAdmin();
  const { data: criado, error: erroAuth } = await admin.auth.admin.createUser({
    email: email.data,
    email_confirm: true,
    user_metadata: { nome: dados.data.nome },
  });
  if (erroAuth || !criado.user) {
    const jaExiste = erroAuth?.code === "email_exists" || /already/i.test(erroAuth?.message ?? "");
    return { ok: false, mensagem: jaExiste ? "Já existe um login com esse e-mail." : `Erro ao criar login: ${erroAuth?.message}` };
  }

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("usuarios").insert({ id: criado.user.id, email: email.data, ...dados.data });
  if (error) {
    await admin.auth.admin.deleteUser(criado.user.id); // desfaz o login criado
    return { ok: false, mensagem: `Erro ao cadastrar: ${error.message}` };
  }

  revalidatePath("/configuracoes");
  return { ok: true, mensagem: `${dados.data.nome} cadastrado. Ele entra com o código que chega no e-mail.` };
}

export async function atualizarUsuario(_: EstadoAcao, form: FormData): Promise<EstadoAcao> {
  const eu = await exigirPerfil("gerencia");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { ok: false, mensagem: "Usuário inválido" };
  const dados = esquemaUsuario.safeParse(Object.fromEntries(form));
  if (!dados.success) return { ok: false, mensagem: primeiroErro(dados.error) };
  const ativo = form.get("ativo") === "on";

  if (id.data === eu.id && (!ativo || dados.data.perfil !== "gerencia")) {
    return { ok: false, mensagem: "Você não pode tirar o seu próprio acesso de gerência." };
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
        mensagem: `Este vendedor tem ${count} clientes na carteira. Reatribua os clientes antes de mudar perfil ou região.`,
      };
    }
  }

  const { error } = await supabase
    .from("usuarios")
    .update({ ...dados.data, ativo })
    .eq("id", id.data);
  if (error) return { ok: false, mensagem: error.message };

  revalidatePath("/configuracoes");
  return { ok: true, mensagem: "Salvo." };
}

const esquemaRegiao = z.object({
  id: uuidOuVazio,
  nome: z.string().trim().min(2, "Informe o nome da região"),
  chefe_id: uuidOuVazio,
  gerente_id: uuidOuVazio,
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
  return { ok: true, mensagem: id ? "Região salva." : "Região criada." };
}
