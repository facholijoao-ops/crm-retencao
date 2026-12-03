import { describe, expect, it } from "vitest";

import type { ResumoCarteira } from "@/lib/database.types";
import { agrupar, formatarPct, formatarPp, retencaoAtual, rotuloPeriodo, somar, taxaExecucao } from "@/lib/paineis";

function linha(p: Partial<ResumoCarteira>): ResumoCarteira {
  return {
    regiao_id: "r1",
    vendedor_id: "v1",
    carteira: 0,
    ativos: 0,
    em_risco: 0,
    inativos: 0,
    sem_compra: 0,
    base_atual: 0,
    retidos_atual: 0,
    base_fechado: 0,
    retidos_fechado: 0,
    receita_em_risco: 0,
    em_risco_sem_tarefa: 0,
    tarefas_abertas: 0,
    tarefas_atrasadas: 0,
    tarefas_hoje: 0,
    tarefas_escaladas: 0,
    pendencia_mais_antiga: null,
    concluidas_mes: 0,
    escaladas_mes: 0,
    ...p,
  };
}

describe("painéis", () => {
  const linhas = [
    linha({
      carteira: 10,
      base_atual: 8,
      retidos_atual: 6,
      receita_em_risco: 100.1,
      pendencia_mais_antiga: "2026-11-20",
    }),
    linha({
      vendedor_id: "v2",
      carteira: 5,
      base_atual: 2,
      retidos_atual: 0,
      receita_em_risco: 50.2,
      pendencia_mais_antiga: "2026-11-02",
    }),
    linha({ regiao_id: "r2", vendedor_id: null, carteira: 3, concluidas_mes: 3, escaladas_mes: 1 }),
  ];

  it("soma as contagens e pega a pendência mais antiga", () => {
    const t = somar(linhas);
    expect(t.carteira).toBe(18);
    expect(t.receita_em_risco).toBe(150.3);
    expect(t.pendencia_mais_antiga).toBe("2026-11-02");
  });

  it("retenção agrega pelas contagens, não pela média das taxas", () => {
    expect(retencaoAtual(somar(linhas))).toBeCloseTo(0.6);
    expect(retencaoAtual(somar([linha({})]))).toBeNull();
  });

  it("agrupa por região e por vendedor (sem vendedor vira chave vazia)", () => {
    expect(agrupar(linhas, "regiao_id").get("r1")?.carteira).toBe(15);
    expect(agrupar(linhas, "vendedor_id").get("")?.carteira).toBe(3);
    expect(taxaExecucao(agrupar(linhas, "regiao_id").get("r2")!)).toBe(0.75);
  });

  it("formata em pt-BR", () => {
    expect(formatarPct(0.2083)).toBe("20,8%");
    expect(formatarPct(null)).toBe("—");
    expect(formatarPp(-0.031)).toBe("−3,1 p.p.");
    expect(rotuloPeriodo("2026-07-01", 12, 7)).toBe("safra 26/27");
    expect(rotuloPeriodo("2027-01-01", 6, 7)).toBe("1º sem. 2027");
  });
});
