import { BadgeCheck, ChevronDown, Landmark } from "lucide-react";

import type { CreditoCliente, Titulo } from "@/lib/database.types";
import {
  CLASSE_TOM,
  explicarCredito,
  resumoPagamentos,
  ROTULO_SITUACAO_CREDITO,
  TOM_SITUACAO_CREDITO,
  usoDoLimite,
} from "@/lib/credito";
import { diasDesde, formatarData, formatarMoeda } from "@/lib/formato";
import { cn } from "@/lib/utils";

function Numero({ rotulo, valor, detalhe, tom }: { rotulo: string; valor: string; detalhe?: string; tom?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-muted-foreground text-xs">{rotulo}</div>
      <div className={cn("truncate text-lg font-bold tabular-nums md:text-xl", tom)}>{valor}</div>
      {detalhe && <div className="text-muted-foreground truncate text-xs">{detalhe}</div>}
    </div>
  );
}

function saldo(t: Titulo) {
  return Math.max(Number(t.valor) - Number(t.valor_pago ?? 0), 0);
}

/** Ficha do cliente · crédito e financeiro: limite, usado, disponível, vencidos e histórico de pagamento. */
export function CreditoClienteSecao({
  credito,
  titulos,
  tolerancia,
}: {
  credito: CreditoCliente | null;
  /** em aberto + pagos recentes */
  titulos: Titulo[];
  tolerancia: number;
}) {
  if (!credito) return null;
  const tom = TOM_SITUACAO_CREDITO[credito.situacao];
  const uso = usoDoLimite(credito);
  const abertos = titulos
    .filter((t) => !t.pago_em && saldo(t) > 0)
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1));
  const pagos = titulos
    .filter((t) => t.pago_em)
    .sort((a, b) => ((a.pago_em ?? "") < (b.pago_em ?? "") ? 1 : -1))
    .slice(0, 12);
  const limite = credito.limite === null ? null : Number(credito.limite);
  const disponivel = credito.disponivel === null ? null : Number(credito.disponivel);

  return (
    <section className="bg-card rounded-xl border" aria-labelledby="titulo-credito">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 md:px-5">
        <Landmark className="text-muted-foreground size-5" />
        <h2 id="titulo-credito" className="flex-1 font-semibold">
          Crédito e financeiro
        </h2>
        {credito.bom_pagador && (
          <span className="bg-sucesso-suave text-sucesso inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
            <BadgeCheck className="size-3.5" /> Bom pagador
          </span>
        )}
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", CLASSE_TOM[tom])}>
          {ROTULO_SITUACAO_CREDITO[credito.situacao]}
        </span>
      </div>

      <div className="space-y-4 p-4 md:p-5">
        {credito.situacao !== "ok" && (
          <p className={cn("rounded-lg px-3 py-2 text-sm", CLASSE_TOM[tom])}>{explicarCredito(credito)}</p>
        )}

        {credito.situacao !== "sem_dados" && (
          <>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Numero rotulo="Limite" valor={limite === null ? "Não informado" : formatarMoeda(limite)} />
              <Numero
                rotulo="Usado"
                valor={formatarMoeda(credito.usado)}
                detalhe={`${formatarMoeda(credito.a_vencer)} a vencer`}
              />
              <Numero
                rotulo="Disponível"
                valor={disponivel === null ? "—" : formatarMoeda(disponivel)}
                tom={disponivel !== null && disponivel < 0 ? "text-perigo" : undefined}
              />
              <Numero
                rotulo="Vencidos"
                valor={formatarMoeda(credito.vencido)}
                detalhe={
                  credito.vencidos
                    ? `${credito.vencidos} ${credito.vencidos === 1 ? "título" : "títulos"} · até ${credito.maior_atraso_dias} dias`
                    : "Nenhum título vencido"
                }
                tom={credito.vencidos ? "text-perigo" : undefined}
              />
            </div>

            {uso !== null && (
              <div>
                <div className="bg-muted h-2.5 overflow-hidden rounded-full" aria-hidden>
                  <div
                    className={cn(
                      "h-full rounded-full",
                      tom === "perigo" ? "bg-perigo" : tom === "alerta" ? "bg-alerta" : "bg-sucesso",
                    )}
                    style={{ width: `${Math.min(uso, 1) * 100}%` }}
                  />
                </div>
                <div className="text-muted-foreground mt-1 text-xs">
                  {Number.isFinite(uso) ? `${Math.round(uso * 100)}% do limite usado` : "Sem limite liberado"}
                </div>
              </div>
            )}

            <p className="text-sm">
              <span className="font-medium">Histórico de pagamento:</span> {resumoPagamentos(credito)}
              {credito.ultimo_pagamento && (
                <span className="text-muted-foreground">
                  {" "}
                  · último pagamento em {formatarData(credito.ultimo_pagamento)}
                </span>
              )}
            </p>
          </>
        )}

        {abertos.length > 0 && (
          <div>
            <h3 className="text-muted-foreground mb-1.5 text-xs font-semibold tracking-wide uppercase">
              Títulos em aberto
            </h3>
            <ul className="divide-y rounded-lg border">
              {abertos.map((t) => {
                const atraso = diasDesde(t.vencimento) ?? 0;
                return (
                  <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{t.documento}</div>
                      <div className="text-muted-foreground text-xs">Vence em {formatarData(t.vencimento)}</div>
                    </div>
                    {atraso > 0 ? (
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                          atraso > tolerancia ? "bg-perigo-suave text-perigo" : "bg-alerta-suave text-alerta",
                        )}
                      >
                        Vencido há {atraso} {atraso === 1 ? "dia" : "dias"}
                      </span>
                    ) : (
                      <span className="text-muted-foreground text-xs whitespace-nowrap">
                        {atraso === 0 ? "Vence hoje" : `Faltam ${-atraso} dias`}
                      </span>
                    )}
                    <span className="w-24 text-right font-semibold tabular-nums">{formatarMoeda(saldo(t))}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {pagos.length > 0 && (
          <details className="group">
            <summary className="text-primary flex cursor-pointer list-none items-center gap-1 text-sm font-medium">
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
              Últimos pagamentos ({pagos.length})
            </summary>
            <ul className="mt-2 divide-y rounded-lg border">
              {pagos.map((t) => {
                const atraso = diasDesde(t.vencimento, new Date(`${t.pago_em}T12:00:00-03:00`)) ?? 0;
                return (
                  <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{t.documento}</div>
                      <div className="text-muted-foreground text-xs">
                        Venceu {formatarData(t.vencimento)} · pago {formatarData(t.pago_em)}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                        atraso > tolerancia
                          ? "bg-perigo-suave text-perigo"
                          : atraso > 0
                            ? "bg-alerta-suave text-alerta"
                            : "bg-sucesso-suave text-sucesso",
                      )}
                    >
                      {atraso > 0 ? `${atraso} ${atraso === 1 ? "dia" : "dias"} de atraso` : "Em dia"}
                    </span>
                    <span className="w-24 text-right tabular-nums">{formatarMoeda(t.valor)}</span>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
