import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  ChevronRight,
  CircleDollarSign,
  Info,
  PauseCircle,
  Target,
  Users,
} from "lucide-react";

import { LinhasPercentual, RoscaCarteira } from "@/components/graficos";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import type { ResumoCarteira } from "@/lib/database.types";
import { formatarDataExtenso, formatarMoeda, formatarMoedaCurta, formatarNumero } from "@/lib/formato";
import {
  agrupar,
  formatarPct,
  formatarPp,
  META_RETENCAO,
  pctEmRisco,
  pctInativos,
  retencaoAtual,
  retencaoFechada,
  somar,
  vazio,
  type Totais,
} from "@/lib/paineis";
import { cn } from "@/lib/utils";

import { ComparativoPiloto } from "./comparativo-piloto";
import { ExportarCsv, SeletorRegiao } from "./controles";
import type { DadosComuns } from "./page";

export const CORES = {
  ativo: "var(--sucesso)",
  em_risco: "var(--alerta)",
  inativo: "var(--perigo)",
  sem_compra: "var(--muted-foreground)",
};

export function Bloco({
  titulo,
  descricao,
  acoes,
  className,
  children,
}: {
  titulo: string;
  descricao?: React.ReactNode;
  acoes?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("bg-card min-w-0 rounded-xl border p-4 shadow-xs md:p-5", className)}>
      <div className="mb-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold md:text-lg">{titulo}</h2>
          {descricao && <p className="text-muted-foreground text-sm">{descricao}</p>}
        </div>
        {acoes}
      </div>
      {children}
    </section>
  );
}

/** Selo de percentual com o tom da situação (usado nas tabelas). */
export function SeloPct({ valor, tom }: { valor: number | null; tom: "alerta" | "perigo" | "sucesso" | "neutro" }) {
  const classe = {
    alerta: "bg-alerta-suave text-alerta",
    perigo: "bg-perigo-suave text-perigo",
    sucesso: "bg-sucesso-suave text-sucesso",
    neutro: "bg-muted text-foreground",
  }[tom];
  return (
    <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums", classe)}>
      {formatarPct(valor)}
    </span>
  );
}

export function tomRetencao(f: number | null) {
  if (f === null) return "neutro" as const;
  return f >= META_RETENCAO ? ("sucesso" as const) : f >= 0.61 ? ("alerta" as const) : ("perigo" as const);
}

/** KPIs que se repetem no painel geral e no da região. */
export function KpisCarteira({ t, comuns }: { t: Totais; comuns: DadosComuns }) {
  const ret = retencaoAtual(t);
  const fechada = retencaoFechada(t);
  const ev = comuns.evolucao;
  const deltaRisco =
    ev.length >= 2 && ev.at(-1)!.em_risco !== null && ev.at(-2)!.em_risco !== null
      ? ev.at(-1)!.em_risco! - ev.at(-2)!.em_risco!
      : null;
  return (
    <>
      <KpiCard
        rotulo="Clientes na carteira"
        valor={formatarNumero(t.carteira)}
        icone={<Users />}
        rodape={t.sem_compra ? `${formatarNumero(t.sem_compra)} ainda sem compra` : "todos com compra"}
      />
      <KpiCard
        rotulo="Em risco"
        valor={formatarNumero(t.em_risco)}
        tom="alerta"
        icone={<AlertTriangle />}
        extra={formatarPct(pctEmRisco(t))}
        rodape={
          deltaRisco !== null && (
            <span
              className={cn(deltaRisco > 0 ? "text-perigo" : deltaRisco < 0 ? "text-sucesso" : "text-muted-foreground")}
            >
              {formatarPp(deltaRisco)} vs. mês anterior
            </span>
          )
        }
      />
      <KpiCard
        rotulo="Inativos"
        valor={formatarNumero(t.inativos)}
        tom="perigo"
        icone={<PauseCircle />}
        extra={formatarPct(pctInativos(t))}
        rodape="da carteira"
      />
      <KpiCard
        rotulo="Retenção"
        valor={formatarPct(ret)}
        tom={ret === null ? "neutro" : ret >= META_RETENCAO ? "sucesso" : "neutro"}
        icone={<Target />}
        extra={<span className="text-xs">meta {formatarPct(META_RETENCAO, 0)}</span>}
        rodape={`${comuns.periodoAtual} (parcial) · ${comuns.periodoAnterior}: ${formatarPct(fechada)}`}
      />
      <KpiCard
        rotulo="Receita em risco"
        valor={
          <span className="whitespace-nowrap" title={formatarMoeda(t.receita_em_risco)}>
            {formatarMoedaCurta(t.receita_em_risco)}
          </span>
        }
        tom="perigo"
        icone={<CircleDollarSign />}
        rodape="por ano, em risco + inativos"
      />
    </>
  );
}

export function GraficosCarteira({ t, comuns }: { t: Totais; comuns: DadosComuns }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Bloco titulo="Distribuição da carteira">
        <RoscaCarteira
          total={t.carteira}
          fatias={[
            { nome: "Ativos", valor: t.ativos, cor: CORES.ativo },
            { nome: "Em risco", valor: t.em_risco, cor: CORES.em_risco },
            { nome: "Inativos", valor: t.inativos, cor: CORES.inativo },
            { nome: "Sem compra", valor: t.sem_compra, cor: CORES.sem_compra },
          ]}
        />
      </Bloco>
      <Bloco titulo="Evolução da carteira" descricao="% de clientes no fim de cada mês (o mês atual vai até hoje)">
        <LinhasPercentual
          dados={comuns.evolucao}
          series={[
            { chave: "em_risco", nome: "Em risco", cor: CORES.em_risco },
            { chave: "inativos", nome: "Inativos", cor: CORES.inativo },
          ]}
        />
      </Bloco>
    </div>
  );
}

export function NotaRetencao({ comuns }: { comuns: DadosComuns }) {
  return (
    <div className="bg-sucesso-suave border-sucesso/20 flex gap-3 rounded-xl border px-4 py-3 text-sm">
      <Info className="text-sucesso mt-0.5 size-4.5 shrink-0" />
      <p>
        <b>Como ler a retenção:</b> dos clientes que compraram na {comuns.periodoAnterior}, quantos já voltaram a
        comprar na {comuns.periodoAtual} (que ainda está em andamento). Os percentuais são sobre a carteira de cada
        região, então dá para comparar regiões de tamanhos diferentes.
      </p>
    </div>
  );
}

export function PainelGeral({ linhas, comuns }: { linhas: ResumoCarteira[]; comuns: DadosComuns }) {
  const t = somar(linhas);
  const porRegiao = agrupar(linhas, "regiao_id");
  const regioes = comuns.regioes
    .map((r) => ({ ...r, t: porRegiao.get(r.id) ?? vazio() }))
    .sort((a, b) => (pctEmRisco(b.t) ?? -1) - (pctEmRisco(a.t) ?? -1) || a.nome.localeCompare(b.nome));

  return (
    <div className="space-y-5">
      <PageHeader titulo="Painel geral" subtitulo="Retenção da carteira, risco de perda e execução da régua." />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="bg-card flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium shadow-xs">
          <Calendar className="text-muted-foreground size-4" />
          Referência: {formatarDataExtenso(comuns.hoje)}
        </div>
        <div className="sm:w-64">
          <SeletorRegiao valor="" regioes={comuns.regioes} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-1">
        <KpisCarteira t={t} comuns={comuns} />
      </div>

      <ComparativoPiloto linhas={linhas} comuns={comuns} />

      <GraficosCarteira t={t} comuns={comuns} />

      <NotaRetencao comuns={comuns} />

      <Bloco
        titulo="Comparativo por região"
        descricao="Ordenado pela maior % de clientes em risco. Toque numa região para abrir o painel dela."
        acoes={
          <ExportarCsv
            nome={`regioes-${comuns.hoje}.csv`}
            cabecalho={[
              "Região",
              "Piloto",
              "Carteira",
              "Ativos",
              "Em risco",
              "% em risco",
              "Inativos",
              "% inativos",
              `Retenção ${comuns.periodoAtual}`,
              `Retenção ${comuns.periodoAnterior}`,
              "Receita em risco (R$)",
              "Tarefas atrasadas",
            ]}
            linhas={regioes.map((r) => [
              r.nome,
              r.piloto ? "sim" : "não",
              String(r.t.carteira),
              String(r.t.ativos),
              String(r.t.em_risco),
              formatarPct(pctEmRisco(r.t)),
              String(r.t.inativos),
              formatarPct(pctInativos(r.t)),
              formatarPct(retencaoAtual(r.t)),
              formatarPct(retencaoFechada(r.t)),
              r.t.receita_em_risco.toFixed(2).replace(".", ","),
              String(r.t.tarefas_atrasadas),
            ])}
          />
        }
      >
        {/* computador */}
        <div className="-mx-4 hidden overflow-x-auto md:-mx-5 md:block">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr className="border-b">
                <th className="px-5 pb-2 font-medium">Região</th>
                <th className="px-3 pb-2 text-right font-medium">Carteira</th>
                <th className="px-3 pb-2 text-right font-medium">Em risco</th>
                <th className="px-3 pb-2 text-right font-medium">Inativos</th>
                <th className="px-3 pb-2 text-right font-medium">Retenção</th>
                <th className="px-3 pb-2 text-right font-medium">Receita em risco</th>
                <th className="px-3 pb-2 text-right font-medium">Tarefas atrasadas</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {regioes.map((r) => (
                <tr key={r.id} className="hover:bg-muted/50 group relative">
                  <td className="px-5 py-2.5 font-semibold">
                    <Link href={`/painel?regiao=${r.id}`} className="after:absolute after:inset-0">
                      {r.nome}
                    </Link>
                    {r.piloto && (
                      <span className="bg-accent text-accent-foreground ml-2 rounded px-1.5 py-0.5 text-[0.7rem] font-semibold">
                        Piloto
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatarNumero(r.t.carteira)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatarNumero(r.t.em_risco)} <SeloPct valor={pctEmRisco(r.t)} tom="alerta" />
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatarNumero(r.t.inativos)} <SeloPct valor={pctInativos(r.t)} tom="perigo" />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <SeloPct valor={retencaoAtual(r.t)} tom={tomRetencao(retencaoAtual(r.t))} />
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatarMoedaCurta(r.t.receita_em_risco)}</td>
                  <td
                    className={cn(
                      "px-3 py-2.5 text-right font-semibold tabular-nums",
                      r.t.tarefas_atrasadas > 0 && "text-perigo",
                    )}
                  >
                    {formatarNumero(r.t.tarefas_atrasadas)}
                  </td>
                  <td className="pr-4">
                    <ChevronRight className="text-muted-foreground size-4" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* celular: ranking */}
        <ol className="-mx-1 divide-y md:hidden">
          {regioes.map((r, i) => (
            <li key={r.id}>
              <Link href={`/painel?regiao=${r.id}`} className="flex items-center gap-3 px-1 py-2.5">
                <span className="bg-perigo-suave text-perigo flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {r.nome}
                    {r.piloto && (
                      <span className="bg-accent text-accent-foreground ml-2 rounded px-1.5 py-0.5 text-[0.7rem] font-semibold">
                        Piloto
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {formatarNumero(r.t.em_risco)} de {formatarNumero(r.t.carteira)} em risco · retenção{" "}
                    {formatarPct(retencaoAtual(r.t), 0)}
                  </span>
                </span>
                <SeloPct valor={pctEmRisco(r.t)} tom="alerta" />
                <ChevronRight className="text-muted-foreground size-4" />
              </Link>
            </li>
          ))}
        </ol>
      </Bloco>
    </div>
  );
}
