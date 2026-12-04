import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { hojeBr } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { diasDaSemana } from "@/lib/visitas";

import { MapaClientes } from "./mapa-clientes";

export const metadata: Metadata = { title: "Mapa" };

export default async function PaginaMapa({ searchParams }: PageProps<"/visitas/mapa">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const semana = sp.semana === "passada" ? -1 : 0;
  const dias = diasDaSemana(hojeBr(), semana);
  const supabase = await criarClienteServidor();

  let clientesQ = supabase
    .from("clientes")
    .select("id, nome, cidade, uf, status, vendedor_id, regiao_id, latitude, longitude")
    .order("nome")
    .limit(20000);
  if (usuario.perfil === "vendedor") clientesQ = clientesQ.eq("vendedor_id", usuario.id);

  const [{ data: clientes }, { data: visitas }, { data: pessoas }, { data: regioes }] = await Promise.all([
    clientesQ,
    supabase
      .from("visitas")
      .select(
        "id, cliente_id, usuario_id, tipo, status, checkin_em, checkout_em, checkin_lat, checkin_lng, planejada_para",
      )
      .gte("planejada_para", dias[0])
      .lte("planejada_para", dias[6])
      .in("status", ["realizada", "em_andamento"])
      .limit(5000),
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
    supabase.from("regioes").select("id, nome").order("nome"),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        titulo="Mapa"
        subtitulo="Clientes pela situação na carteira e quem visitou quem na semana."
        voltar="/visitas"
      />
      <MapaClientes
        perfil={usuario.perfil}
        semana={semana}
        clientes={(clientes ?? []).map((c) => ({
          id: c.id,
          nome: c.nome,
          cidade: [c.cidade, c.uf].filter(Boolean).join(" – "),
          status: c.status,
          vendedor_id: c.vendedor_id,
          regiao_id: c.regiao_id,
          lat: c.latitude === null ? null : Number(c.latitude),
          lng: c.longitude === null ? null : Number(c.longitude),
        }))}
        visitas={(visitas ?? []).map((v) => ({
          id: v.id,
          cliente_id: v.cliente_id,
          usuario_id: v.usuario_id,
          tipo: v.tipo,
          status: v.status,
          checkin_em: v.checkin_em,
          checkout_em: v.checkout_em,
          lat: v.checkin_lat === null ? null : Number(v.checkin_lat),
          lng: v.checkin_lng === null ? null : Number(v.checkin_lng),
        }))}
        vendedores={(pessoas ?? [])
          .filter((p) => p.perfil === "vendedor" || p.perfil === "chefe")
          .map((p) => ({ id: p.id, nome: p.nome, regiao_id: p.regiao_id, perfil: p.perfil }))}
        regioes={usuario.perfil === "gerencia" ? (regioes ?? []) : []}
      />
    </div>
  );
}
