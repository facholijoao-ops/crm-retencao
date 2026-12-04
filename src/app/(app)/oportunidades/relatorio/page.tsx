import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { formatarMoeda, formatarMoedaCurta, formatarNumero } from "@/lib/formato";
import { MOTIVOS, resumirFunil, ROTULO_MOTIVO } from "@/lib/funil";
import { formatarPct } from "@/lib/paineis";
import { usuarioAtual } from "@/lib/sessao";
import { cn } from "@/lib/utils";

import { Bloco } from "../../painel/painel-geral";
import { carregarFunil, type CartaoOportunidade } from "../dados";
import { FiltrosFunil } from "../filtros";

export const metadata: Metadata = { title: "Relatório de oportunidades" };

function Barra({ fracao, cor }: { fracao: number; cor: string }) {
  return (
    <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
      <div
        className={cn("h-full rounded-full", cor)}
        style={{ width: `${Math.max(fracao * 100, fracao > 0 ? 2 : 0)}%` }}
      />
    </div>
  );
}

export default async function RelatorioOportunidades({ searchParams }: PageProps<"/oportunidades/relatorio">) {
  const usuario = await usuarioAtual();
  if (usuario.perfil === "vendedor") redirect("/oportunidades");
  const f = await carregarFunil(usuario, await searchParams);
  const r = resumirFunil(f.cartoes, f.etapas);

  // linhas da tabela: regiões (gerência sem filtro de região) ou vendedores
  const porRegiao = usuario.perfil === "gerencia" && !f.regiao;
  const grupos = new Map<string, { nome: string; cartoes: CartaoOportunidade[] }>();
  if (porRegiao)
    for (const g of f.regioes) grupos.set(g.id, { nome: g.nome + (g.piloto ? " · piloto" : ""), cartoes: [] });
  for (const c of f.cartoes) {
    const chave = porRegiao ? c.regiao_id : c.vendedor_id;
    if (!grupos.has(chave)) grupos.set(chave, { nome: porRegiao ? "—" : c.vendedor, cartoes: [] });
    grupos.get(chave)!.cartoes.push(c);
  }
  const linhas = [...grupos.entries()]
    .map(([id, g]) => ({ id, nome: g.nome, r: resumirFunil(g.cartoes, f.etapas) }))
    .sort((a, b) => b.r.ganhas.valor - a.r.ganhas.valor || a.nome.localeCompare(b.nome));

  const abertas = f.etapas.filter((e) => e.tipo === "aberta");
  const maiorEtapa = Math.max(1, ...abertas.map((e) => r.porEtapa.get(e.id)?.valor ?? 0));
  const maiorMotivo = Math.max(1, ...MOTIVOS.map((m) => r.perdasPorMotivo.get(m)?.valor ?? 0));
  const qs = (extra: Record<string, string>) =>
    new URLSearchParams({ safra: f.safra, ...(f.regiao ? { regiao: f.regiao } : {}), ...extra }).toString();

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Relatório de oportunidades"
        subtitulo={`Funil, conversão e perdas da safra ${f.safra}.`}
        voltar={`/oportunidades?${qs({})}`}
      />
      <FiltrosFunil
        safra={f.safra}
        safras={f.safras}
        regiao={f.regiao ?? undefined}
        regioes={usuario.perfil === "gerencia" ? f.regioes : undefined}
        vendedor={f.vendedor ?? undefined}
        vendedores={f.vendedores}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          rotulo="Taxa de conversão"
          valor={formatarPct(r.conversao, 0)}
          rodape={`em valor: ${formatarPct(r.conversaoValor, 0)}`}
          tom="sucesso"
        />
        <KpiCard
          rotulo="Ganhas (pedidos)"
          valor={formatarMoedaCurta(r.ganhas.valor)}
          rodape={`${formatarNumero(r.ganhas.qtd)} ${r.ganhas.qtd === 1 ? "pedido" : "pedidos"}`}
        />
        <KpiCard
          rotulo="Perdidas"
          valor={formatarMoedaCurta(r.perdidas.valor)}
          rodape={`${formatarNumero(r.perdidas.qtd)} ${r.perdidas.qtd === 1 ? "oportunidade" : "oportunidades"}`}
          tom="perigo"
        />
        <KpiCard
          rotulo="Em andamento"
          valor={formatarMoedaCurta(r.abertas.valor)}
          rodape={`${formatarNumero(r.abertas.qtd)} ${r.abertas.qtd === 1 ? "oportunidade" : "oportunidades"}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloco titulo="Funil em andamento" descricao="Valor previsto em cada etapa.">
          <ul className="space-y-3">
            {abertas.map((e) => {
              const c = r.porEtapa.get(e.id) ?? { qtd: 0, valor: 0 };
              return (
                <li key={e.id}>
                  <div className="mb-1 flex justify-between gap-2 text-sm">
                    <span className="font-medium">
                      {e.nome} <span className="text-muted-foreground font-normal">({c.qtd})</span>
                    </span>
                    <span className="tabular-nums">{formatarMoeda(c.valor)}</span>
                  </div>
                  <Barra fracao={c.valor / maiorEtapa} cor="bg-primary" />
                </li>
              );
            })}
          </ul>
        </Bloco>
        <Bloco titulo="Perdas por motivo" descricao="Onde estamos perdendo venda.">
          {r.perdidas.qtd === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">Nenhuma perda nesta safra.</p>
          ) : (
            <ul className="space-y-3">
              {MOTIVOS.map((m) => {
                const c = r.perdasPorMotivo.get(m) ?? { qtd: 0, valor: 0 };
                return (
                  <li key={m}>
                    <div className="mb-1 flex justify-between gap-2 text-sm">
                      <span className="font-medium">
                        {ROTULO_MOTIVO[m]} <span className="text-muted-foreground font-normal">({c.qtd})</span>
                      </span>
                      <span className="tabular-nums">
                        {formatarMoeda(c.valor)}{" "}
                        <span className="text-muted-foreground text-xs">{formatarPct(c.qtd / r.perdidas.qtd, 0)}</span>
                      </span>
                    </div>
                    <Barra fracao={c.valor / maiorMotivo} cor="bg-perigo" />
                  </li>
                );
              })}
            </ul>
          )}
        </Bloco>
      </div>

      <Bloco
        titulo={porRegiao ? "Por região" : "Por representante"}
        descricao="Conversão = ganhas ÷ (ganhas + perdidas), em número de oportunidades."
      >
        <div className="-mx-4 overflow-x-auto md:-mx-5">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr className="border-b">
                <th className="px-4 pb-2 font-medium md:px-5">{porRegiao ? "Região" : "Representante"}</th>
                <th className="px-2 pb-2 text-right font-medium">Em andamento</th>
                <th className="px-2 pb-2 text-right font-medium">Ganhas</th>
                <th className="px-2 pb-2 text-right font-medium">Perdidas</th>
                <th className="px-4 pb-2 text-right font-medium md:px-5">Conversão</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {linhas.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-medium md:px-5">
                    {porRegiao ? (
                      <Link href={`/oportunidades/relatorio?${qs({ regiao: l.id })}`} className="hover:underline">
                        {l.nome}
                      </Link>
                    ) : (
                      l.nome
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">
                    {formatarMoedaCurta(l.r.abertas.valor)}{" "}
                    <span className="text-muted-foreground text-xs">({l.r.abertas.qtd})</span>
                  </td>
                  <td className="text-sucesso px-2 py-2.5 text-right tabular-nums">
                    {formatarMoedaCurta(l.r.ganhas.valor)}{" "}
                    <span className="text-muted-foreground text-xs">({l.r.ganhas.qtd})</span>
                  </td>
                  <td className="text-perigo px-2 py-2.5 text-right tabular-nums">
                    {formatarMoedaCurta(l.r.perdidas.valor)}{" "}
                    <span className="text-muted-foreground text-xs">({l.r.perdidas.qtd})</span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums md:px-5">
                    {formatarPct(l.r.conversao, 0)}
                  </td>
                </tr>
              ))}
              {linhas.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-muted-foreground px-5 py-6 text-center">
                    Nenhuma oportunidade nesta safra.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Bloco>
    </div>
  );
}
