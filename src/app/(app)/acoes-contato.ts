"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { hojeBr } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export type RespostaContato = { ok: true; mensagem: string } | { ok: false; mensagem: string };

const entrada = z.object({
  clienteId: z.uuid(),
  tipo: z.enum(["ligacao", "whatsapp", "visita"]),
  resultado: z.enum(["conversou", "sem_resposta", "precisa_retornar", "outro"]),
  observacao: z.string().trim().max(1000).optional(),
  /** ISO com fuso; vazio = agora */
  data: z.iso.datetime({ offset: true }).optional(),
  proximo: z
    .object({
      data: z.iso.date(),
      motivo: z.string().trim().min(1).max(120),
    })
    .optional(),
});

export type EntradaContato = z.input<typeof entrada>;

/**
 * Registra o contato em nome de quem está logado. O banco conclui as tarefas abertas do cliente
 * (menos quando o resultado é "sem resposta"). "Marcar próximo contato" cria um lembrete para a própria pessoa.
 */
export async function registrarContato(dados: EntradaContato): Promise<RespostaContato> {
  const usuario = await usuarioAtual();
  const lido = entrada.safeParse(dados);
  if (!lido.success) return { ok: false, mensagem: "Confira os campos do contato." };
  const { clienteId, tipo, resultado, observacao, data, proximo } = lido.data;

  if (data && new Date(data).getTime() > Date.now() + 10 * 60_000) {
    return { ok: false, mensagem: "A data do contato não pode ser no futuro." };
  }
  if (proximo && proximo.data <= hojeBr()) {
    return { ok: false, mensagem: "O próximo contato precisa ser a partir de amanhã." };
  }

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("contatos").insert({
    cliente_id: clienteId,
    usuario_id: usuario.id,
    tipo,
    resultado,
    observacao: observacao || null,
    ...(data ? { data } : {}),
  });
  if (error) {
    return { ok: false, mensagem: "Não foi possível salvar o contato. Confira a conexão e tente de novo." };
  }

  let mensagem = resultado === "sem_resposta" ? "Contato salvo. A tarefa continua aberta." : "Contato salvo.";

  if (proximo) {
    const { data: aberta } = await supabase
      .from("tarefas")
      .select("id")
      .eq("cliente_id", clienteId)
      .eq("status", "aberta")
      .limit(1);
    if (aberta?.length) {
      mensagem += " O próximo contato não foi marcado porque o cliente ainda tem tarefa aberta.";
    } else {
      const { error: erroTarefa } = await supabase.from("tarefas").insert({
        cliente_id: clienteId,
        responsavel_id: usuario.id,
        nivel: usuario.perfil,
        prazo: proximo.data,
        origem: "manual",
        motivo: proximo.motivo,
      });
      mensagem += erroTarefa ? " Não foi possível marcar o próximo contato." : " Próximo contato marcado.";
    }
  }

  revalidatePath("/tarefas");
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/", "layout");
  return { ok: true, mensagem };
}
