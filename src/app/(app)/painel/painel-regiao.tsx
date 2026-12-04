import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarCheck, Clock } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import type { NivelTarefa, ResumoCarteira } from "@/lib/database.types";
import { diasDesde, formatarData, formatarNumero } from "@/lib/formato";
import { agrupar, formatarPct, pctEmRisco, retencaoAtual, somar, taxaExecucao, vazio } from "@/lib/paineis";
import { cn } from "@/lib/utils";

import { SeletorRegiao } from "./controles";
import type { DadosComuns, Fila } from "./page";
import { Bloco, GraficosCarteira, KpisCarteira, NotaRetencao, SeloPct, tomRetencao } from "./painel-geral";

export type Pendencia = {
  id: string;
  clienteId: string;
  cliente: string;
  local: string;
  motivo: string;
  prazo: string;
  nivel: NivelTarefa;
  responsavel: string;
  responsavelId: string;
};

const MAX_FILA = 12;

function DiaPrazo({ prazo, hoje }: { prazo: string; hoje: string }) {
  const atrasada = prazo < hoje;
  return (
    <span
      className={cn(
        "inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums",
        atrasada ? "bg-perigo-suave text-perigo" : prazo === hoje ? "bg-sucesso-suave text-sucesso" : "bg-muted",
      )}
    >
      {formatarData(prazo).slice(0, 5)}
    </span>
  );
}

export function PainelRegiao({
  regiao,
  linhas,
  comuns,
  vendedores,
  pendencias,
  fila,
  podeTrocarRegiao,
  soEquipe = false,
}: {
  regiao: { id: string; nome: string; piloto: boolean };
  linhas: ResumoCarteira[];
  comuns: DadosComuns;
  vendedores: { id: string; nome: string; ativo: boolean }[];
  pendencias: Pendencia[];
  fila: Fila;
  podeTrocarRegiao: boolean;
  /** supervisor: os números são só da equipe dele (a RLS já filtra) */
  soEquipe?: boolean;
}) {
  const { hoje } = comuns;
  const t = somar(linhas);
  const porVendedor = agrupar(linhas, "vendedor_id");
  const equipe = [
    ...vendedores
      .filter((v) => v.ativo || porVendedor.has(v.id))
      .map((v) => ({ id: v.id, nome: v.nome, t: porVendedor.get(v.id) ?? vazio() })),
    ...(porVendedor.has("") ? [{ id: "", nome: "Sem representante", t: porVendedor.get("")! }] : []),
  ].sort((a, b) => b.t.tarefas_atrasadas - a.t.tarefas_atrasadas || a.nome.localeCompare(b.nome));

  const atrasadas = pendencias.filter((p) => p.prazo < hoje);
  const escaladas = pendencias.filter((p) => p.nivel !== "vendedor");
  const naFila = fila === "atrasadas" ? atrasadas : fila === "escaladas" ? escaladas : pendencias;
  const abas: { chave: Fila; rotulo: string; n: number }[] = [
    { chave: "todas", rotulo: "Todas", n: pendencias.length },
    { chave: "atrasadas", rotulo: "Atrasadas", n: atrasadas.length },
    { chave: "escaladas", rotulo: "Escaladas", n: escaladas.length },
  ];
  const base = `/painel${podeTrocarRegiao ? `?regiao=${regiao.id}&` : "?"}`;

  return (
    <div className="space-y-5">
      <PageHeader
        titulo={`${soEquipe ? "Painel da minha equipe" : "Painel da região"} ${soEquipe ? `· ${regiao.nome}` : regiao.nome}${regiao.piloto ? " · piloto" : ""}`}
        subtitulo="Onde a equipe precisa agir hoje: pendências, riscos e retenção."
        voltar={podeTrocarRegiao ? "/painel" : undefined}
      />

      {!regiao.piloto && comuns.regioes.some((r) => r.piloto) && (
        <p className="bg-muted rounded-lg border px-4 py-2.5 text-sm">
          <b>Região fora do piloto:</b> a régua não cria tarefas aqui por enquanto. Os números servem de comparação com
          as regiões do piloto.
        </p>
      )}

      {podeTrocarRegiao && (
        <div className="sm:w-64">
          <SeletorRegiao valor={regiao.id} regioes={comuns.regioes} />
        </div>
      )}

      {/* o que pede ação */}
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          rotulo="Tarefas atrasadas"
          valor={formatarNumero(atrasadas.length)}
          tom="perigo"
          icone={<Clock />}
          href={`${base}fila=atrasadas#fila`}
          extra={<ArrowRight className="size-4" />}
        />
        <KpiCard
          rotulo="Em risco ou inativos sem tarefa aberta"
          valor={formatarNumero(t.em_risco_sem_tarefa)}
          tom="alerta"
          icone={<AlertTriangle />}
          href={`/clientes?status=em_risco${podeTrocarRegiao ? `&regiao=${regiao.id}` : ""}`}
          extra={<ArrowRight className="size-4" />}
        />
        <KpiCard
          rotulo="Tarefas para hoje"
          valor={formatarNumero(pendencias.filter((p) => p.prazo === hoje).length)}
          tom="sucesso"
          icone={<CalendarCheck />}
          href="/tarefas?de=equipe#hoje"
          extra={<ArrowRight className="size-4" />}
        />
      </div>

      {/* como está a carteira */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-1">
        <KpisCarteira t={t} comuns={comuns} />
      </div>

      <GraficosCarteira t={t} comuns={comuns} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloco
          titulo="Comparativo de representantes"
          descricao="Tarefas atrasadas e retenção de cada carteira."
          acoes={
            <Button asChild variant="outline" size="sm">
              <Link href="/tarefas?de=equipe">
                Ver equipe <ArrowRight />
              </Link>
            </Button>
          }
        >
          <div className="-mx-4 overflow-x-auto md:-mx-5">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr className="border-b">
                  <th className="px-4 pb-2 font-medium md:px-5">Representante</th>
                  <th className="px-2 pb-2 text-right font-medium">Em risco</th>
                  <th className="px-2 pb-2 text-right font-medium">Retenção</th>
                  <th className="px-2 pb-2 text-right font-medium">Atrasos</th>
                  <th className="px-4 pb-2 text-right font-medium md:px-5">Mais antiga</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {equipe.map((v) => {
                  const dias = diasDesde(v.t.pendencia_mais_antiga);
                  return (
                    <tr key={v.id || "sem"}>
                      <td className="px-4 py-2.5 md:px-5">
                        <Link
                          href={v.id ? `/tarefas?de=${v.id}` : "/clientes?vendedor=sem"}
                          className="flex items-center gap-2 font-medium hover:underline"
                        >
                          <Avatar nome={v.nome} className="size-7 text-[0.65rem]" />
                          <span className="truncate">{v.nome}</span>
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <SeloPct valor={pctEmRisco(v.t)} tom="alerta" />
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <SeloPct valor={retencaoAtual(v.t)} tom={tomRetencao(retencaoAtual(v.t))} />
                      </td>
                      <td
                        className={cn(
                          "px-2 py-2.5 text-right font-semibold tabular-nums",
                          v.t.tarefas_atrasadas > 0 && "text-perigo",
                        )}
                      >
                        {v.t.tarefas_atrasadas}
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs whitespace-nowrap md:px-5">
                        {v.t.pendencia_mais_antiga ? (
                          <span className="text-perigo">
                            {formatarData(v.t.pendencia_mais_antiga).slice(0, 5)} ({dias} {dias === 1 ? "dia" : "dias"})
                          </span>
                        ) : (
                          <span className="text-muted-foreground">em dia</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {equipe.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-muted-foreground px-5 py-6 text-center">
                      Nenhum representante cadastrado aqui.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Bloco>

        <Bloco titulo="Resumo do mês" descricao="Execução da régua na região.">
          <dl className="grid grid-cols-2 gap-4">
            {[
              { r: "Clientes ativos", v: formatarNumero(t.ativos) },
              { r: "Tarefas em andamento", v: formatarNumero(t.tarefas_abertas) },
              { r: "Concluídas no mês", v: formatarNumero(t.concluidas_mes) },
              {
                r: "Taxa de execução",
                v: formatarPct(taxaExecucao(t), 0),
                d: "concluídas ÷ (concluídas + escaladas)",
              },
            ].map((x) => (
              <div key={x.r} className="bg-muted/50 rounded-lg px-3 py-2.5">
                <dt className="text-muted-foreground text-xs">{x.r}</dt>
                <dd className="text-2xl font-bold tabular-nums">{x.v}</dd>
                {x.d && <dd className="text-muted-foreground text-[0.7rem]">{x.d}</dd>}
              </div>
            ))}
          </dl>
        </Bloco>
      </div>

      <Bloco
        titulo="Fila de pendências"
        descricao="Tarefas abertas da região, da mais antiga para a mais nova."
        className="scroll-mt-20"
      >
        <div id="fila" className="-mt-1 mb-3 flex gap-2 overflow-x-auto">
          {abas.map((a) => (
            <Link
              key={a.chave}
              href={`${base}fila=${a.chave}#fila`}
              scroll={false}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-sm",
                a.chave === fila ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted",
              )}
            >
              {a.rotulo} <span className="tabular-nums opacity-80">({a.n})</span>
            </Link>
          ))}
        </div>
        {naFila.length === 0 ? (
          <p className="text-muted-foreground py-6 text-center text-sm">Nada pendente aqui.</p>
        ) : (
          <ul className="-mx-4 divide-y md:-mx-5">
            {naFila.slice(0, MAX_FILA).map((p) => (
              <li
                key={p.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.3fr)_auto] md:px-5"
              >
                <DiaPrazo prazo={p.prazo} hoje={hoje} />
                <div className="min-w-0">
                  <Link href={`/clientes/${p.clienteId}`} className="block truncate font-semibold hover:underline">
                    {p.cliente}
                  </Link>
                  <div className="text-muted-foreground truncate text-xs md:hidden">{p.motivo}</div>
                  <div className="text-muted-foreground hidden truncate text-xs md:block">{p.local}</div>
                </div>
                <div className="text-muted-foreground hidden truncate text-sm md:block">
                  {p.nivel !== "vendedor" && (
                    <span className="bg-alerta-suave text-alerta mr-1.5 rounded px-1.5 py-0.5 text-xs font-medium">
                      {p.nivel === "supervisor" ? "Supervisor" : p.nivel === "chefe" ? "Gerente regional" : "Gerência"}
                    </span>
                  )}
                  {p.motivo}
                </div>
                <span title={p.responsavel}>
                  <Avatar nome={p.responsavel} className="size-7 text-[0.65rem]" />
                </span>
              </li>
            ))}
          </ul>
        )}
        {naFila.length > MAX_FILA && (
          <div className="mt-3 text-right">
            <Button asChild variant="ghost" size="sm">
              <Link href="/tarefas?de=equipe">
                Ver todas as {formatarNumero(naFila.length)} <ArrowRight />
              </Link>
            </Button>
          </div>
        )}
      </Bloco>

      <NotaRetencao comuns={comuns} />
    </div>
  );
}
