"use client";

import { useEffect } from "react";

import { criarClienteNavegador } from "@/lib/supabase/client";

// O link do e-mail (fluxo implicit) chega aqui com a sessão depois do "#", que o servidor não enxerga.
// Lê o trecho, grava a sessão nos cookies e vai para o início. Funciona em qualquer navegador.
export function EntrarComLink() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    // Tira os tokens da barra de endereço/histórico antes de qualquer outra coisa
    window.history.replaceState(null, "", window.location.pathname);

    if (!accessToken || !refreshToken) {
      window.location.replace("/login?erro=link");
      return;
    }
    criarClienteNavegador()
      .auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(({ error }) => window.location.replace(error ? "/login?erro=link" : "/"));
  }, []);

  return <p className="text-muted-foreground text-sm">Entrando…</p>;
}
