// Leitura do arquivo enviado pela gerência: .xlsx (abas clientes e compras) ou .csv (um arquivo por aba).
// Roda no navegador; nada é gravado até a confirmação.
import type ExcelJS from "exceljs";

import { COLUNAS_CLIENTES, COLUNAS_COMPRAS, COLUNAS_PRODUTOS, COLUNAS_TITULOS, type Aba, type AbaLida } from "./layout";

export function normalizarCabecalho(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, "_");
}

function dataParaBr(d: Date): string {
  // datas do Excel chegam como meia-noite UTC
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

/** Valor de célula do ExcelJS → texto. Números de valor viram '1234,5' para seguir o padrão brasileiro. */
export function celulaParaTexto(valor: ExcelJS.CellValue): string {
  if (valor === null || valor === undefined) return "";
  if (valor instanceof Date) return dataParaBr(valor);
  if (typeof valor === "number") return String(valor).replace(".", ",");
  if (typeof valor === "boolean") return valor ? "sim" : "não";
  if (typeof valor === "string") return valor.trim();
  if (typeof valor === "object") {
    if ("result" in valor && valor.result !== undefined) return celulaParaTexto(valor.result as ExcelJS.CellValue);
    if ("richText" in valor)
      return valor.richText
        .map((t) => t.text)
        .join("")
        .trim();
    if ("text" in valor) return String(valor.text).trim();
    if ("error" in valor) return "";
  }
  return String(valor).trim();
}

function linhasParaAba(matriz: string[][], primeiraLinha = 1): AbaLida {
  const [cab = [], ...resto] = matriz;
  const cabecalho = cab.map(normalizarCabecalho);
  const linhas: AbaLida["linhas"] = [];
  resto.forEach((cols, i) => {
    if (cols.every((c) => !c?.trim())) return; // linha em branco
    const valores: Record<string, string> = {};
    cabecalho.forEach((nome, j) => {
      if (nome) valores[nome] = (cols[j] ?? "").trim();
    });
    linhas.push({ linha: primeiraLinha + 1 + i, valores });
  });
  return { cabecalho, linhas };
}

/** CSV com ; (padrão do Excel em português) ou , ; aceita campos entre aspas. */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, "");
  const primeira = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  const linhas: string[][] = [];
  let campo = "";
  let linha: string[] = [];
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else campo += c;
  }
  if (campo || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

function qualAba(cabecalho: string[], nomeArquivo: string): Aba | null {
  if (cabecalho.includes("codigo_erp_cliente") && cabecalho.includes("vencimento")) return "titulos";
  if (cabecalho.includes("codigo_erp_cliente")) return "compras";
  if (cabecalho.includes("preco_tabela")) return "produtos";
  if (cabecalho.includes("codigo_erp")) return "clientes";
  const n = normalizarCabecalho(nomeArquivo);
  if (n.includes("titulo") || n.includes("receber")) return "titulos";
  if (n.includes("compra")) return "compras";
  if (n.includes("produto")) return "produtos";
  if (n.includes("cliente")) return "clientes";
  return null;
}

export type ResultadoLeitura = {
  clientes: AbaLida | null;
  compras: AbaLida | null;
  produtos: AbaLida | null;
  titulos: AbaLida | null;
  avisos: string[];
};

const NOMES_ABA: Aba[] = ["clientes", "compras", "produtos", "titulos"];

export async function lerXlsx(buffer: ArrayBuffer): Promise<ResultadoLeitura> {
  const { Workbook } = (await import("exceljs")).default;
  const wb = new Workbook();
  await wb.xlsx.load(buffer);
  const resultado: ResultadoLeitura = { clientes: null, compras: null, produtos: null, titulos: null, avisos: [] };
  wb.eachSheet((ws) => {
    const matriz: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cols: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) cols.push(celulaParaTexto(row.getCell(c).value));
      matriz[n - 1] = cols;
    });
    for (let i = 0; i < matriz.length; i++) matriz[i] ??= [];
    const aba = linhasParaAba(matriz);
    const nomeAba = normalizarCabecalho(ws.name) as Aba;
    const tipo = NOMES_ABA.includes(nomeAba) ? nomeAba : qualAba(aba.cabecalho, ws.name);
    if (!tipo) {
      if (normalizarCabecalho(ws.name) !== "instrucoes") resultado.avisos.push(`Aba "${ws.name}" ignorada.`);
      return;
    }
    resultado[tipo] = aba;
  });
  return resultado;
}

export async function lerArquivos(arquivos: File[]): Promise<ResultadoLeitura> {
  const resultado: ResultadoLeitura = { clientes: null, compras: null, produtos: null, titulos: null, avisos: [] };
  for (const arq of arquivos) {
    const nome = arq.name.toLowerCase();
    if (nome.endsWith(".xlsx")) {
      const r = await lerXlsx(await arq.arrayBuffer());
      resultado.clientes = r.clientes ?? resultado.clientes;
      resultado.compras = r.compras ?? resultado.compras;
      resultado.produtos = r.produtos ?? resultado.produtos;
      resultado.titulos = r.titulos ?? resultado.titulos;
      resultado.avisos.push(...r.avisos);
    } else if (nome.endsWith(".csv") || nome.endsWith(".txt")) {
      const aba = linhasParaAba(lerCsv(await arq.text()));
      const tipo = qualAba(aba.cabecalho, arq.name);
      if (!tipo)
        resultado.avisos.push(
          `Não reconheci o arquivo "${arq.name}" (faltam as colunas codigo_erp ou codigo_erp_cliente).`,
        );
      else resultado[tipo] = aba;
    } else {
      resultado.avisos.push(`"${arq.name}" ignorado: envie .xlsx ou .csv.`);
    }
  }
  return resultado;
}

/** Monta o modelo vazio (.xlsx) com as abas de dados e uma aba de instruções. */
export async function gerarModelo(): Promise<Blob> {
  const { Workbook } = (await import("exceljs")).default;
  const wb = new Workbook();
  for (const [nome, colunas] of [
    ["clientes", COLUNAS_CLIENTES],
    ["compras", COLUNAS_COMPRAS],
    ["produtos", COLUNAS_PRODUTOS],
    ["titulos", COLUNAS_TITULOS],
  ] as const) {
    const ws = wb.addWorksheet(nome);
    ws.columns = colunas.map((c) => ({ header: c.nome, key: c.nome, width: Math.max(14, c.nome.length + 4) }));
    ws.getRow(1).font = { bold: true };
    // texto puro em todas as colunas: evita o Excel trocar código "00123" por 123
    colunas.forEach((_, i) => (ws.getColumn(i + 1).numFmt = "@"));
  }
  const inst = wb.addWorksheet("instrucoes");
  inst.columns = [
    { header: "aba", width: 12 },
    { header: "coluna", width: 22 },
    { header: "obrigatória", width: 12 },
    { header: "formato", width: 44 },
    { header: "exemplo", width: 26 },
  ];
  inst.getRow(1).font = { bold: true };
  for (const c of COLUNAS_CLIENTES)
    inst.addRow(["clientes", c.nome, c.obrigatoria ? "sim" : "não", c.formato, c.exemplo]);
  for (const c of COLUNAS_COMPRAS)
    inst.addRow(["compras", c.nome, c.obrigatoria ? "sim" : "não", c.formato, c.exemplo]);
  for (const c of COLUNAS_PRODUTOS)
    inst.addRow(["produtos", c.nome, c.obrigatoria ? "sim" : "não", c.formato, c.exemplo]);
  for (const c of COLUNAS_TITULOS)
    inst.addRow(["titulos", c.nome, c.obrigatoria ? "sim" : "não", c.formato, c.exemplo]);
  inst.addRow([]);
  inst.addRow(["", "A primeira linha de cada aba é o cabeçalho, com estes nomes exatos."]);
  inst.addRow(["", "Linhas com erro não são gravadas e aparecem no relatório com o motivo."]);
  inst.addRow(["", "Importar o mesmo arquivo de novo não duplica compras."]);
  inst.addRow(["", "A aba produtos é opcional: atualiza o catálogo usado nas propostas."]);
  inst.addRow(["", "A aba titulos é opcional: contas a receber (em aberto e pagas) para a ficha de crédito."]);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
