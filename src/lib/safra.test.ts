import { describe, expect, it } from "vitest";

import { calcularPotencial, faixaMeses, lerCulturas, mesesDaJanela, proximoInicio } from "./safra";

const TABELA = [
  { nome: "soja", base: "ha" as const, ticket_medio: 2500 },
  { nome: "milho", base: "ha" as const, ticket_medio: 2200 },
  { nome: "gado de corte", base: "cabeca" as const, ticket_medio: 250 },
];

describe("calendário", () => {
  it("faixa de meses", () => {
    expect(faixaMeses(7, 8)).toBe("jul–ago");
    expect(faixaMeses(12, 1)).toBe("dez–jan");
    expect(faixaMeses(5, 5)).toBe("mai");
  });
  it("meses da janela atravessam o ano", () => {
    expect(mesesDaJanela(11, 2)).toEqual([11, 12, 1, 2]);
    expect(mesesDaJanela(3, 3)).toEqual([3]);
  });
  it("próximo início igual ao do banco", () => {
    expect(proximoInicio(7, "2027-06-10")).toBe("2027-07-01");
    expect(proximoInicio(3, "2027-06-10")).toBe("2028-03-01");
    expect(proximoInicio(6, "2027-06-01")).toBe("2027-06-01");
  });
});

describe("potencial", () => {
  it("área × tickets por hectare + cabeças × ticket por cabeça", () => {
    expect(calcularPotencial(["soja", "milho"], 100, null, TABELA)).toBe(470000);
    expect(calcularPotencial(["gado de corte", "soja"], 10, 200, TABELA)).toBe(75000);
  });
  it("sem área nem cabeças, ou sem ticket, não tem potencial", () => {
    expect(calcularPotencial(["soja"], null, null, TABELA)).toBeNull();
    expect(calcularPotencial(["café"], 50, null, TABELA)).toBeNull();
  });
  it("lê a lista digitada", () => {
    expect(lerCulturas(" Soja; milho, SOJA / café ;")).toEqual(["soja", "milho", "café"]);
  });
});
