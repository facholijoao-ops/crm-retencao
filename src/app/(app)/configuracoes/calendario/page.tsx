import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { capitalizar, formatarMoeda } from "@/lib/formato";
import { exigirPerfil } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { CabecalhoMeses, FormCultura, FormJanela, LinhaDoTempo } from "./formularios";
import { faixaMeses, ROTULO_ETAPA_SAFRA } from "@/lib/safra";

export const metadata: Metadata = { title: "Calendário da safra" };

export default async function PaginaCalendario() {
  await exigirPerfil("gerencia");
  const supabase = await criarClienteServidor();
  const [{ data: culturas }, { data: janelas }, { data: regioes }, { data: regras }, { data: clientes }] =
    await Promise.all([
      supabase.from("culturas").select("*").order("nome"),
      supabase.from("calendario_safra").select("*").order("mes_inicio"),
      supabase.from("regioes").select("id, nome").order("nome"),
      supabase.from("regras_regua").select("inicio_safra_mes, antecedencia_janela_dias").eq("id", 1).maybeSingle(),
      supabase.from("clientes").select("culturas").limit(20000),
    ]);
  const inicioSafra = regras?.inicio_safra_mes ?? 7;
  const nomeRegiao = new Map((regioes ?? []).map((r) => [r.id, r.nome]));
  const porCultura = new Map<string, number>();
  for (const c of clientes ?? []) for (const x of c.culturas) porCultura.set(x, (porCultura.get(x) ?? 0) + 1);
  const semCadastro = [...porCultura.entries()]
    .filter(([n]) => !(culturas ?? []).some((c) => c.nome === n))
    .sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Calendário da safra"
        voltar="/configuracoes"
        subtitulo={`Janelas de compra de cada cultura. A régua cria o recontato ${regras?.antecedencia_janela_dias ?? 30} dias antes do início de cada janela de compra (ajuste em Configurações → Régua).`}
      />

      <Card>
        <CardHeader>
          <CardTitle>Visão do ano</CardTitle>
          <CardDescription>
            Janelas de compra (verde) de cada cultura no calendário padrão. Ajustes por região aparecem no cartão de
            cada cultura, mais abaixo.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <div className="grid grid-cols-[7rem_1fr] items-center gap-3 sm:grid-cols-[10rem_1fr]">
            <span />
            <CabecalhoMeses inicioSafra={inicioSafra} />
          </div>
          {(culturas ?? []).map((c) => {
            const compras = (janelas ?? []).filter((j) => j.cultura === c.nome && !j.regiao_id && j.compra);
            return (
              <div key={c.nome} className="grid grid-cols-[7rem_1fr] items-center gap-3 sm:grid-cols-[10rem_1fr]">
                <span className="truncate text-sm font-medium" title={c.nome}>
                  {capitalizar(c.nome)}
                </span>
                {compras.length ? (
                  <div
                    className="relative"
                    title={compras
                      .map((j) => `${ROTULO_ETAPA_SAFRA[j.etapa]}: ${faixaMeses(j.mes_inicio, j.mes_fim)}`)
                      .join(" · ")}
                  >
                    {compras.map((j, i) => (
                      <div key={j.id} className={i ? "absolute inset-0 [&_.bg-muted]:bg-transparent" : ""}>
                        <LinhaDoTempo inicio={j.mes_inicio} fim={j.mes_fim} compra inicioSafra={inicioSafra} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="text-muted-foreground text-xs">sem janela de compra cadastrada</span>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ticket médio por cultura</CardTitle>
          <CardDescription>
            Quanto um cliente compra por ano, em média, por hectare (ou por cabeça, na pecuária). Potencial do cliente =
            área × ticket. Os valores iniciais são exemplos: ajuste com os números da empresa.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(culturas ?? []).map((c) => (
            <FormCultura key={c.nome} cultura={c} />
          ))}
          <div className="border-t pt-3">
            <FormCultura cultura={null} />
          </div>
          {semCadastro.length > 0 && (
            <p className="text-muted-foreground text-sm">
              Culturas da carteira ainda sem ticket (não entram no potencial):{" "}
              {semCadastro.map(([n, q]) => `${capitalizar(n)} (${q})`).join(", ")}.
            </p>
          )}
        </CardContent>
      </Card>

      {(culturas ?? []).map((c) => {
        const linhas = (janelas ?? [])
          .filter((j) => j.cultura === c.nome)
          .sort((a, b) =>
            (a.regiao_id ?? "") === (b.regiao_id ?? "")
              ? ((a.mes_inicio - inicioSafra + 12) % 12) - ((b.mes_inicio - inicioSafra + 12) % 12)
              : (a.regiao_id ? (nomeRegiao.get(a.regiao_id) ?? "") : "") <
                  (b.regiao_id ? (nomeRegiao.get(b.regiao_id) ?? "") : "")
                ? -1
                : 1,
          );
        return (
          <Card key={c.nome}>
            <CardHeader>
              <CardTitle>{capitalizar(c.nome)}</CardTitle>
              <CardDescription>
                {porCultura.get(c.nome) ?? 0} clientes · ticket {formatarMoeda(c.ticket_medio)} por{" "}
                {c.base === "ha" ? "hectare" : "cabeça"}/ano. Em verde, as janelas de compra; em cinza, etapas sem
                compra (só informativas).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="px-3">
                <CabecalhoMeses inicioSafra={inicioSafra} />
              </div>
              {linhas.map((j) => (
                <FormJanela key={j.id} janela={j} cultura={c.nome} regioes={regioes ?? []} inicioSafra={inicioSafra} />
              ))}
              <FormJanela janela={null} cultura={c.nome} regioes={regioes ?? []} inicioSafra={inicioSafra} />
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
