// Só no servidor (usa node:crypto): assinatura dos avisos que a Meta manda ao webhook.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Confere a assinatura X-Hub-Signature-256 que a Meta manda em cada aviso (HMAC-SHA256 do corpo com o App Secret). */
export function assinaturaValida(corpo: string, cabecalho: string | null, segredo: string): boolean {
  if (!cabecalho?.startsWith("sha256=") || !segredo) return false;
  const esperado = createHmac("sha256", segredo).update(corpo, "utf8").digest();
  const recebido = Buffer.from(cabecalho.slice(7), "hex");
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}
