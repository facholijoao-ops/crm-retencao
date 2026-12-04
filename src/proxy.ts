import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Renova a sessão do Supabase a cada requisição e manda quem não está logado para /login.
// A proteção dos dados é a RLS no banco; isto aqui só evita mostrar telas vazias.
const PUBLICAS = [
  "/login",
  "/sem-acesso",
  "/manifest.webmanifest",
  "/auth",
  "/sw.js",
  "/offline.html",
  // a Meta chama sem login; a rota confere a assinatura de cada aviso
  "/api/whatsapp/webhook",
];

export async function proxy(request: NextRequest) {
  // Link do e-mail que caiu na raiz do site (Site URL do Supabase): manda para a rota que faz o login
  const { searchParams, pathname } = request.nextUrl;
  if (pathname === "/" && (searchParams.has("code") || searchParams.has("token_hash"))) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/auth/confirmar";
    return NextResponse.redirect(destino);
  }

  let response = NextResponse.next({ request });

  const endereco = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!endereco || !chave) {
    // Sem isto a tela mostra só "Internal Server Error", sem dizer o que falta
    return new NextResponse(
      "Configuração incompleta: faltam NEXT_PUBLIC_SUPABASE_URL e/ou NEXT_PUBLIC_SUPABASE_ANON_KEY nas variáveis de ambiente. Cadastre na Vercel e faça Redeploy.",
      { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  const supabase = createServerClient(endereco, chave, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(lista) {
        for (const { name, value } of lista) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of lista) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims valida o JWT (não confia só no cookie)
  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims?.sub);
  const caminho = request.nextUrl.pathname;
  const publica = PUBLICAS.some((p) => caminho === p || caminho.startsWith(`${p}/`));

  if (!logado && !publica) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (logado && caminho === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
