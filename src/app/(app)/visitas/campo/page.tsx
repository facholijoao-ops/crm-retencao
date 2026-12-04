import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { hojeBr } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { CampoVisitas } from "./campo-visitas";

export const metadata: Metadata = { title: "Registrar visita" };

/**
 * Registro de visita no campo. A página fica guardada no celular (service worker) e o registro
 * vai para uma fila local, então funciona sem sinal e sobe sozinho quando a internet volta.
 */
export default async function PaginaCampo({ searchParams }: PageProps<"/visitas/campo">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const supabase = await criarClienteServidor();
  const hoje = hojeBr();
  let clientesQ = supabase
    .from("clientes")
    .select("id, nome, cidade, uf, latitude, longitude")
    .order("nome")
    .limit(3000);
  if (usuario.perfil === "vendedor") clientesQ = clientesQ.eq("vendedor_id", usuario.id);
  const [{ data: clientes }, { data: planejadas }] = await Promise.all([
    clientesQ,
    supabase
      .from("visitas")
      .select("id, cliente_id, planejada_para, tipo, status, checkin_em")
      .eq("usuario_id", usuario.id)
      .in("status", ["planejada", "em_andamento"])
      .lte("planejada_para", hoje)
      .order("planejada_para"),
  ]);
  const nome = new Map((clientes ?? []).map((c) => [c.id, c]));

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        titulo="Registrar visita"
        subtitulo="Check-in ao chegar, check-out ao sair. Funciona sem internet: sobe sozinho quando o sinal voltar."
        voltar="/visitas"
      />
      <CampoVisitas
        usuarioId={usuario.id}
        hoje={hoje}
        clienteInicial={typeof sp.cliente === "string" ? sp.cliente : null}
        clientes={(clientes ?? []).map((c) => ({
          id: c.id,
          nome: c.nome,
          cidade: [c.cidade, c.uf].filter(Boolean).join(" – "),
        }))}
        planejadas={(planejadas ?? [])
          .filter((p) => nome.has(p.cliente_id))
          .map((p) => ({
            id: p.id,
            cliente_id: p.cliente_id,
            cliente_nome: nome.get(p.cliente_id)!.nome,
            cidade: [nome.get(p.cliente_id)!.cidade, nome.get(p.cliente_id)!.uf].filter(Boolean).join(" – "),
            planejada_para: p.planejada_para,
            tipo: p.tipo,
            atrasada: p.planejada_para < hoje,
          }))}
      />
    </div>
  );
}
