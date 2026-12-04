import type { Metadata } from "next";
import { Calendar, CalendarCheck, Clock } from "lucide-react";

import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import type { StatusCliente, Tarefa } from "@/lib/database.types";
import { diasDesde, formatarDataExtenso, hojeBr, linkLigar, linkWhatsApp } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { FiltroResponsavel } from "./filtro-responsavel";
import { ListaTarefas, type GrupoTarefas, type LinhaTarefa } from "./lista-tarefas";

export const metadata: Metadata = { title: "Tarefas do dia" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function titulo(t: Tarefa, status: StatusCliente | undefined) {
  if (t.origem === "manual") return t.motivo || "Lembrete de contato";
  if (t.origem === "janela")
    return t.escalada_de ? "Janela de compra: escalada para você" : "Janela de compra chegando";
  if (t.escalada_de) return t.nivel === "gerencia" ? "Receita em risco" : "Escalada para você";
  if (t.prioridade === 1) return "Bom pagador sumido";
  if (status === "inativo") return "Recuperar cliente inativo";
  return "Recontato de cliente em risco";
}

function subtitulo(t: Tarefa) {
  if (t.origem === "manual") return "Próximo contato marcado";
  // o título já diz que é bom pagador
  return (t.motivo ?? "").replace(/^Bom pagador sumido · /, "");
}

export default async function PaginaTarefas({ searchParams }: PageProps<"/tarefas">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const deParam = typeof sp.de === "string" ? sp.de : "eu";
  const de = usuario.perfil === "vendedor" ? "eu" : deParam === "equipe" || UUID.test(deParam) ? deParam : "eu";

  const hoje = hojeBr();
  const inicioHoje = `${hoje}T00:00:00-03:00`;
  const supabase = await criarClienteServidor();

  let consulta = supabase
    .from("tarefas")
    .select("*")
    .or(`status.eq.aberta,and(status.eq.concluida,concluida_em.gte.${inicioHoje})`)
    .order("prioridade")
    .order("prazo")
    .limit(600);
  if (de === "eu") consulta = consulta.eq("responsavel_id", usuario.id);
  else if (de !== "equipe") consulta = consulta.eq("responsavel_id", de);

  const [{ data: tarefas }, { data: pessoas }] = await Promise.all([
    consulta,
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
  ]);

  const lista = tarefas ?? [];
  const ids = [...new Set(lista.map((t) => t.cliente_id))];
  const { data: clientes } = ids.length
    ? await supabase.from("clientes").select("id, nome, cidade, uf, telefone, status").in("id", ids)
    : { data: [] };

  const cli = new Map((clientes ?? []).map((c) => [c.id, c]));
  const nome = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));

  const linha = (t: Tarefa): LinhaTarefa => {
    const c = cli.get(t.cliente_id);
    return {
      id: t.id,
      clienteId: t.cliente_id,
      cliente: c?.nome ?? "Cliente",
      local: [c?.cidade, c?.uf].filter(Boolean).join(" – "),
      titulo: titulo(t, c?.status),
      subtitulo: subtitulo(t),
      prazo: t.prazo,
      dias: diasDesde(t.prazo) ?? 0,
      concluida: t.status === "concluida",
      ligar: linkLigar(c?.telefone),
      whats: linkWhatsApp(c?.telefone),
      responsavel: t.responsavel_id === usuario.id ? null : (nome.get(t.responsavel_id) ?? "—"),
      prioritaria: t.prioridade === 1 && t.status === "aberta",
    };
  };

  const abertas = lista.filter((t) => t.status === "aberta");
  const grupos: GrupoTarefas[] = [
    { chave: "atrasadas", titulo: "Atrasadas", linhas: abertas.filter((t) => t.prazo < hoje).map(linha) },
    { chave: "hoje", titulo: "Hoje", linhas: abertas.filter((t) => t.prazo === hoje).map(linha) },
    { chave: "proximas", titulo: "Próximas", linhas: abertas.filter((t) => t.prazo > hoje).map(linha) },
    {
      chave: "concluidas",
      titulo: "Concluídas hoje",
      linhas: lista
        .filter((t) => t.status === "concluida")
        .sort((a, b) => ((a.concluida_em ?? "") < (b.concluida_em ?? "") ? 1 : -1))
        .map(linha),
    },
  ];

  const equipe = (pessoas ?? []).filter(
    (p) =>
      p.ativo &&
      p.id !== usuario.id &&
      (usuario.perfil === "gerencia" ||
        ((p.perfil === "vendedor" || p.perfil === "supervisor") && p.regiao_id === usuario.regiao_id)),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        titulo={de === "eu" ? "Tarefas do dia" : "Tarefas da equipe"}
        subtitulo="Clientes para recontatar antes que deixem de comprar."
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
        <div className="bg-card flex items-center gap-2 self-start rounded-lg border px-3 py-2 text-sm font-medium shadow-xs lg:self-center">
          <Calendar className="text-muted-foreground size-4" />
          Hoje, {formatarDataExtenso(hoje)}
        </div>
        <div className="grid flex-1 grid-cols-2 gap-3 lg:max-w-xl lg:grid-cols-[1fr_1fr_auto] lg:ml-auto">
          <KpiCard rotulo="Atrasadas" valor={grupos[0].linhas.length} tom="perigo" icone={<Clock />} />
          <KpiCard rotulo="Vencem hoje" valor={grupos[1].linhas.length} tom="sucesso" icone={<CalendarCheck />} />
          <div className="hidden flex-col justify-center border-l pl-4 lg:flex">
            <span className="text-muted-foreground text-sm">Total abertas</span>
            <span className="text-2xl font-bold tabular-nums">{abertas.length}</span>
          </div>
        </div>
      </div>

      <ListaTarefas
        grupos={grupos}
        autor={usuario.nome}
        filtro={
          usuario.perfil === "vendedor" ? null : (
            <FiltroResponsavel
              valor={de}
              opcoes={equipe.map((p) => ({ id: p.id, nome: p.nome }))}
              rotuloEquipe={
                usuario.perfil === "gerencia"
                  ? "Todas as regiões"
                  : usuario.perfil === "supervisor"
                    ? "Toda a minha equipe"
                    : "Toda a minha região"
              }
            />
          )
        }
      />
    </div>
  );
}
