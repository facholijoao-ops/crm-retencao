import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { gerarModelo, lerArquivos, lerCsv, lerXlsx } from "./planilha";
import { lerDataBr, lerValorBr, validarClientes, validarCompras, validarTitulos } from "./validacao";

describe("lerDataBr", () => {
  it("aceita dd/mm/aaaa e devolve ISO", () => {
    expect(lerDataBr("15/03/2026")).toBe("2026-03-15");
    expect(lerDataBr("1/2/2025")).toBe("2025-02-01");
  });
  it("recusa datas que não existem ou fora do formato", () => {
    expect(lerDataBr("31/02/2025")).toBeNull();
    expect(lerDataBr("2025-02-01")).toBeNull();
    expect(lerDataBr("15/13/2025")).toBeNull();
    expect(lerDataBr("ontem")).toBeNull();
  });
});

describe("lerValorBr", () => {
  it("entende vírgula decimal e ponto de milhar", () => {
    expect(lerValorBr("18450,90")).toBe(18450.9);
    expect(lerValorBr("18.450,90")).toBe(18450.9);
    expect(lerValorBr("R$ 1.000")).toBe(1000);
    expect(lerValorBr("1000.5")).toBe(1000.5);
    expect(lerValorBr("12")).toBe(12);
  });
  it("recusa texto", () => {
    expect(lerValorBr("dez reais")).toBeNull();
    expect(lerValorBr("1,2,3")).toBeNull();
  });
});

const aba = (cabecalho: string[], linhas: Record<string, string>[]) => ({
  cabecalho,
  linhas: linhas.map((valores, i) => ({ linha: i + 2, valores })),
});

describe("validarClientes", () => {
  const cab = ["codigo_erp", "nome", "cidade", "uf", "cultura", "telefone", "email_vendedor", "regiao"];
  it("separa linhas válidas e erros com o número da linha", () => {
    const r = validarClientes(
      aba(cab, [
        {
          codigo_erp: "C1",
          nome: "Fazenda A",
          uf: "go",
          telefone: "(64) 99999-0000",
          regiao: "Sul",
          email_vendedor: "A@B.COM",
        },
        { codigo_erp: "", nome: "Sem código", regiao: "Sul" },
        { codigo_erp: "C1", nome: "Repetido", regiao: "Sul" },
        { codigo_erp: "C3", nome: "UF ruim", uf: "Goiás", regiao: "Sul" },
        { codigo_erp: "C4", nome: "Sem região", regiao: "" },
        { codigo_erp: "C5", nome: "E-mail ruim", regiao: "Sul", email_vendedor: "fulano" },
      ]),
    );
    expect(r.validas).toHaveLength(1);
    expect(r.validas[0]).toMatchObject({ uf: "GO", telefone: "64999990000", email_vendedor: "a@b.com" });
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4, 5, 6, 7]);
    expect(r.erros[1].motivo).toContain("repetido");
  });
  it("avisa quando falta coluna obrigatória", () => {
    const r = validarClientes(aba(["codigo_erp", "nome"], [{ codigo_erp: "C1", nome: "X" }]));
    expect(r.validas).toHaveLength(0);
    expect(r.erros[0].motivo).toContain("regiao");
  });
});

describe("validarCompras", () => {
  const cab = ["codigo_erp_cliente", "data", "valor"];
  it("converte data e valor e aponta erros", () => {
    const r = validarCompras(
      aba(cab, [
        { codigo_erp_cliente: "C1", data: "15/03/2026", valor: "18.450,90" },
        { codigo_erp_cliente: "C1", data: "31/02/2026", valor: "10" },
        { codigo_erp_cliente: "C1", data: "15/03/2026", valor: "abc" },
        { codigo_erp_cliente: "C1", data: "15/03/2026", valor: "0" },
        { codigo_erp_cliente: "C1", data: "01/01/2099", valor: "10" },
        { codigo_erp_cliente: "", data: "15/03/2026", valor: "10" },
      ]),
      new Date("2026-12-03T12:00:00Z"),
    );
    expect(r.validas).toEqual([{ linha: 2, codigo_erp_cliente: "C1", data: "2026-03-15", valor: 18450.9 }]);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4, 5, 6, 7]);
    expect(r.erros[3].motivo).toContain("futuro");
  });
});

describe("lerCsv", () => {
  it("lê ; com aspas e BOM", () => {
    expect(lerCsv('﻿codigo_erp;nome\nC1;"Fazenda ""A""; Ltda"\r\nC2;B\n')).toEqual([
      ["codigo_erp", "nome"],
      ["C1", 'Fazenda "A"; Ltda'],
      ["C2", "B"],
    ]);
  });
});

describe("planilha .xlsx", () => {
  it("o modelo vazio tem as abas e cabeçalhos do layout", async () => {
    const blob = await gerarModelo();
    const r = await lerXlsx(await blob.arrayBuffer());
    expect(r.clientes?.cabecalho).toEqual([
      "codigo_erp",
      "nome",
      "cidade",
      "uf",
      "cultura",
      "culturas",
      "area_ha",
      "cabecas",
      "latitude",
      "longitude",
      "telefone",
      "email_vendedor",
      "regiao",
      "limite_credito",
    ]);
    expect(r.compras?.cabecalho).toEqual(["codigo_erp_cliente", "data", "valor"]);
    expect(r.titulos?.cabecalho).toEqual([
      "codigo_erp_cliente",
      "documento",
      "emissao",
      "vencimento",
      "valor",
      "pagamento",
      "valor_pago",
    ]);
    expect(r.clientes?.linhas).toHaveLength(0);
    expect(r.avisos).toEqual([]);
  });

  it("lê células de data e número como o Excel grava", async () => {
    const wb = new ExcelJS.Workbook();
    const cli = wb.addWorksheet("Clientes");
    cli.addRow(["Código ERP", "Nome", "Região"]);
    cli.addRow(["C00123", "Fazenda Boa Vista", "Sudoeste Goiano"]);
    const comp = wb.addWorksheet("compras");
    comp.addRow(["codigo_erp_cliente", "data", "valor"]);
    comp.addRow(["C00123", new Date(Date.UTC(2026, 2, 15)), 18450.9]);
    comp.addRow([]);
    comp.addRow(["C00123", "16/03/2026", "1.000,00"]);
    const buf = await wb.xlsx.writeBuffer();
    const arquivo = new File([buf], "erp.xlsx");

    const r = await lerArquivos([arquivo]);
    expect(r.clientes?.cabecalho).toEqual(["codigo_erp", "nome", "regiao"]);
    expect(r.clientes?.linhas[0]).toEqual({
      linha: 2,
      valores: { codigo_erp: "C00123", nome: "Fazenda Boa Vista", regiao: "Sudoeste Goiano" },
    });
    const v = validarCompras(r.compras!, new Date("2026-12-03T12:00:00Z"));
    expect(v.erros).toEqual([]);
    expect(v.validas).toEqual([
      { linha: 2, codigo_erp_cliente: "C00123", data: "2026-03-15", valor: 18450.9 },
      { linha: 4, codigo_erp_cliente: "C00123", data: "2026-03-16", valor: 1000 },
    ]);
  });
});

describe("dicaErro", async () => {
  const { dicaErro } = await import("./dicas");
  it("sugere a correção pelo motivo", () => {
    expect(dicaErro('região "Atlântida" não cadastrada')).toContain("Configurações");
    expect(dicaErro('data "31/02/2025" inválida (use dd/mm/aaaa)')).toContain("dd/mm/aaaa");
    expect(dicaErro('cliente "X" não encontrado')).toContain("aba clientes");
    expect(dicaErro('vendedor "a@b.com" não é da região "Sul"')).toContain("mesma região");
    expect(dicaErro("qualquer outra coisa")).toContain("Confira");
  });
});

describe("culturas, área e cabeças na aba clientes", () => {
  it("aceita vazios e números brasileiros, recusa área e cabeças ruins", async () => {
    const { validarClientes } = await import("./validacao");
    const cab = ["codigo_erp", "nome", "regiao", "culturas", "area_ha", "cabecas"];
    const r = validarClientes(
      aba(cab, [
        { codigo_erp: "A1", nome: "Um", regiao: "R", culturas: "Soja; milho", area_ha: "1.250,5", cabecas: "" },
        { codigo_erp: "A2", nome: "Dois", regiao: "R", area_ha: "muita" },
        { codigo_erp: "A3", nome: "Três", regiao: "R", cabecas: "10,5" },
        { codigo_erp: "A4", nome: "Quatro", regiao: "R", cabecas: "400" },
      ]),
    );
    expect(r.validas.map((v) => [v.codigo_erp, v.culturas, v.area_ha, v.cabecas])).toEqual([
      ["A1", "Soja; milho", "1.250,5", ""],
      ["A4", "", "", "400"],
    ]);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4]);
  });
  it("valida a localização da fazenda", async () => {
    const { validarClientes } = await import("./validacao");
    const cab = ["codigo_erp", "nome", "regiao", "latitude", "longitude"];
    const r = validarClientes(
      aba(cab, [
        { codigo_erp: "L1", nome: "Um", regiao: "R", latitude: "-17,7923", longitude: "-50.9192" },
        { codigo_erp: "L2", nome: "Dois", regiao: "R", latitude: "-17,7" },
        { codigo_erp: "L3", nome: "Três", regiao: "R", latitude: "-95", longitude: "-50" },
        { codigo_erp: "L4", nome: "Quatro", regiao: "R" },
      ]),
    );
    expect(r.validas.map((v) => [v.codigo_erp, v.latitude, v.longitude])).toEqual([
      ["L1", "-17.7923", "-50.9192"],
      ["L4", "", ""],
    ]);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4]);
  });
});

describe("validarProdutos", () => {
  const cab = ["codigo_erp", "nome", "categoria", "unidade", "preco_tabela"];
  it("aceita categoria com acento e espaço, recusa preço e categoria ruins", async () => {
    const { validarProdutos } = await import("./validacao");
    const r = validarProdutos(
      aba(cab, [
        { codigo_erp: "P1", nome: "Sal mineral", categoria: "Nutrição Animal", unidade: "sc", preco_tabela: "145,00" },
        { codigo_erp: "P2", nome: "Sem preço", categoria: "semente", preco_tabela: "" },
        { codigo_erp: "P3", nome: "Categoria ruim", categoria: "brinquedo", preco_tabela: "1" },
        { codigo_erp: "P1", nome: "Repetido", preco_tabela: "1" },
        { codigo_erp: "P4", nome: "Sem categoria", preco_tabela: "R$ 1.200,50" },
      ]),
    );
    expect(r.validas.map((v) => [v.codigo_erp, v.categoria, v.preco_tabela])).toEqual([
      ["P1", "nutricao_animal", "145"],
      ["P4", "outro", "1200,5"],
    ]);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4, 5]);
  });

  it("o modelo traz a aba produtos e ela é reconhecida na leitura", async () => {
    const blob = await gerarModelo();
    const lido = await lerXlsx(await blob.arrayBuffer());
    expect(lido.produtos?.cabecalho).toEqual(cab);
  });
});

describe("validarTitulos", () => {
  const cab = ["codigo_erp_cliente", "documento", "emissao", "vencimento", "valor", "pagamento", "valor_pago"];
  it("converte datas e valores e aponta erros", () => {
    const r = validarTitulos(
      aba(cab, [
        {
          codigo_erp_cliente: "C1",
          documento: "NF-1",
          vencimento: "10/02/2026",
          valor: "1.500,00",
          pagamento: "09/02/2026",
        },
        { codigo_erp_cliente: "C1", documento: "NF-2", vencimento: "10/03/2026", valor: "800", valor_pago: "300,50" },
        { codigo_erp_cliente: "C1", documento: "NF-1", vencimento: "10/02/2026", valor: "1" },
        { codigo_erp_cliente: "C1", documento: "", vencimento: "10/02/2026", valor: "1" },
        { codigo_erp_cliente: "C1", documento: "NF-3", vencimento: "31/02/2026", valor: "1" },
        { codigo_erp_cliente: "C1", documento: "NF-4", vencimento: "10/02/2026", valor: "1", pagamento: "01/01/2099" },
      ]),
      new Date("2026-06-01T12:00:00Z"),
    );
    expect(r.validas).toHaveLength(2);
    expect(r.validas[0]).toMatchObject({
      vencimento: "2026-02-10",
      valor: 1500,
      pagamento: "2026-02-09",
      valor_pago: null,
    });
    expect(r.validas[1]).toMatchObject({ pagamento: "", valor_pago: 300.5 });
    expect(r.erros.map((e) => e.motivo)).toEqual([
      "documento NF-1 repetido (já aparece na linha 2)",
      "documento vazio",
      'vencimento "31/02/2026" inválido (use dd/mm/aaaa)',
      "pagamento 01/01/2099 está no futuro",
    ]);
  });
  it("aba titulos é reconhecida pelo cabeçalho", async () => {
    const csv = new File(["codigo_erp_cliente;documento;vencimento;valor\nC1;NF-1;10/02/2026;100\n"], "receber.csv");
    const r = await lerArquivos([csv]);
    expect(r.titulos?.linhas).toHaveLength(1);
    expect(r.compras).toBeNull();
  });
});

describe("limite de crédito na aba clientes", () => {
  it("aceita vírgula decimal e recusa texto", () => {
    const cab = ["codigo_erp", "nome", "regiao", "limite_credito"];
    const r = validarClientes(
      aba(cab, [
        { codigo_erp: "C1", nome: "A", regiao: "Sul", limite_credito: "150.000,00" },
        { codigo_erp: "C2", nome: "B", regiao: "Sul", limite_credito: "muito" },
      ]),
    );
    expect(r.validas[0].limite_credito).toBe("150000");
    expect(r.erros[0].motivo).toContain("limite_credito");
  });
});
