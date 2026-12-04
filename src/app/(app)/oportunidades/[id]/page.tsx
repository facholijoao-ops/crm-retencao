import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, Landmark, Receipt } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import type { Compra, CreditoCliente, ItemOportunidade, Oportunidade } from "@/lib/database.types";
import {
  alertaProposta,
  CLASSE_TOM,
  explicarCredito,
  ROTULO_SITUACAO_CREDITO,
  TOM_SITUACAO_CREDITO,
} from "@/lib/credito";
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato";
import { numeroProposta, ROTULO_MOTIVO } from "@/lib/funil";
import { usuarioAtual } from "@/lib/sessao";
import { cn } from "@/lib/utils";
import { criarClienteServidor } from "@/lib/supabase/server";

import { carregarOpcoesForm } from "../dados";
import { FormOportunidade } from "../form-oportunidade";
import { BotoesProposta, EtapasOportunidade } from "./acoes-oportunidade";

export const metadata: Metadata = { title: "Oportunidade" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PaginaOportunidade({ params, searchParams }: PageProps<"/oportunidades/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const usuario = await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("oportunidades").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const op = data as Oportunidade;
  const sp = await searchParams;

  const [{ data: itens }, { data: cliente }, { data: vendedor }, opcoes, { data: compra }, { data: creditoLido }] =
    await Promise.all([
      supabase.from("itens_oportunidade").select("*").eq("oportunidade_id", id).order("ordem"),
      supabase.from("clientes").select("id, nome, cidade, uf, vendedor_id").eq("id", op.cliente_id).maybeSingle(),
      supabase.from("usuarios").select("nome").eq("id", op.vendedor_id).maybeSingle(),
      carregarOpcoesForm(usuario),
      op.compra_id
        ? supabase.from("compras").select("*").eq("id", op.compra_id).maybeSingle()
        : Promise.resolve({ data: null as Compra | null }),
      supabase.rpc("credito_de", { p_cliente: op.cliente_id }).maybeSingle(),
    ]);
  const credito = (creditoLido as CreditoCliente | null) ?? null;
  const lista = (itens ?? []) as ItemOportunidade[];
  const etapa = opcoes.etapas.find((e) => e.id === op.etapa_id);
  const aberta = etapa?.tipo !== "ganho" && etapa?.tipo !== "perdido";
  const podeEditar = usuario.perfil !== "vendedor" || op.vendedor_id === usuario.id;
  const nomeArquivo = `Proposta ${numeroProposta(op.numero)} - ${cliente?.nome ?? "cliente"}.pdf`.replace(
    /[\\/:*?"<>|]/g,
    "",
  );
  // a busca de cliente do formulário precisa conhecer o cliente desta oportunidade
  const clientes =
    cliente && !opcoes.clientes.some((c) => c.id === cliente.id) ? [...opcoes.clientes, cliente] : opcoes.clientes;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        titulo={op.titulo || `Oportunidade ${numeroProposta(op.numero)}`}
        subtitulo={
          <>
            <Link href={`/clientes/${op.cliente_id}`} className="text-foreground font-medium hover:underline">
              {cliente?.nome ?? "Cliente"}
            </Link>
            {" · "}
            {op.titulo ? `${numeroProposta(op.numero)} · ` : ""}safra {op.safra} · {vendedor?.nome ?? "—"}
          </>
        }
        voltar="/oportunidades"
      />

      {sp.nova === "1" && (
        <p className="bg-sucesso-suave text-sucesso flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm">
          <CheckCircle2 className="size-4" /> Oportunidade salva. Gere a proposta em PDF ou compartilhe abaixo.
        </p>
      )}

      <div className="bg-card space-y-4 rounded-xl border p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-muted-foreground text-xs">Valor previsto</div>
            <div className="text-3xl font-bold tabular-nums">{formatarMoeda(op.valor_previsto)}</div>
          </div>
          <div className="text-right text-sm">
            <div className="text-muted-foreground text-xs">Fechamento previsto</div>
            <div className="font-medium">{formatarData(op.data_prevista)}</div>
          </div>
        </div>
        {podeEditar && <EtapasOportunidade id={op.id} etapaId={op.etapa_id} etapas={opcoes.etapas} />}
        {etapa?.tipo === "perdido" && op.motivo_perda && (
          <p className="bg-perigo-suave text-perigo rounded-lg px-4 py-2.5 text-sm">
            Perdida em {formatarDataHora(op.fechada_em)} · motivo: <b>{ROTULO_MOTIVO[op.motivo_perda]}</b>
            {op.obs_perda ? ` · ${op.obs_perda}` : ""}
          </p>
        )}
        {etapa?.tipo === "ganho" && (
          <p className="bg-sucesso-suave text-sucesso flex flex-wrap items-center gap-2 rounded-lg px-4 py-2.5 text-sm">
            <Receipt className="size-4" />
            <span>
              Pedido ganho em {formatarDataHora(op.fechada_em)}.{" "}
              {compra
                ? `Faturado no ERP: compra de ${formatarData(compra.data)} no valor de ${formatarMoeda(compra.valor)}.`
                : "Aguardando a compra aparecer na próxima importação do ERP."}
            </span>
          </p>
        )}
        {credito && aberta && (
          <CreditoOportunidade
            clienteId={op.cliente_id}
            credito={credito}
            valor={Number(op.valor_previsto)}
            registro={op}
          />
        )}
        <BotoesProposta id={op.id} arquivo={nomeArquivo} podeExcluir={podeEditar && !op.compra_id} />
      </div>

      {aberta && podeEditar ? (
        <FormOportunidade
          inicial={{
            id: op.id,
            cliente_id: op.cliente_id,
            vendedor_id: op.vendedor_id,
            etapa_id: op.etapa_id,
            titulo: op.titulo ?? "",
            data_prevista: op.data_prevista ?? "",
            observacao: op.observacao ?? "",
            valor_previsto: Number(op.valor_previsto),
            itens: lista.map((i) => ({
              produto_id: i.produto_id,
              descricao: i.descricao,
              unidade: i.unidade,
              quantidade: Number(i.quantidade),
              preco_unitario: Number(i.preco_unitario),
              desconto_pct: Number(i.desconto_pct),
            })),
          }}
          clientes={clientes}
          produtos={opcoes.produtos}
          etapas={opcoes.etapas}
          vendedores={opcoes.vendedores}
          hoje={opcoes.hoje}
        />
      ) : (
        <section className="bg-card rounded-xl border">
          <h2 className="border-b px-4 py-3 font-semibold md:px-5">Itens</h2>
          {lista.length === 0 ? (
            <p className="text-muted-foreground px-5 py-6 text-sm">Sem itens; valor informado à mão.</p>
          ) : (
            <ul className="divide-y">
              {lista.map((i) => (
                <li key={i.id} className="flex items-baseline gap-3 px-4 py-2.5 text-sm md:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{i.descricao}</div>
                    <div className="text-muted-foreground text-xs tabular-nums">
                      {String(i.quantidade).replace(".", ",")} {i.unidade} × {formatarMoeda(i.preco_unitario)}
                      {Number(i.desconto_pct) > 0 && ` · ${String(i.desconto_pct).replace(".", ",")}% desc.`}
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums">{formatarMoeda(i.valor)}</span>
                </li>
              ))}
            </ul>
          )}
          {op.observacao && (
            <p className="text-muted-foreground border-t px-4 py-3 text-sm whitespace-pre-line md:px-5">
              {op.observacao}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

/** Crédito do cliente na oportunidade aberta: o vendedor vê antes de gerar ou enviar a proposta. */
function CreditoOportunidade({
  clienteId,
  credito,
  valor,
  registro,
}: {
  clienteId: string;
  credito: CreditoCliente;
  valor: number;
  registro: Pick<Oportunidade, "credito_situacao" | "credito_conferido_em">;
}) {
  const alerta = alertaProposta(credito, valor);
  const tom = TOM_SITUACAO_CREDITO[credito.situacao];
  const ruim = alerta.nivel === "bloqueio";
  return (
    <div
      className={cn(
        "rounded-lg px-4 py-2.5 text-sm",
        ruim ? "bg-perigo-suave text-perigo" : alerta.nivel === "aviso" ? "bg-alerta-suave text-alerta" : "bg-muted/60",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {ruim ? <AlertTriangle className="size-4" /> : <Landmark className="text-muted-foreground size-4" />}
        <span className="font-semibold">Crédito:</span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", CLASSE_TOM[tom])}>
          {ROTULO_SITUACAO_CREDITO[credito.situacao]}
        </span>
        <span className={cn(!ruim && !alerta.nivel && "text-muted-foreground")}>
          {alerta.mensagens[0] ?? explicarCredito(credito)}
        </span>
        <Link href={`/clientes/${clienteId}#titulo-credito`} className="text-primary ml-auto text-xs font-medium">
          Ver detalhes
        </Link>
      </div>
      {registro.credito_conferido_em && registro.credito_situacao && registro.credito_situacao !== credito.situacao && (
        <div className="text-muted-foreground mt-1 text-xs">
          Quando a oportunidade foi criada: {ROTULO_SITUACAO_CREDITO[registro.credito_situacao]}.
        </div>
      )}
    </div>
  );
}
