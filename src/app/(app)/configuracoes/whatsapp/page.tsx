import type { Metadata } from "next";
import { headers } from "next/headers";
import { CheckCircle2, CircleAlert } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exigirPerfil } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { faltandoWhatsApp } from "@/lib/whatsapp-api";

import { FormModelo } from "./form-modelo";

export const metadata: Metadata = { title: "WhatsApp" };

export default async function PaginaConfigWhatsApp() {
  await exigirPerfil("gerencia");
  const supabase = await criarClienteServidor();
  const [{ data: modelos }, cab] = await Promise.all([
    supabase.from("modelos_whatsapp").select("*").order("rotulo"),
    headers(),
  ]);
  const host = cab.get("x-forwarded-host") ?? cab.get("host") ?? "seu-endereco";
  const webhook = `https://${host}/api/whatsapp/webhook`;
  const faltando = faltandoWhatsApp();

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="WhatsApp"
        voltar="/configuracoes"
        subtitulo="Número oficial da empresa pela API da Meta (Cloud API). As chaves ficam só nas variáveis de ambiente da Vercel."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {faltando.length ? (
              <CircleAlert className="text-alerta size-5" />
            ) : (
              <CheckCircle2 className="text-sucesso size-5" />
            )}
            {faltando.length ? "Ainda não ligado" : "Ligado à Meta"}
          </CardTitle>
          <CardDescription>
            {faltando.length
              ? `Faltam na Vercel: ${faltando.join(", ")}.`
              : "Envio e recebimento funcionando. Confira o webhook na Meta se as mensagens não chegarem."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              No <strong>Meta Business</strong> (business.facebook.com), crie um app do tipo Empresa com o produto
              WhatsApp e cadastre o número da empresa (precisa ser um número que não esteja no WhatsApp do celular).
            </li>
            <li>
              Crie um <strong>usuário do sistema</strong> com permissão no app e gere um token permanente com as
              permissões whatsapp_business_messaging e whatsapp_business_management.
            </li>
            <li>
              Na Vercel (Settings → Environment Variables), cadastre: <code>WHATSAPP_TOKEN</code> (o token),{" "}
              <code>WHATSAPP_PHONE_NUMBER_ID</code> (id do número, na tela da API do WhatsApp),{" "}
              <code>WHATSAPP_APP_SECRET</code> (App Secret, em Configurações do app → Básico) e{" "}
              <code>WHATSAPP_VERIFY_TOKEN</code> (uma senha que você inventa). Também precisa de{" "}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> para gravar as mensagens que chegam. Depois faça Redeploy.
            </li>
            <li>
              Na Meta, em WhatsApp → Configuração → Webhook, cole a URL{" "}
              <code className="bg-muted rounded px-1 break-all">{webhook}</code>, a mesma senha do{" "}
              <code>WHATSAPP_VERIFY_TOKEN</code> e assine o campo <strong>messages</strong>.
            </li>
            <li>
              Crie na Meta os modelos abaixo (mesmo nome, idioma e texto). Quando a Meta aprovar, ligue o modelo aqui.
              Modelo de marketing sai pelo endpoint de Marketing Messages da Meta; aceite os termos dele na conta.
            </li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Modelos de mensagem</CardTitle>
          <CardDescription>
            Fora da janela de 24 h depois da última mensagem do cliente, a Meta só deixa mandar modelo aprovado. A régua
            sugere o modelo ligado de cada finalidade (recompra para cliente em risco, oferta de safra para janela de
            compra) e o representante aprova antes de sair.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(modelos ?? []).map((m) => (
            <FormModelo key={m.id} modelo={m} />
          ))}
          <FormModelo modelo={null} />
        </CardContent>
      </Card>
    </div>
  );
}
