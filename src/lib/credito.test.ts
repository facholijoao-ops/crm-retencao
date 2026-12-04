import { describe, expect, it } from "vitest";

import type { CreditoCliente } from "@/lib/database.types";

import { alertaProposta, explicarCredito, resumoPagamentos, usoDoLimite } from "./credito";

const base: CreditoCliente = {
  cliente_id: "c1",
  limite: 10000,
  usado: 4000,
  disponivel: 6000,
  a_vencer: 4000,
  vencido: 0,
  vencidos: 0,
  maior_atraso_dias: null,
  pagos_24m: 10,
  pagos_em_dia_24m: 9,
  atraso_medio_dias: 1.5,
  ultimo_pagamento: "2026-11-20",
  situacao: "ok",
  bom_pagador: true,
};

describe("alertaProposta", () => {
  it("cliente em dia e proposta dentro do disponível: sem alerta", () => {
    expect(alertaProposta(base, 5000)).toEqual({ nivel: null, mensagens: [] });
  });
  it("proposta acima do disponível pede confirmação", () => {
    const a = alertaProposta(base, 8000);
    expect(a.nivel).toBe("bloqueio");
    expect(a.mensagens[0]).toContain("passa do crédito disponível");
  });
  it("inadimplente pede confirmação mesmo com proposta pequena", () => {
    const a = alertaProposta(
      { ...base, situacao: "inadimplente", vencido: 2500, vencidos: 2, maior_atraso_dias: 40 },
      100,
    );
    expect(a.nivel).toBe("bloqueio");
    expect(a.mensagens[0]).toMatch(/^Cliente inadimplente: .*2 títulos, o mais antigo há 40 dias/);
  });
  it("estourado pede confirmação e lembra dos vencidos", () => {
    const a = alertaProposta(
      { ...base, situacao: "estourado", usado: 12000, disponivel: -2000, vencido: 300, vencidos: 1 },
      0,
    );
    expect(a.nivel).toBe("bloqueio");
    expect(a.mensagens).toHaveLength(2);
  });
  it("atenção só avisa", () => {
    const a = alertaProposta({ ...base, situacao: "atencao", usado: 9500, disponivel: 500 }, 0);
    expect(a.nivel).toBe("aviso");
    expect(a.mensagens[0]).toContain("Restam");
  });
  it("sem dados de crédito não alerta", () => {
    expect(alertaProposta({ ...base, situacao: "sem_dados", limite: null, disponivel: null }, 99999).nivel).toBeNull();
    expect(alertaProposta(null, 1000).nivel).toBeNull();
  });
});

describe("textos", () => {
  it("uso do limite", () => {
    expect(usoDoLimite(base)).toBe(0.4);
    expect(usoDoLimite({ limite: null, usado: 10 })).toBeNull();
    expect(usoDoLimite({ limite: 0, usado: 10 })).toBe(Infinity);
  });
  it("limite zero explica que é só à vista", () => {
    expect(explicarCredito({ ...base, situacao: "atencao", limite: 0, disponivel: -4000 })).toContain("à vista");
  });
  it("histórico de pagamento", () => {
    expect(resumoPagamentos(base)).toBe("9 de 10 pagos em dia nos últimos 24 meses · atraso médio de 1,5 dias");
    expect(resumoPagamentos({ pagos_24m: 0, pagos_em_dia_24m: 0, atraso_medio_dias: null })).toContain("Nenhum");
  });
});
