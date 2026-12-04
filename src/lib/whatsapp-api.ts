import "server-only";

import { corpoEnvio, explicarErroMeta } from "@/lib/whatsapp";

/**
 * Conexão com a WhatsApp Cloud API (Meta). Tudo vem de variáveis de ambiente na Vercel:
 *   WHATSAPP_TOKEN            token permanente de usuário do sistema (Meta Business)
 *   WHATSAPP_PHONE_NUMBER_ID  id do número de WhatsApp da empresa
 *   WHATSAPP_APP_SECRET       App Secret do app na Meta (confere a assinatura dos avisos)
 *   WHATSAPP_VERIFY_TOKEN     senha qualquer, a mesma cadastrada no webhook da Meta
 *   WHATSAPP_API_VERSION      opcional (padrão v24.0)
 */
const OBRIGATORIAS = [
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_APP_SECRET",
  "WHATSAPP_VERIFY_TOKEN",
] as const;

export function faltandoWhatsApp(): string[] {
  return OBRIGATORIAS.filter((k) => !process.env[k]);
}

export function whatsappLigado(): boolean {
  return faltandoWhatsApp().length === 0;
}

function base() {
  // WHATSAPP_API_BASE só existe para testes locais; em produção é sempre graph.facebook.com
  const raiz = process.env.WHATSAPP_API_BASE || "https://graph.facebook.com";
  return `${raiz}/${process.env.WHATSAPP_API_VERSION || "v24.0"}/${process.env.WHATSAPP_PHONE_NUMBER_ID}`;
}

export type ResultadoEnvio = { ok: true; waId: string } | { ok: false; erro: string };

/**
 * Envia pela Meta. Modelo de marketing vai pelo endpoint /marketing_messages (a Meta encerra marketing
 * pela Cloud API em 13/10/2027); o resto vai por /messages. O corpo é o mesmo.
 */
export async function enviarWhatsApp(
  para: string,
  envio: { texto: string } | { modelo: string; idioma: string; parametros: string[]; marketing: boolean },
): Promise<ResultadoEnvio> {
  if (!whatsappLigado()) {
    return {
      ok: false,
      erro: "O WhatsApp ainda não está ligado: falta configurar a conta da Meta (Configurações → WhatsApp).",
    };
  }
  const rota = "modelo" in envio && envio.marketing ? "marketing_messages" : "messages";
  const corpo = corpoEnvio(para, envio);
  try {
    const r = await fetch(`${base()}/${rota}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(15000),
    });
    const json = (await r.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { code?: number; message?: string; error_data?: { details?: string } };
    };
    const id = json.messages?.[0]?.id;
    if (r.ok && id) return { ok: true, waId: id };
    return {
      ok: false,
      erro: explicarErroMeta(json.error?.code, json.error?.error_data?.details ?? json.error?.message),
    };
  } catch {
    return { ok: false, erro: "Não deu para falar com a Meta agora. Tente de novo em instantes." };
  }
}
