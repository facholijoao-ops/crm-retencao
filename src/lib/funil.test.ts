import { describe, expect, it } from "vitest";

import { numeroProposta, resumirFunil, safraDe, safrasProximas, valorItem } from "./funil";

describe("safraDe", () => {
  it("segue o mês de início da safra", () => {
    expect(safraDe("2026-12-03")).toBe("2026/27");
    expect(safraDe("2026-07-01")).toBe("2026/27");
    expect(safraDe("2026-06-30")).toBe("2025/26");
    expect(safraDe("2099-03-01")).toBe("2098/99");
    expect(safraDe("2099-08-01")).toBe("2099/00");
    expect(safraDe("2026-03-01", 1)).toBe("2026");
  });
  it("lista a próxima, a atual e as anteriores", () => {
    expect(safrasProximas("2026-12-03")).toEqual(["2027/28", "2026/27", "2025/26", "2024/25"]);
  });
});

describe("valorItem", () => {
  it("aplica desconto e arredonda em centavos", () => {
    expect(valorItem(2, 50, 10)).toBe(90);
    expect(valorItem(3, 33.33)).toBe(99.99);
  });
});

describe("resumirFunil", () => {
  const etapas = [
    { id: "p", tipo: "aberta" as const },
    { id: "n", tipo: "aberta" as const },
    { id: "g", tipo: "ganho" as const },
    { id: "x", tipo: "perdido" as const },
  ];
  it("soma por etapa, conversão e perdas por motivo", () => {
    const r = resumirFunil(
      [
        { etapa_id: "p", valor_previsto: 100, motivo_perda: null },
        { etapa_id: "n", valor_previsto: 200, motivo_perda: null },
        { etapa_id: "g", valor_previsto: 300, motivo_perda: null },
        { etapa_id: "g", valor_previsto: 100, motivo_perda: null },
        { etapa_id: "x", valor_previsto: 400, motivo_perda: "preco" },
      ],
      etapas,
    );
    expect(r.porEtapa.get("g")).toEqual({ qtd: 2, valor: 400 });
    expect(r.abertas).toEqual({ qtd: 2, valor: 300 });
    expect(r.conversao).toBeCloseTo(2 / 3);
    expect(r.conversaoValor).toBeCloseTo(0.5);
    expect(r.perdasPorMotivo.get("preco")).toEqual({ qtd: 1, valor: 400 });
  });
  it("sem fechadas não inventa conversão", () => {
    expect(resumirFunil([{ etapa_id: "p", valor_previsto: 1, motivo_perda: null }], etapas).conversao).toBeNull();
  });
});

it("numeroProposta", () => expect(numeroProposta(42)).toBe("P-000042"));
