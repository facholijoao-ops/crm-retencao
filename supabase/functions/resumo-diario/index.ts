// Edge Function: envia o resumo diário de tarefas por e-mail (Resend).
// Chamada pelo pg_cron às 6h10 (Brasília), depois da régua. Variáveis (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY   chave do Resend (obrigatória para enviar)
//   EMAIL_REMETENTE  ex.: "CRM Retenção <avisos@suaempresa.com.br>" (padrão: endereço de teste do Resend)
//   APP_URL          endereço do app (padrão: https://crm-retencao-one.vercel.app)
//   EMAIL_TESTE      opcional: manda tudo para este endereço, sem registrar o envio (para testar sem domínio)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
// Quem chama precisa mandar o cabeçalho x-token com a senha guardada no Vault (o cron já manda).
import { createClient } from "npm:@supabase/supabase-js@2";

import { montarEmail, type Destinatario } from "./email.ts";

const LOTE = 100; // limite do envio em lote do Resend

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resposta({ erro: "use POST" }, 405);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: token } = await supabase.rpc("token_resumo_diario");
  if (!token || req.headers.get("x-token") !== token) return resposta({ erro: "não autorizado" }, 401);

  const chave = Deno.env.get("RESEND_API_KEY");
  if (!chave) return resposta({ enviados: 0, aviso: "RESEND_API_KEY não configurada" });
  const remetente = Deno.env.get("EMAIL_REMETENTE") || "CRM Retenção <onboarding@resend.dev>";
  const appUrl = (Deno.env.get("APP_URL") || "https://crm-retencao-one.vercel.app").replace(/\/$/, "");
  const teste = Deno.env.get("EMAIL_TESTE") || "";

  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  const { data, error } = await supabase.rpc("resumo_diario", { p_data: hoje });
  if (error) return resposta({ erro: "falha ao ler o resumo", detalhe: error.message }, 500);
  const lista = (data ?? []) as Destinatario[];

  let enviados = 0;
  const falhas: string[] = [];
  for (let i = 0; i < lista.length; i += LOTE) {
    let lote = lista.slice(i, i + LOTE);

    // reserva o envio antes de mandar: duas chamadas ao mesmo tempo não duplicam e-mail
    if (!teste) {
      const { data: reservados, error: e } = await supabase
        .from("emails_resumo")
        .upsert(
          lote.map((d) => ({ data_ref: hoje, usuario_id: d.usuario_id, email: d.email })),
          { onConflict: "data_ref,usuario_id", ignoreDuplicates: true },
        )
        .select("usuario_id");
      if (e) return resposta({ erro: "falha ao registrar envio", detalhe: e.message }, 500);
      const ok = new Set((reservados ?? []).map((r) => r.usuario_id));
      lote = lote.filter((d) => ok.has(d.usuario_id));
    }
    if (!lote.length) continue;

    const emails = lote.map((d) => {
      const m = montarEmail(d, appUrl, hoje);
      return {
        from: remetente,
        to: [teste || d.email],
        subject: teste ? `[teste · ${d.email}] ${m.assunto}` : m.assunto,
        html: m.html,
        text: m.texto,
      };
    });

    const r = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
      body: JSON.stringify(emails),
    });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) {
      falhas.push(`${r.status}: ${corpo?.message ?? "erro no Resend"}`);
      // libera a reserva para tentar de novo
      if (!teste) {
        await supabase
          .from("emails_resumo")
          .delete()
          .eq("data_ref", hoje)
          .in(
            "usuario_id",
            lote.map((d) => d.usuario_id),
          );
      }
      continue;
    }
    enviados += lote.length;
    if (!teste) {
      const ids: { id: string }[] = corpo?.data ?? [];
      await Promise.all(
        lote.map((d, k) =>
          ids[k]?.id
            ? supabase
                .from("emails_resumo")
                .update({ resend_id: ids[k].id })
                .eq("data_ref", hoje)
                .eq("usuario_id", d.usuario_id)
            : null,
        ),
      );
    }
  }

  return resposta(
    { data: hoje, destinatarios: lista.length, enviados, falhas, modo_teste: Boolean(teste) },
    falhas.length ? 502 : 200,
  );
});
