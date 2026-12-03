import "server-only";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { supabaseUrl } from "@/lib/env";

/**
 * Cliente com a service role: IGNORA a RLS. Usar só no servidor, depois de conferir que quem
 * pediu é da gerência, e só para o que a RLS não cobre (criar login em auth.users).
 */
export function criarClienteAdmin() {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY no servidor (veja .env.example)");
  return createClient<Database>(supabaseUrl(), chave, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
