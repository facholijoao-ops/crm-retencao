import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { somarDias } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";

import { carregarOpcoesForm } from "../dados";
import { FormOportunidade } from "../form-oportunidade";

export const metadata: Metadata = { title: "Nova oportunidade" };

export default async function NovaOportunidade({ searchParams }: PageProps<"/oportunidades/nova">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const o = await carregarOpcoesForm(usuario);
  const clienteId = typeof sp.cliente === "string" ? sp.cliente : null;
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
          cliente_id: clienteId,
          vendedor_id: null,
          etapa_id: null,
          titulo: "",
          data_prevista: somarDias(o.hoje, 15),
          observacao: "",
          valor_previsto: 0,
          itens: [],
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
