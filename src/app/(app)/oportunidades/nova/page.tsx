import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { somarDias } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { carregarOpcoesForm } from "../dados";
import { FormOportunidade } from "../form-oportunidade";

export const metadata: Metadata = { title: "Nova oportunidade" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NovaOportunidade({ searchParams }: PageProps<"/oportunidades/nova">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const o = await carregarOpcoesForm(usuario);
  const visitaId = typeof sp.visita === "string" && UUID.test(sp.visita) ? sp.visita : null;
  // oportunidade aberta a partir de uma visita técnica: já vem com cliente, observação e produto indicado
  const visita = visitaId
    ? (
        await (await criarClienteServidor())
          .from("visitas")
          .select("id, cliente_id, praga, recomendacao, produto_id, produto_texto, anotacao, oportunidade_id")
          .eq("id", visitaId)
          .maybeSingle()
      ).data
    : null;
  const clienteId = visita?.cliente_id ?? (typeof sp.cliente === "string" ? sp.cliente : null);
  const produto = visita?.produto_id ? o.produtos.find((p) => p.id === visita.produto_id) : null;
  const observacao = visita
    ? [
        "Da visita técnica.",
        visita.praga && `Praga/problema: ${visita.praga}.`,
        visita.recomendacao && `Recomendação: ${visita.recomendacao}.`,
        !produto && visita.produto_texto && `Produto indicado: ${visita.produto_texto}.`,
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader
        titulo="Nova oportunidade"
        subtitulo="Cliente, produtos e quando deve fechar. Dá para gerar a proposta logo depois."
        voltar={clienteId ? `/clientes/${clienteId}` : "/oportunidades"}
      />
      <FormOportunidade
        inicial={{
          id: null,
          visita_id: visita && !visita.oportunidade_id ? visita.id : null,
          cliente_id: clienteId,
          vendedor_id: null,
          etapa_id: null,
          titulo: visita?.praga ? `Tratamento: ${visita.praga}` : "",
          data_prevista: somarDias(o.hoje, 15),
          observacao: observacao,
          valor_previsto: 0,
          itens: produto
            ? [
                {
                  produto_id: produto.id,
                  descricao: produto.nome,
                  unidade: produto.unidade,
                  quantidade: 1,
                  preco_unitario: produto.preco_tabela,
                  desconto_pct: 0,
                },
              ]
            : [],
        }}
        clientes={o.clientes}
        produtos={o.produtos}
        etapas={o.etapas}
        vendedores={o.vendedores}
        hoje={o.hoje}
      />
    </div>
  );
}
