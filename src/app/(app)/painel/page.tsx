import type { Metadata } from "next";
import { redirect } from "next/navigation";

import type { ResumoCarteira } from "@/lib/database.types";
import { hojeBr } from "@/lib/formato";
import { rotuloMes, rotuloPeriodo } from "@/lib/paineis";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { JanelasChegando } from "./janelas-chegando";
import { PainelGeral } from "./painel-geral";
import { PainelRegiao, type Pendencia } from "./painel-regiao";

export const metadata: Metadata = { title: "Painel" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILAS = ["todas", "atrasadas", "escaladas"] as const;
export type Fila = (typeof FILAS)[number];

export type DadosComuns = {
  hoje: string;
  periodoAtual: string;
  periodoAnterior: string;
  evolucao: { rotulo: string; em_risco: number | null; inativos: number | null }[];
  regioes: { id: string; nome: string; piloto: boolean }[];
};

const DIAS_JANELA = 60;

export default async function PaginaPainel({ searchParams }: PageProps<"/painel">) {
  const usuario = await usuarioAtual();
  if (usuario.perfil === "vendedor") redirect("/tarefas");
  const sp = await searchParams;
  const pedida = typeof sp.regiao === "string" && UUID.test(sp.regiao) ? sp.regiao : null;
  const regiaoId = usuario.perfil === "chefe" || usuario.perfil === "supervisor" ? usuario.regiao_id : pedida;
  const fila: Fila = FILAS.includes(sp.fila as Fila) ? (sp.fila as Fila) : "todas";

  const hoje = hojeBr();
  const supabase = await criarClienteServidor();
  const [
    { data: resumo },
    { data: regras },
    { data: periodos },
    { data: regioes },
    { data: evolucao },
    { data: janelas },
    { data: pessoas },
  ] = await Promise.all([
    supabase.rpc("resumo_carteira", {}),
    supabase.from("regras_regua").select("*").maybeSingle(),
    supabase.rpc("periodos_retencao", {}),
    supabase.from("regioes").select("id, nome, piloto").order("nome"),
    supabase.rpc("evolucao_carteira", regiaoId ? { p_meses: 6, p_regiao: regiaoId } : { p_meses: 6 }),
    supabase.rpc("janelas_chegando", regiaoId ? { p_dias: DIAS_JANELA, p_regiao: regiaoId } : { p_dias: DIAS_JANELA }),
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
  ]);

  const p = periodos?.[0];
  const meses = regras?.periodo_meses ?? 12;
  const inicioSafra = regras?.inicio_safra_mes ?? 7;
  const comuns: DadosComuns = {
    hoje,
    periodoAtual: p ? rotuloPeriodo(p.atual_inicio, meses, inicioSafra) : "período atual",
    periodoAnterior: p ? rotuloPeriodo(p.anterior_inicio, meses, inicioSafra) : "período anterior",
    evolucao: (evolucao ?? []).map((e) => ({
      rotulo: rotuloMes(e.mes),
      em_risco: e.clientes ? e.em_risco / e.clientes : null,
      inativos: e.clientes ? e.inativos / e.clientes : null,
    })),
    regioes: regioes ?? [],
  };
  const linhas: ResumoCarteira[] = resumo ?? [];

  const blocoJanelas = (
    <JanelasChegando
      janelas={janelas ?? []}
      dias={DIAS_JANELA}
      vendedores={new Map((pessoas ?? []).map((u) => [u.id, u.nome]))}
    />
  );

  if (!regiaoId)
    return (
      <div className="space-y-5">
        <PainelGeral linhas={linhas} comuns={comuns} />
        {blocoJanelas}
      </div>
    );

  // ---- painel de uma região ----
  const regiao = comuns.regioes.find((r) => r.id === regiaoId);
  if (!regiao) redirect("/painel");

  const [{ data: clientes }, { data: tarefas }] = await Promise.all([
    supabase.from("clientes").select("id, nome, cidade, uf").eq("regiao_id", regiaoId),
    supabase.from("tarefas").select("*").eq("status", "aberta").order("prazo").order("criada_em").limit(3000),
  ]);
  const cli = new Map((clientes ?? []).map((c) => [c.id, c]));
  const nome = new Map((pessoas ?? []).map((u) => [u.id, u.nome]));

  const pendencias: Pendencia[] = (tarefas ?? [])
    .filter((t) => cli.has(t.cliente_id))
    .map((t) => {
      const c = cli.get(t.cliente_id)!;
      return {
        id: t.id,
        clienteId: t.cliente_id,
        cliente: c.nome,
        local: [c.cidade, c.uf].filter(Boolean).join(" – "),
        motivo: t.origem === "manual" ? t.motivo || "Próximo contato marcado" : (t.motivo ?? "Recontato"),
        prazo: t.prazo,
        nivel: t.nivel,
        responsavel: nome.get(t.responsavel_id) ?? "—",
        responsavelId: t.responsavel_id,
      };
    });

  const vendedores = (pessoas ?? []).filter((u) => u.perfil === "vendedor" && u.regiao_id === regiaoId);

  return (
    <div className="space-y-5">
      <PainelRegiao
        regiao={regiao}
        linhas={linhas.filter((l) => l.regiao_id === regiaoId)}
        comuns={comuns}
        vendedores={vendedores.map((v) => ({ id: v.id, nome: v.nome, ativo: v.ativo }))}
        pendencias={pendencias}
        fila={fila}
        podeTrocarRegiao={usuario.perfil === "gerencia"}
        soEquipe={usuario.perfil === "supervisor"}
      />
      {blocoJanelas}
    </div>
  );
}
