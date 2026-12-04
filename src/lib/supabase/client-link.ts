"use client";

import { createClient } from "@supabase/supabase-js";

/**
 * Cliente só para PEDIR o link de login por e-mail.
 *
 * O cliente normal (@supabase/ssr) usa o fluxo PKCE: o link só funciona no mesmo navegador que o pediu.
 * No celular isso falha muito (pede no Safari, toca no link dentro do app do Gmail, que abre em outro
 * navegador; ou pede no app instalado na tela inicial e o link abre no Safari). Com o fluxo "implicit"
 * o link traz a sessão no próprio endereço (#access_token=…) e funciona em qualquer navegador.
 * A sessão é gravada depois, em /auth/entrar, pelo cliente normal (cookies que o servidor lê).
 */
export function criarClienteLink() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
