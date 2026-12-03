import { describe, expect, it } from "vitest";

import { assunto, dataBr, montarEmail, type Destinatario } from "./email";

const base: Destinatario = {
  usuario_id: "u1",
  nome: "João Exemplo",
  email: "joao.exemplo@example.com",
  perfil: "vendedor",
  novas: 2,
  escaladas: 0,
  vencem_hoje: 1,
  atrasadas: 1,
  abertas: 5,
  itens: [
    {
      cliente_id: "c1",
      cliente: "Fazenda <Teste>",
      local: "Rio Verde – GO",
      motivo: "Sem comprar há 100 dias",
      prazo: "2026-12-06",
      tipo: "nova",
    },
    { cliente_id: "c2", cliente: "Sítio Dois", local: "", motivo: null, prazo: "2026-12-03", tipo: "hoje" },
  ],
};

describe("e-mail do resumo diário", () => {
  it("assunto resume o que pede ação", () => {
    expect(assunto(base)).toBe("Recontato de clientes: 2 novas, 1 vence hoje");
    expect(assunto({ ...base, novas: 0, vencem_hoje: 0, escaladas: 1 })).toBe("Recontato de clientes: 1 escalada");
  });

  it("monta o HTML com links, datas em dd/mm/aaaa e escapa o texto", () => {
    const { html, texto } = montarEmail(base, "https://app.exemplo", "2026-12-03");
    expect(html).toContain("Bom dia, João!");
    expect(html).toContain("https://app.exemplo/clientes/c1");
    expect(html).toContain("prazo 06/12/2026");
    expect(html).toContain("Fazenda &lt;Teste&gt;");
    expect(html).not.toContain("<Teste>");
    expect(html).toContain("E mais 3 na sua lista.");
    expect(texto).toContain("- Sítio Dois (Vence hoje, prazo 03/12/2026)");
    expect(texto).toContain("https://app.exemplo/tarefas");
  });

  it("formata data", () => {
    expect(dataBr("2026-01-09")).toBe("09/01/2026");
  });
});
