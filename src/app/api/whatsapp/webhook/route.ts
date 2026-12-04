import { NextResponse, type NextRequest } from "next/server";

import { criarClienteAdmin } from "@/lib/supabase/admin";
import { lerAviso } from "@/lib/whatsapp";
import { assinaturaValida } from "@/lib/whatsapp-assinatura";

/**
 * Webhook da Meta (WhatsApp Cloud API).
 * GET: a Meta confere a URL com o WHATSAPP_VERIFY_TOKEN.
 * POST: mensagens que chegaram e status das que saíram. Só aceita aviso assinado com o App Secret.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const esperado = process.env.WHATSAPP_VERIFY_TOKEN;
  if (esperado && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === esperado) {
    return new NextResponse(q.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
  }
  return new NextResponse("Proibido", { status: 403 });
}

export async function POST(request: NextRequest) {
  const corpo = await request.text();
  const segredo = process.env.WHATSAPP_APP_SECRET ?? "";
  if (!assinaturaValida(corpo, request.headers.get("x-hub-signature-256"), segredo)) {
    return new NextResponse("Assinatura inválida", { status: 401 });
  }
  let json: unknown;
  try {
    json = JSON.parse(corpo);
  } catch {
    return new NextResponse("JSON inválido", { status: 400 });
  }

  const supabase = criarClienteAdmin();
  const falhas: string[] = [];
  for (const e of lerAviso(json)) {
    const { error } =
      e.tipo === "mensagem"
        ? await supabase.rpc("whatsapp_registrar_entrada", {
            p_telefone: e.de,
            p_wa_id: e.waId,
            p_texto: e.texto,
            p_tipo: e.formato,
            p_nome: e.nome,
            p_quando: e.quando,
          })
        : await supabase.rpc("whatsapp_atualizar_status", { p_wa_id: e.waId, p_status: e.status, p_erro: e.erro });
    if (error) falhas.push(error.message);
  }
  if (falhas.length) {
    console.error("webhook whatsapp:", falhas.join(" | "));
    // 500 faz a Meta tentar de novo mais tarde; a gravação ignora repetidos
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
