import { NextResponse } from "next/server";

import type { Empresa, ItemOportunidade, Oportunidade } from "@/lib/database.types";
import { formatarData, formatarTelefone, hojeBr, somarDias } from "@/lib/formato";
import { numeroProposta } from "@/lib/funil";
import { gerarPropostaPdf } from "@/lib/proposta-pdf";
import { criarClienteServidor } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PDF da proposta. A RLS decide se a pessoa pode ver a oportunidade. */
export async function GET(_req: Request, ctx: RouteContext<"/oportunidades/[id]/proposta">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new NextResponse("Não encontrada", { status: 404 });
  const supabase = await criarClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Entre no CRM para baixar a proposta", { status: 401 });

  const { data } = await supabase.from("oportunidades").select("*").eq("id", id).maybeSingle();
  if (!data) return new NextResponse("Não encontrada", { status: 404 });
  const op = data as Oportunidade;
  const [{ data: itens }, { data: cliente }, { data: vendedor }, { data: empresa }] = await Promise.all([
    supabase.from("itens_oportunidade").select("*").eq("oportunidade_id", id).order("ordem"),
    supabase.from("clientes").select("nome, codigo_erp, cidade, uf, telefone").eq("id", op.cliente_id).maybeSingle(),
    supabase.from("usuarios").select("nome, email").eq("id", op.vendedor_id).maybeSingle(),
    supabase.from("empresa").select("*").maybeSingle(),
  ]);
  const emp = (empresa ?? { nome: "Proposta comercial", validade_proposta_dias: 15 }) as Partial<Empresa>;
  const hoje = hojeBr();

  const pdf = await gerarPropostaPdf({
    numero: numeroProposta(op.numero),
    emitidaEm: formatarData(hoje),
    validaAte: formatarData(somarDias(hoje, emp.validade_proposta_dias ?? 15)),
    safra: op.safra,
    empresa: {
      nome: emp.nome ?? "Proposta comercial",
      cnpj: emp.cnpj ?? null,
      telefone: emp.telefone ?? null,
      endereco: emp.endereco ?? null,
      logo: emp.logo ?? null,
    },
    cliente: {
      nome: cliente?.nome ?? "Cliente",
      codigo: cliente?.codigo_erp ?? "",
      cidade: cliente?.cidade ?? null,
      uf: cliente?.uf ?? null,
      telefone: cliente?.telefone ? formatarTelefone(cliente.telefone) : null,
    },
    vendedor: { nome: vendedor?.nome ?? "", email: vendedor?.email ?? "" },
    itens: ((itens ?? []) as ItemOportunidade[]).map((i) => ({
      descricao: i.descricao,
      unidade: i.unidade,
      quantidade: Number(i.quantidade),
      preco: Number(i.preco_unitario),
      desconto: Number(i.desconto_pct),
      valor: Number(i.valor),
    })),
    total: Number(op.valor_previsto),
    observacao: op.observacao,
    condicoes: emp.condicoes ?? null,
  });

  const nome = `Proposta ${numeroProposta(op.numero)}.pdf`;
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${nome}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
