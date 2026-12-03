"use client";

import {
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";

import { formatarNumero } from "@/lib/formato";
import { formatarPct } from "@/lib/paineis";

export type Fatia = { nome: string; valor: number; cor: string };

/** Rosca da carteira com o total no meio e a legenda (com números) ao lado. */
export function RoscaCarteira({ fatias, total }: { fatias: Fatia[]; total: number }) {
  const comValor = fatias.filter((f) => f.valor > 0);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
      <div className="relative size-40 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={comValor}
              dataKey="valor"
              nameKey="nome"
              innerRadius="68%"
              outerRadius="100%"
              paddingAngle={comValor.length > 1 ? 2 : 0}
              cornerRadius={4}
              stroke="var(--card)"
              strokeWidth={2}
              startAngle={90}
              endAngle={-270}
              isAnimationActive={false}
            >
              {comValor.map((f) => (
                <Cell key={f.nome} fill={f.cor} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Fatia | undefined;
                if (!active || !p) return null;
                return (
                  <CaixaDica>
                    <Marca cor={p.cor} /> {p.nome}: <b>{formatarNumero(p.valor)}</b> ({formatarPct(p.valor / total)})
                  </CaixaDica>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tabular-nums">{formatarNumero(total)}</span>
          <span className="text-muted-foreground text-xs">clientes</span>
        </div>
      </div>
      <ul className="w-full space-y-2.5 text-sm">
        {fatias.map((f) => (
          <li key={f.nome} className="flex items-center gap-2">
            <Marca cor={f.cor} />
            <span className="flex-1">{f.nome}</span>
            <span className="font-semibold tabular-nums">{formatarNumero(f.valor)}</span>
            <span className="text-muted-foreground w-14 text-right tabular-nums">
              {formatarPct(total ? f.valor / total : null)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type Serie = { chave: string; nome: string; cor: string };

/** Linhas de percentual por mês (0–1). Legenda acima, dica ao passar o mouse, rótulo só no último ponto. */
export function LinhasPercentual({
  dados,
  series,
  altura = 220,
}: {
  dados: ({ rotulo: string } & Record<string, number | string | null>)[];
  series: Serie[];
  altura?: number;
}) {
  const maximo = Math.max(0.05, ...dados.flatMap((d) => series.map((s) => Number(d[s.chave]) || 0)));
  const teto = Math.min(1, Math.ceil((maximo * 1.15) / 0.05) * 0.05);
  return (
    <div>
      {series.length > 1 && (
        <ul className="text-muted-foreground mb-2 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs">
          {series.map((s) => (
            <li key={s.chave} className="flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 rounded" style={{ background: s.cor }} />
              {s.nome}
            </li>
          ))}
        </ul>
      )}
      <ResponsiveContainer width="100%" height={altura}>
        <LineChart data={dados} margin={{ top: 18, right: 44, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="rotulo"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            dy={6}
          />
          <YAxis
            domain={[0, teto]}
            tickCount={5}
            tickFormatter={(v: number) => formatarPct(v, 0)}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            width={48}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <CaixaDica>
                  <div className="mb-1 font-semibold">{label}</div>
                  {series.map((s) => {
                    const v = payload.find((p) => p.dataKey === s.chave)?.value as number | undefined;
                    return (
                      <div key={s.chave} className="flex items-center gap-1.5">
                        <Marca cor={s.cor} /> {s.nome}: <b className="tabular-nums">{formatarPct(v ?? null)}</b>
                      </div>
                    );
                  })}
                </CaixaDica>
              );
            }}
          />
          {series.map((s) => (
            <Line
              key={s.chave}
              type="monotone"
              dataKey={s.chave}
              name={s.nome}
              stroke={s.cor}
              strokeWidth={2}
              dot={{ r: 4, fill: s.cor, stroke: "var(--card)", strokeWidth: 2 }}
              activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
              isAnimationActive={false}
              label={({ x, y, index, value }) =>
                index === dados.length - 1 ? (
                  <text
                    key={`${s.chave}-rotulo`}
                    x={Number(x) + 8}
                    y={Number(y) + 4}
                    fontSize={12}
                    fontWeight={600}
                    fill="var(--foreground)"
                  >
                    {formatarPct(Number(value))}
                  </text>
                ) : (
                  <g key={`${s.chave}-${index}`} />
                )
              }
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function CaixaDica({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-popover text-popover-foreground rounded-lg border px-3 py-2 text-xs shadow-md">{children}</div>
  );
}

function Marca({ cor }: { cor: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: cor }} />;
}
