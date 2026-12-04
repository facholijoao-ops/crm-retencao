import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { criarClienteServidor } from "@/lib/supabase/server";

// Destino do link do e-mail de login. Enquanto o e-mail do Supabase não puder ser personalizado
// (plano grátis sem SMTP próprio), ele manda link em vez do código; esta rota aceita os dois formatos:
// ?code=… (fluxo PKCE, precisa ser aberto no mesmo navegador que pediu), ?token_hash=…&type=…
// e o fluxo implicit (#access_token=…), que é o usado hoje porque funciona em qualquer navegador.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  // Fluxo implicit (o login atual): a sessão vem depois do "#", que não chega ao servidor.
  // O navegador mantém o "#…" no redirecionamento, e /auth/entrar termina o login no próprio navegador.
  if (!code && !tokenHash) {
    return NextResponse.redirect(new URL("/auth/entrar", origin));
  }

  const supabase = await criarClienteServidor();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  return NextResponse.redirect(new URL(ok ? "/" : "/login?erro=link", origin));
}
