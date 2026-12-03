import { AppShell } from "@/components/app-shell";
import { ROTULO_PERFIL } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const usuario = await usuarioAtual();
  let descricao = ROTULO_PERFIL[usuario.perfil];
  if (usuario.regiao_id) {
    const supabase = await criarClienteServidor();
    const { data } = await supabase.from("regioes").select("nome").eq("id", usuario.regiao_id).maybeSingle();
    if (data) descricao += ` · ${data.nome}`;
  }
  return (
    <AppShell perfil={usuario.perfil} nome={usuario.nome} descricao={descricao}>
      {children}
    </AppShell>
  );
}
