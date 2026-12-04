import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  contarVariaveis,
  corpoEnvio,
  explicarErroMeta,
  horasRestantes,
  janelaAberta,
  lerAviso,
  numeroWhatsApp,
  parametrosModelo,
  preencherModelo,
} from "./whatsapp";
import { assinaturaValida } from "./whatsapp-assinatura";

describe("janela de 24 h", () => {
  const agora = new Date("2026-12-04T12:00:00Z");
  it("aberta até 24 h depois da última mensagem do cliente", () => {
    expect(janelaAberta("2026-12-03T13:00:00Z", agora)).toBe(true);
    expect(horasRestantes("2026-12-03T13:00:00Z", agora)).toBe(1);
    expect(janelaAberta("2026-12-03T11:59:00Z", agora)).toBe(false);
    expect(janelaAberta(null, agora)).toBe(false);
  });
});

describe("modelos", () => {
  it("preenche as variáveis na ordem e usa o primeiro nome de quem envia", () => {
    const p = parametrosModelo(["cliente_nome", "vendedor_nome", "cultura"], {
      cliente_nome: "Fazenda Boa Vista 012",
      vendedor_nome: "João Exemplo",
      cultura: "",
    });
    expect(p).toEqual(["Fazenda Boa Vista 012", "João", "-"]);
    expect(preencherModelo("Olá, {{1}}! Aqui é {{2}}. {{3}}", p)).toBe("Olá, Fazenda Boa Vista 012! Aqui é João. -");
  });
  it("conta os {{n}} do texto", () => {
    expect(contarVariaveis("Olá {{1}}, {{2}} e {{1}}")).toBe(2);
    expect(contarVariaveis("sem variáveis")).toBe(0);
  });
});

describe("número e corpo do envio", () => {
  it("põe o 55 quando vem só DDD + número", () => {
    expect(numeroWhatsApp("(64) 99988-7766")).toBe("5564999887766");
    expect(numeroWhatsApp("064999887766")).toBe("5564999887766");
    expect(numeroWhatsApp("5564999887766")).toBe("5564999887766");
    expect(numeroWhatsApp("123")).toBeNull();
    expect(numeroWhatsApp(null)).toBeNull();
  });
  it("texto livre e modelo no formato da Cloud API", () => {
    expect(corpoEnvio("5564999887766", { texto: "Oi" })).toMatchObject({ type: "text", text: { body: "Oi" } });
    expect(corpoEnvio("5564999887766", { modelo: "lembrete_recompra", idioma: "pt_BR", parametros: ["Ana"] })).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "5564999887766",
      type: "template",
      template: {
        name: "lembrete_recompra",
        language: { code: "pt_BR" },
        components: [{ type: "body", parameters: [{ type: "text", text: "Ana" }] }],
      },
    });
  });
});

describe("webhook", () => {
  it("confere a assinatura com o App Secret", () => {
    const corpo = '{"entry":[]}';
    const sig = "sha256=" + createHmac("sha256", "segredo").update(corpo).digest("hex");
    expect(assinaturaValida(corpo, sig, "segredo")).toBe(true);
    expect(assinaturaValida(corpo + " ", sig, "segredo")).toBe(false);
    expect(assinaturaValida(corpo, sig, "outro")).toBe(false);
    expect(assinaturaValida(corpo, null, "segredo")).toBe(false);
    expect(assinaturaValida(corpo, sig, "")).toBe(false);
  });

  it("lê mensagens e status", () => {
    const ev = lerAviso({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                contacts: [{ wa_id: "556499887766", profile: { name: "Zé" } }],
                messages: [
                  { from: "556499887766", id: "wamid.A", timestamp: "1764849600", type: "text", text: { body: "Oi" } },
                  { from: "556499887766", id: "wamid.B", timestamp: "1764849601", type: "audio" },
                ],
                statuses: [
                  { id: "wamid.C", status: "read" },
                  { id: "wamid.D", status: "failed", errors: [{ code: 131047, title: "Re-engagement message" }] },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(ev[0]).toEqual({
      tipo: "mensagem",
      de: "556499887766",
      waId: "wamid.A",
      texto: "Oi",
      formato: "texto",
      nome: "Zé",
      quando: "2025-12-04T12:00:00.000Z",
    });
    expect(ev[1]).toMatchObject({ formato: "midia", texto: expect.stringContaining("áudio") });
    expect(ev[2]).toEqual({ tipo: "status", waId: "wamid.C", status: "lida", erro: null });
    expect(ev[3]).toMatchObject({ status: "falhou", erro: "131047 · Re-engagement message" });
    expect(lerAviso(null)).toEqual([]);
  });

  it("explica os erros comuns da Meta", () => {
    expect(explicarErroMeta(131047, "x")).toContain("24 h");
    expect(explicarErroMeta(999, "Algo")).toBe("A Meta recusou: Algo");
  });
});
