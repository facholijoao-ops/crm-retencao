import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { gerarPropostaPdf, textoPdf } from "./proposta-pdf";

// PNG 1×1 verde
const LOGO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const base = {
  numero: "P-000042",
  emitidaEm: "03/12/2026",
  validaAte: "18/12/2026",
  safra: "2026/27",
  empresa: {
    nome: "Agro Exemplo Ltda",
    cnpj: "00.000.000/0001-00",
    telefone: null,
    endereco: "Rua Fictícia, 1",
    logo: LOGO,
  },
  cliente: { nome: "Fazenda São João Teste", codigo: "C00001", cidade: "Rio Verde", uf: "GO", telefone: null },
  vendedor: { nome: "João Exemplo", email: "joao@example.com" },
  total: 1090,
  observacao: "Pagamento em 30 dias — frete por conta do cliente “FOB”.",
  condicoes: null,
};

describe("gerarPropostaPdf", () => {
  it("gera um PDF com acentos, logo e itens", async () => {
    const bytes = await gerarPropostaPdf({
      ...base,
      itens: [
        {
          descricao: "Semente de soja ciclo médio (saco 40 kg)",
          unidade: "sc",
          quantidade: 10,
          preco: 100,
          desconto: 0,
          valor: 1000,
        },
        { descricao: "Adubo foliar", unidade: "gl", quantidade: 2, preco: 50, desconto: 10, valor: 90 },
      ],
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toContain("P-000042");
  });

  it("quebra em páginas quando há muitos itens", async () => {
    const itens = Array.from({ length: 70 }, (_, i) => ({
      descricao: `Item ${i + 1} com uma descrição comprida para ocupar espaço na linha da tabela`,
      unidade: "un",
      quantidade: 1,
      preco: 10,
      desconto: 0,
      valor: 10,
    }));
    const doc = await PDFDocument.load(
      await gerarPropostaPdf({ ...base, empresa: { ...base.empresa, logo: null }, itens }),
    );
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
});

it("textoPdf troca caracteres fora do WinAnsi", () => {
  expect(textoPdf("“a” — b… ✓ ação")).toBe('"a" - b...  ação');
});
