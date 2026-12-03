import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exigirPerfil } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { FormNovoUsuario, FormRegiao, LinhaUsuario } from "./formularios";

export const metadata: Metadata = { title: "Configurações" };

export default async function PaginaConfiguracoes() {
  const eu = await exigirPerfil("gerencia");
  const supabase = await criarClienteServidor();
  const [{ data: usuarios }, { data: regioes }] = await Promise.all([
    supabase.from("usuarios").select("*").order("ativo", { ascending: false }).order("nome"),
    supabase.from("regioes").select("*").order("nome"),
  ]);
  const listaRegioes = (regioes ?? []).map((r) => ({ id: r.id, nome: r.nome }));
  const pessoas = usuarios ?? [];

  return (
    <div className="space-y-5">
      <PageHeader titulo="Configurações" subtitulo="Regiões, chefes, gerentes responsáveis e usuários do CRM." />

      <Card>
        <CardHeader>
          <CardTitle>Regiões</CardTitle>
          <CardDescription>
            O chefe recebe as tarefas escaladas da região. O gerente responsável recebe as que escalam para a gerência.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(regioes ?? []).map((r) => (
            <FormRegiao
              key={r.id}
              regiao={r}
              chefes={pessoas.filter((p) => p.perfil === "chefe" && p.regiao_id === r.id && p.ativo)}
              gerentes={pessoas.filter((p) => p.perfil === "gerencia" && p.ativo)}
            />
          ))}
          <FormRegiao regiao={null} chefes={[]} gerentes={pessoas.filter((p) => p.perfil === "gerencia" && p.ativo)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Usuários</CardTitle>
          <CardDescription>
            O usuário entra com o e-mail e um código de 6 dígitos. Desativar tira o acesso sem apagar o histórico.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormNovoUsuario regioes={listaRegioes} />
          <div className="divide-y rounded-lg border">
            {pessoas.map((u) => (
              <LinhaUsuario key={u.id} usuario={u} regioes={listaRegioes} souEu={u.id === eu.id} />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
