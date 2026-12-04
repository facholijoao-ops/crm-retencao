import type { Metadata } from "next";
import Link from "next/link";
import { CalendarRange, ChevronRight, MessagesSquare } from "lucide-react";

import { whatsappLigado } from "@/lib/whatsapp-api";

import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exigirPerfil } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { formatarDataHora } from "@/lib/formato";

import { FormNovoUsuario, FormRegiao, FormRegua, LinhaUsuario } from "./formularios";
import { FormEmpresa, FormEtapa } from "./formularios-funil";

export const metadata: Metadata = { title: "Configurações" };

export default async function PaginaConfiguracoes() {
  const eu = await exigirPerfil("gerencia");
  const supabase = await criarClienteServidor();
  const [
    { data: usuarios },
    { data: regioes },
    { data: regras },
    { data: execucoes },
    { data: etapas },
    { data: empresa },
    { count: produtos },
    { count: culturas },
    { count: janelas },
  ] = await Promise.all([
    supabase.from("usuarios").select("*").order("ativo", { ascending: false }).order("nome"),
    supabase.from("regioes").select("*").order("nome"),
    supabase.from("regras_regua").select("*").eq("id", 1).maybeSingle(),
    supabase.from("regua_execucoes").select("*").order("executada_em", { ascending: false }).limit(5),
    supabase.from("etapas_funil").select("*").order("ordem"),
    supabase.from("empresa").select("*").eq("id", 1).maybeSingle(),
    supabase.from("produtos").select("id", { count: "exact", head: true }).eq("ativo", true),
    supabase.from("culturas").select("nome", { count: "exact", head: true }),
    supabase.from("calendario_safra").select("id", { count: "exact", head: true }).eq("compra", true),
  ]);
  const listaRegioes = (regioes ?? []).map((r) => ({ id: r.id, nome: r.nome }));
  const pessoas = usuarios ?? [];
  const supervisores = pessoas
    .filter((p) => p.perfil === "supervisor" && p.ativo)
    .map((p) => ({ id: p.id, nome: p.nome, regiao_id: p.regiao_id }));

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Configurações"
        subtitulo="Régua de recontato, funil de vendas, regiões, gerentes regionais, supervisores e representantes."
      />

      {regras && (
        <Card>
          <CardHeader>
            <CardTitle>Régua de recontato</CardTitle>
            <CardDescription>
              Cliente que passa do ritmo normal de compra vira tarefa do representante. Sem contato no prazo, a tarefa sobe
              para o supervisor dele, depois para o gerente regional e por fim para o gerente responsável.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormRegua regras={regras} />
            {!!execucoes?.length && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Últimas rodadas</h3>
                <ul className="divide-y rounded-lg border text-sm">
                  {execucoes.map((e) => (
                    <li key={e.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-3 py-2">
                      <span className="font-medium">{formatarDataHora(e.executada_em)}</span>
                      <span className="text-muted-foreground">
                        {e.resumo.tarefas_novas} novas · {e.resumo.escaladas_para_supervisor ?? 0} p/ supervisor ·{" "}
                        {e.resumo.escaladas_para_chefe} p/ gerente regional ·{" "}
                        {e.resumo.escaladas_para_gerencia} p/ gerência · {e.resumo.novos_em_risco} em risco ·{" "}
                        {e.resumo.novos_inativos} inativos
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Link
        href="/configuracoes/calendario"
        className="bg-card hover:bg-muted/40 flex items-center gap-4 rounded-xl border p-4 shadow-xs md:p-5"
      >
        <span className="bg-accent text-accent-foreground flex size-11 shrink-0 items-center justify-center rounded-lg">
          <CalendarRange className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Calendário da safra e potencial</div>
          <p className="text-muted-foreground text-sm">
            {culturas ?? 0} culturas com ticket médio por hectare ou cabeça · {janelas ?? 0} janelas de compra. A régua
            avisa {regras?.antecedencia_janela_dias ?? 30} dias antes de cada uma.
          </p>
        </div>
        <ChevronRight className="text-muted-foreground size-5" />
      </Link>

      <Link
        href="/configuracoes/whatsapp"
        className="bg-card hover:bg-muted/40 flex items-center gap-4 rounded-xl border p-4 shadow-xs md:p-5"
      >
        <span className="bg-accent text-accent-foreground flex size-11 shrink-0 items-center justify-center rounded-lg">
          <MessagesSquare className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">WhatsApp</div>
          <p className="text-muted-foreground text-sm">
            {whatsappLigado()
              ? "Ligado à conta da Meta. Modelos de mensagem aprovados e sugestões da régua."
              : "Ainda não ligado à conta da Meta: veja o passo a passo e os modelos de mensagem."}
          </p>
        </div>
        <ChevronRight className="text-muted-foreground size-5" />
      </Link>

      <Card>
        <CardHeader>
          <CardTitle>Funil de vendas</CardTitle>
          <CardDescription>
            Etapas do kanban de oportunidades, na ordem. Desligar uma etapa a esconde do funil quando não tiver
            oportunidades. Ganho e Perdido são fixos: o ganho vira pedido e a perda pede o motivo.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(etapas ?? []).map((e) => (
            <FormEtapa key={e.id} etapa={e} proximaOrdem={0} />
          ))}
          <FormEtapa
            etapa={null}
            proximaOrdem={Math.max(0, ...(etapas ?? []).filter((e) => e.tipo === "aberta").map((e) => e.ordem)) + 10}
          />
          <p className="text-muted-foreground pt-1 text-sm">
            Catálogo: {produtos ?? 0} produtos ativos. Atualize pela aba <b>produtos</b> da planilha em Importar ERP.
          </p>
        </CardContent>
      </Card>

      {empresa && (
        <Card>
          <CardHeader>
            <CardTitle>Proposta em PDF</CardTitle>
            <CardDescription>Logo e dados da empresa que saem no cabeçalho de toda proposta.</CardDescription>
          </CardHeader>
          <CardContent>
            <FormEmpresa empresa={empresa} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Regiões</CardTitle>
          <CardDescription>
            O gerente regional recebe as tarefas escaladas da região (depois do supervisor, quando há). O gerente responsável recebe as que escalam para a gerência.
            Marque as regiões do piloto: enquanto houver alguma marcada, a régua só cria tarefas nelas, e as outras
            servem de comparação no painel.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(regioes ?? []).map((r) => (
            <FormRegiao
              key={r.id}
              regiao={r}
              chefes={pessoas.filter((p) => p.perfil === "chefe" && p.regiao_id === r.id && p.ativo)}
              gerentes={pessoas.filter((p) => p.perfil === "gerencia" && p.ativo)}
            />
          ))}
          <FormRegiao regiao={null} chefes={[]} gerentes={pessoas.filter((p) => p.perfil === "gerencia" && p.ativo)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Usuários</CardTitle>
          <CardDescription>
            O usuário entra com o e-mail e um código de 6 dígitos. Desativar tira o acesso sem apagar o histórico.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!process.env.SUPABASE_SERVICE_ROLE_KEY && (
            <p className="bg-alerta-suave text-foreground rounded-lg border border-alerta/30 px-3 py-2 text-sm">
              <b>Cadastro por esta tela ainda desligado:</b> falta a variável SUPABASE_SERVICE_ROLE_KEY na Vercel
              (Settings → Environment Variables). Os usuários já cadastrados podem ser editados normalmente.
            </p>
          )}
          <FormNovoUsuario regioes={listaRegioes} supervisores={supervisores} />
          <div className="divide-y rounded-lg border">
            {pessoas.map((u) => (
              <LinhaUsuario
                key={u.id}
                usuario={u}
                regioes={listaRegioes}
                supervisores={supervisores}
                souEu={u.id === eu.id}
              />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
