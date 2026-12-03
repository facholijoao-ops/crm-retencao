// Soma as linhas de resumo_carteira() (região × vendedor) do jeito que cada painel precisa.
import type { ResumoCarteira } from "@/lib/database.types";

export type Totais = Omit<ResumoCarteira, "regiao_id" | "vendedor_id">;

const CAMPOS_SOMA = [
  "carteira",
  "ativos",
  "em_risco",
  "inativos",
  "sem_compra",
  "base_atual",
  "retidos_atual",
  "base_fechado",
  "retidos_fechado",
  "receita_em_risco",
  "em_risco_sem_tarefa",
  "tarefas_abertas",
  "tarefas_atrasadas",
  "tarefas_hoje",
  "tarefas_escaladas",
  "concluidas_mes",
  "escaladas_mes",
] as const;

export function vazio(): Totais {
  const t = Object.fromEntries(CAMPOS_SOMA.map((c) => [c, 0])) as Omit<Totais, "pendencia_mais_antiga">;
  return { ...t, pendencia_mais_antiga: null };
}

export function somar(linhas: ResumoCarteira[]): Totais {
  const t = vazio();
  for (const l of linhas) {
    for (const c of CAMPOS_SOMA) t[c] += Number(l[c]) || 0;
    if (l.pendencia_mais_antiga && (!t.pendencia_mais_antiga || l.pendencia_mais_antiga < t.pendencia_mais_antiga)) {
      t.pendencia_mais_antiga = l.pendencia_mais_antiga;
    }
  }
  t.receita_em_risco = Math.round(t.receita_em_risco * 100) / 100;
  return t;
}

/** Agrupa e soma por uma chave (região ou vendedor). Chave null vira "" no mapa. */
export function agrupar(linhas: ResumoCarteira[], chave: "regiao_id" | "vendedor_id"): Map<string, Totais> {
  const grupos = new Map<string, ResumoCarteira[]>();
  for (const l of linhas) {
    const k = l[chave] ?? "";
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  return new Map([...grupos].map(([k, ls]) => [k, somar(ls)]));
}

/** Fração 0–1, ou null quando não há base. */
export function fracao(parte: number, total: number): number | null {
  return total > 0 ? parte / total : null;
}

export const retencaoAtual = (t: Totais) => fracao(t.retidos_atual, t.base_atual);
export const retencaoFechada = (t: Totais) => fracao(t.retidos_fechado, t.base_fechado);
export const pctEmRisco = (t: Totais) => fracao(t.em_risco, t.carteira);
export const pctInativos = (t: Totais) => fracao(t.inativos, t.carteira);
/** concluídas ÷ (concluídas + escaladas) no mês */
export const taxaExecucao = (t: Totais) => fracao(t.concluidas_mes, t.concluidas_mes + t.escaladas_mes);

const pct1 = new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct0 = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

export function formatarPct(f: number | null, casas: 0 | 1 = 1): string {
  if (f === null || !Number.isFinite(f)) return "—";
  return (casas === 1 ? pct1 : pct0).format(f);
}

/** Diferença em pontos percentuais: 0,034 → "+3,4 p.p." */
export function formatarPp(d: number | null): string {
  if (d === null || !Number.isFinite(d)) return "—";
  const v = Math.round(d * 1000) / 10;
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 1 })} p.p.`;
}

/** Meta do projeto: sair de 61% para 75% de retenção. */
export const META_RETENCAO = 0.75;

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function rotuloMes(data: string): string {
  return MESES[Number(data.slice(5, 7)) - 1] ?? data;
}

/** 'aaaa-mm-dd' → "safra 26/27" (12 meses) ou "1º sem. 2027" / "2º sem. 2026" (6 meses). */
export function rotuloPeriodo(inicio: string, meses: number, inicioSafra: number): string {
  const ano = Number(inicio.slice(0, 4));
  const mes = Number(inicio.slice(5, 7));
  if (meses === 12) {
    if (inicioSafra === 1) return `ano ${ano}`;
    return `safra ${String(ano % 100).padStart(2, "0")}/${String((ano + 1) % 100).padStart(2, "0")}`;
  }
  return `${mes <= 6 ? "1º" : "2º"} sem. ${ano}`;
}
