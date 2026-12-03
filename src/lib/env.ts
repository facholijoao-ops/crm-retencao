// Variáveis públicas (vão para o navegador). Chaves secretas ficam só em src/lib/supabase/admin.ts.
export function supabaseUrl(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!v) throw new Error("Falta NEXT_PUBLIC_SUPABASE_URL (veja .env.example)");
  return v;
}

export function supabaseAnonKey(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!v) throw new Error("Falta NEXT_PUBLIC_SUPABASE_ANON_KEY (veja .env.example)");
  return v;
}
