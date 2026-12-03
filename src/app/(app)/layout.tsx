import { AppShell } from "@/components/app-shell";
import { hojeBr, ROTULO_PERFIL } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const usuario = await usuarioAtual();
  const supabase = await criarClienteServidor();
  let descricao = ROTULO_PERFIL[usuario.perfil];
  const [{ data: regiao }, { count }] = await Promise.all([
    usuario.regiao_id
      ? supabase.from("regioes").select("nome").eq("id", usuario.regiao_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("tarefas")
      .select("id", { count: "exact", head: true })
      .eq("responsavel_id", usuario.id)
      .eq("status", "aberta")
      .lte("prazo", hojeBr()),
  ]);
  if (regiao) descricao += ` · ${regiao.nome}`;
  return (
    <AppShell perfil={usuario.perfil} nome={usuario.nome} descricao={descricao} pendentes={count ?? 0}>
      {children}
    </AppShell>
  );
}
