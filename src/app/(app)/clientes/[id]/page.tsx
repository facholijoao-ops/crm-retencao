import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CalendarClock, Handshake, ListChecks, MapPin, MessageCircle, Package, Phone, Plus } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { CulturaIcone } from "@/components/cultura-icone";
import { PageHeader } from "@/components/page-header";
import { RegistroContato } from "@/components/registro-contato";
import { PontoStatus } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type { StatusCliente } from "@/lib/database.types";
import { numeroProposta } from "@/lib/funil";
import { faixaMeses, proximoInicio } from "@/lib/safra";
import {
  capitalizar,
  diasDesde,
  formatarData,
  formatarMoeda,
  hojeBr,
  linkLigar,
  linkWhatsApp,
  somarDias,
} from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { AbasCliente, type EventoLinha } from "./abas-cliente";
import { CreditoClienteSecao } from "./credito-cliente";
import { PerfilAgro, type JanelaCliente } from "./perfil-agro";
import { VisitasCliente, type VisitaFicha } from "./visitas-cliente";
import { WhatsAppCrm } from "./whatsapp-crm";
import { numeroWhatsApp, parametrosModelo, preencherModelo } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Ficha do cliente" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SITUACAO: Record<StatusCliente, { rotulo: string; classe: string }> = {
  ativo: {
    rotulo: "Ativo na carteira",
    classe: "bg-sucesso-suave text-sucesso",
  },
  em_risco: { rotulo: "Em risco", classe: "bg-alerta-suave text-alerta" },
  inativo: { rotulo: "Inativo", classe: "bg-perigo-suave text-perigo" },
};

function motivo(status: StatusCliente, dias: number | null, ciclo: number) {
  if (dias === null) return "Ainda sem compras importadas.";
  if (status === "ativo") return `Comprou há ${dias} dias; o ritmo normal dele é a cada ${ciclo} dias.`;
  if (status === "em_risco") return `Está há ${dias} dias sem comprar, além do ritmo normal de ${ciclo} dias.`;
  return `Está há ${dias} dias sem comprar, bem acima do ritmo normal de ${ciclo} dias.`;
}

export default async function FichaCliente({ params }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const usuario = await usuarioAtual();
  const supabase = await criarClienteServidor();

  // A RLS devolve null para cliente que o usuário não pode ver: vira "não encontrado".
  const { data: cliente } = await supabase.from("clientes").select("*").eq("id", id).maybeSingle();
  if (!cliente) notFound();

  const [
    { data: compras },
    { data: contatos },
    { data: regiao },
    { data: pessoas },
    { data: tarefa },
    { data: oportunidades },
    { data: etapas },
    { data: tabelaCulturas },
    { data: calendario },
    { data: visitas },
    { data: conversa },
    { data: modelosZap },
    { data: empresa },
    { data: credito },
    { data: titulosAbertos },
    { data: titulosPagos },
    { data: regras },
  ] = await Promise.all([
    supabase.from("compras").select("id, data, valor").eq("cliente_id", id).order("data", { ascending: false }),
    supabase.from("contatos").select("*").eq("cliente_id", id).order("data", { ascending: false }).limit(100),
    supabase.from("regioes").select("id, nome").eq("id", cliente.regiao_id).maybeSingle(),
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
    supabase.from("tarefas").select("*").eq("cliente_id", id).eq("status", "aberta").maybeSingle(),
    supabase
      .from("oportunidades")
      .select("id, numero, titulo, etapa_id, valor_previsto, data_prevista, safra")
      .eq("cliente_id", id)
      .order("criada_em", { ascending: false })
      .limit(20),
    supabase.from("etapas_funil").select("id, nome, tipo"),
    supabase.from("culturas").select("nome, base, ticket_medio").order("nome"),
    cliente.culturas.length
      ? supabase
          .from("calendario_safra")
          .select("*")
          .in("cultura", cliente.culturas)
          .or(`regiao_id.is.null,regiao_id.eq.${cliente.regiao_id}`)
      : Promise.resolve({ data: [] as never[] }),
    supabase
      .from("visitas")
      .select(
        "id, usuario_id, planejada_para, status, tipo, checkin_em, checkout_em, anotacao, praga, recomendacao, produto_texto, oportunidade_id",
      )
      .eq("cliente_id", id)
      .order("planejada_para", { ascending: false })
      .limit(10),
    supabase.from("conversas").select("id").eq("cliente_id", id).limit(1).maybeSingle(),
    supabase.from("modelos_whatsapp").select("*").eq("ativo", true).order("rotulo"),
    supabase.from("empresa").select("nome").eq("id", 1).maybeSingle(),
    supabase.rpc("credito_de", { p_cliente: id }).maybeSingle(),
    supabase.from("titulos").select("*").eq("cliente_id", id).is("pago_em", null).order("vencimento").limit(50),
    supabase
      .from("titulos")
      .select("*")
      .eq("cliente_id", id)
      .not("pago_em", "is", null)
      .order("pago_em", { ascending: false })
      .limit(12),
    supabase.from("regras_regua").select("credito_tolerancia_dias").eq("id", 1).maybeSingle(),
  ]);
  // fotos só das 3 visitas feitas mais recentes (são pesadas)
  const comFoto = (visitas ?? [])
    .filter((v) => v.status === "realizada")
    .slice(0, 3)
    .map((v) => v.id);
  const { data: fotos } = comFoto.length
    ? await supabase.from("visita_fotos").select("visita_id, imagem").in("visita_id", comFoto).order("criada_em")
    : { data: [] };

  // calendário que vale para a região (a linha da região substitui a padrão) → próximas janelas de compra
  const hoje = hojeBr();
  const linhas = calendario ?? [];
  const efetivo = linhas.filter(
    (c) =>
      c.regiao_id === cliente.regiao_id ||
      !linhas.some((o) => o.regiao_id === cliente.regiao_id && o.cultura === c.cultura && o.etapa === c.etapa),
  );
  const janelas: JanelaCliente[] = efetivo
    .filter((c) => c.compra)
    .map((c) => {
      const inicio = proximoInicio(c.mes_inicio, hoje);
      return {
        cultura: c.cultura,
        etapa: c.etapa,
        inicio,
        dias: -(diasDesde(inicio) ?? 0),
        faixa: faixaMeses(c.mes_inicio, c.mes_fim),
      };
    })
    .sort((a, b) => (a.inicio < b.inicio ? -1 : 1))
    .slice(0, 3);
  const umAno = somarDias(hoje, -365);
  const comprado12m = (compras ?? []).filter((c) => c.data > umAno).reduce((s, c) => s + Number(c.valor), 0);
  const etapa = new Map((etapas ?? []).map((e) => [e.id, e]));

  const nomePessoa = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));
  const vendedor = cliente.vendedor_id ? nomePessoa.get(cliente.vendedor_id) : null;
  const ultima = (compras ?? [])[0];
  const dias = diasDesde(cliente.ultima_compra);
  const proxima = cliente.ultima_compra ? somarDias(cliente.ultima_compra, cliente.ciclo_dias) : null;
  const diasProxima = proxima ? -(diasDesde(proxima) ?? 0) : null;
  const ligar = linkLigar(cliente.telefone);
  const whats = linkWhatsApp(cliente.telefone);
  const situacao = SITUACAO[cliente.status];

  const eventos: EventoLinha[] = [
    ...(contatos ?? []).map((c) => ({
      tipo: "contato" as const,
      id: c.id,
      quando: c.data,
      canal: c.tipo,
      pessoa: nomePessoa.get(c.usuario_id) ?? "—",
      resultado: c.resultado,
      observacao: c.observacao,
    })),
    ...(compras ?? []).map((c) => ({
      tipo: "compra" as const,
      id: c.id,
      quando: c.data,
      valor: Number(c.valor),
    })),
  ].sort((a, b) => (a.quando < b.quando ? 1 : -1));

  return (
    <div className="space-y-5">
      <PageHeader titulo="Ficha do cliente" voltar="/clientes" />

      <div className="flex items-center gap-4">
        <CulturaIcone
          cultura={cliente.cultura}
          className="bg-accent text-accent-foreground size-16 rounded-xl md:size-20"
        />
        <div className="min-w-0">
          <h2 className="text-2xl leading-tight font-bold md:text-3xl">{cliente.nome}</h2>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm md:text-base">
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-4" />
              {[cliente.cidade, cliente.uf].filter(Boolean).join(" – ") || "Sem município"}
            </span>
            <span>Código {cliente.codigo_erp}</span>
            {cliente.cultura && <span>{capitalizar(cliente.cultura)}</span>}
          </p>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_1fr_16rem]">
        <div className="bg-card flex items-center gap-3 rounded-xl border p-4">
          <Avatar nome={vendedor ?? "?"} className="size-11 text-sm" />
          <div className="min-w-0">
            <div className="text-muted-foreground text-xs">Representante responsável</div>
            <div className="truncate font-semibold">{vendedor ?? "Sem representante (tarefas vão para o gerente regional)"}</div>
          </div>
        </div>

        <div className="bg-card rounded-xl border p-4">
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-2.5 py-0.5 text-sm font-semibold",
              situacao.classe,
            )}
          >
            <PontoStatus status={cliente.status} />
            {situacao.rotulo}
          </span>
          <p className="text-muted-foreground mt-1.5 text-sm">{motivo(cliente.status, dias, cliente.ciclo_dias)}</p>
        </div>

        <div className="grid grid-cols-2 gap-2 lg:row-span-2 lg:grid-cols-1 lg:content-start">
          {ligar ? (
            <Button asChild size="lg" variant="outline" className="bg-card h-12 text-base">
              <a href={ligar}>
                <Phone /> Ligar
              </a>
            </Button>
          ) : (
            <Button size="lg" variant="outline" disabled className="h-12">
              <Phone /> Sem telefone
            </Button>
          )}
          {whats ? (
            <Button
              asChild
              size="lg"
              className="bg-sucesso-suave text-sucesso hover:bg-sucesso-suave/70 h-12 text-base shadow-none"
            >
              <a href={whats} target="_blank" rel="noopener noreferrer">
                <MessageCircle /> WhatsApp
              </a>
            </Button>
          ) : (
            <Button size="lg" disabled className="h-12">
              <MessageCircle /> WhatsApp
            </Button>
          )}
          <WhatsAppCrm
            clienteId={cliente.id}
            conversaId={conversa?.id ?? null}
            temCelular={!!numeroWhatsApp(cliente.telefone)}
            modelos={(modelosZap ?? []).map((m) => ({
              id: m.id,
              rotulo: m.rotulo,
              previa: preencherModelo(
                m.corpo,
                parametrosModelo(m.variaveis, {
                  cliente_nome: cliente.nome,
                  cultura: cliente.cultura,
                  vendedor_nome: usuario.nome,
                  empresa_nome: empresa?.nome,
                }),
              ),
            }))}
          />
          <RegistroContato
            cliente={{ id: cliente.id, nome: cliente.nome }}
            autor={usuario.nome}
            temTarefa={!!tarefa}
            icone={<Plus />}
            size="lg"
            className="col-span-2 h-12 text-base lg:col-span-1"
          />
        </div>

        <div className="bg-card flex gap-3 rounded-xl border p-4">
          <Package className="text-muted-foreground mt-0.5 size-5 shrink-0" />
          <div>
            <div className="text-muted-foreground text-xs">Última compra</div>
            <div className="font-semibold">{formatarData(cliente.ultima_compra)}</div>
            <div className="text-muted-foreground text-sm">
              {ultima ? `${formatarMoeda(ultima.valor)} · há ${dias} dias` : "Nenhuma compra importada"}
            </div>
          </div>
        </div>

        {tarefa ? (
          <div className="bg-card flex gap-3 rounded-xl border p-4">
            <ListChecks className="text-muted-foreground mt-0.5 size-5 shrink-0" />
            <div className="min-w-0">
              <div className="text-muted-foreground text-xs">Próximo contato</div>
              <div className="font-semibold">{formatarData(tarefa.prazo)}</div>
              <div className="text-muted-foreground truncate text-sm">
                {tarefa.motivo ?? "Recontato"}
                {tarefa.responsavel_id !== usuario.id && ` · com ${nomePessoa.get(tarefa.responsavel_id) ?? "—"}`}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-card flex gap-3 rounded-xl border p-4">
            <CalendarClock className="text-muted-foreground mt-0.5 size-5 shrink-0" />
            <div>
              <div className="text-muted-foreground text-xs">Próxima compra esperada</div>
              <div className="font-semibold">{formatarData(proxima)}</div>
              <div className="text-muted-foreground text-sm">
                Ritmo de {cliente.ciclo_dias} dias
                {diasProxima !== null &&
                  (diasProxima >= 0 ? ` · em ${diasProxima} dias` : ` · atrasada ${-diasProxima} dias`)}
              </div>
            </div>
          </div>
        )}
      </div>

      <CreditoClienteSecao
        credito={credito ?? null}
        titulos={[...(titulosAbertos ?? []), ...(titulosPagos ?? [])]}
        tolerancia={regras?.credito_tolerancia_dias ?? 5}
      />

      <PerfilAgro
        clienteId={cliente.id}
        cultura={cliente.cultura}
        culturas={cliente.culturas}
        area={cliente.area_ha === null ? null : Number(cliente.area_ha)}
        cabecas={cliente.cabecas}
        comprado12m={comprado12m}
        tabela={(tabelaCulturas ?? []).map((t) => ({ ...t, ticket_medio: Number(t.ticket_medio) }))}
        janelas={janelas}
      />

      <VisitasCliente
        hoje={hoje}
        cliente={{
          id: cliente.id,
          nome: cliente.nome,
          cidade: [cliente.cidade, cliente.uf].filter(Boolean).join(" – "),
          vendedor_id: cliente.vendedor_id,
          lat: cliente.latitude === null ? null : Number(cliente.latitude),
          lng: cliente.longitude === null ? null : Number(cliente.longitude),
        }}
        vendedores={
          usuario.perfil === "vendedor"
            ? undefined
            : (pessoas ?? [])
                .filter((p) => p.perfil === "vendedor" && p.ativo && p.regiao_id === cliente.regiao_id)
                .map((p) => ({ id: p.id, nome: p.nome }))
        }
        visitas={(visitas ?? []).map(
          (v): VisitaFicha => ({
            ...v,
            pessoa: nomePessoa.get(v.usuario_id) ?? "—",
            fotos: (fotos ?? []).filter((f) => f.visita_id === v.id).map((f) => f.imagem),
          }),
        )}
      />

      <section className="bg-card rounded-xl border">
        <div className="flex items-center gap-3 border-b px-4 py-3 md:px-5">
          <Handshake className="text-muted-foreground size-5" />
          <h2 className="flex-1 font-semibold">Oportunidades</h2>
          <Button asChild size="sm">
            <Link href={`/oportunidades/nova?cliente=${cliente.id}`}>
              <Plus /> Nova
            </Link>
          </Button>
        </div>
        {(oportunidades ?? []).length === 0 ? (
          <p className="text-muted-foreground px-5 py-4 text-sm">Nenhuma venda em andamento com este cliente.</p>
        ) : (
          <ul className="divide-y">
            {(oportunidades ?? []).map((o) => {
              const e = etapa.get(o.etapa_id);
              return (
                <li key={o.id}>
                  <Link
                    href={`/oportunidades/${o.id}`}
                    className="hover:bg-muted/50 flex items-center gap-3 px-4 py-2.5 md:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{o.titulo || numeroProposta(o.numero)}</div>
                      <div className="text-muted-foreground text-xs">
                        Safra {o.safra}
                        {o.data_prevista && ` · fecha ${formatarData(o.data_prevista)}`}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        e?.tipo === "ganho"
                          ? "bg-sucesso-suave text-sucesso"
                          : e?.tipo === "perdido"
                            ? "bg-perigo-suave text-perigo"
                            : "bg-accent text-accent-foreground",
                      )}
                    >
                      {e?.nome ?? "—"}
                    </span>
                    <span className="w-24 text-right text-sm font-semibold tabular-nums">
                      {formatarMoeda(o.valor_previsto)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <AbasCliente
        eventos={eventos}
        compras={(compras ?? []).map((c) => ({
          id: c.id,
          data: c.data,
          valor: Number(c.valor),
        }))}
        detalhes={{
          codigo: cliente.codigo_erp,
          telefone: cliente.telefone,
          cidade: [cliente.cidade, cliente.uf].filter(Boolean).join(" – "),
          cultura: cliente.cultura,
          regiao: regiao?.nome ?? "—",
          vendedor: vendedor ?? null,
        }}
        reatribuir={
          usuario.perfil === "chefe" || usuario.perfil === "gerencia"
            ? {
                clienteId: cliente.id,
                vendedorAtual: cliente.vendedor_id,
                vendedores: (pessoas ?? [])
                  .filter((p) => p.perfil === "vendedor" && p.ativo && p.regiao_id === cliente.regiao_id)
                  .map((p) => ({ id: p.id, nome: p.nome })),
              }
            : null
        }
      />
    </div>
  );
}
