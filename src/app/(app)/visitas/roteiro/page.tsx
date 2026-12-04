import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { formatarData, hojeBr, somarDias } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { Roteiro } from "./roteiro";

export const metadata: Metadata = { title: "Roteiro do dia" };

export default async function PaginaRoteiro({ searchParams }: PageProps<"/visitas/roteiro">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const hoje = hojeBr();
  const amanha = somarDias(hoje, 1);
  const dia = sp.dia === "amanha" ? amanha : hoje;
  const supabase = await criarClienteServidor();

  const { data: visitas } = await supabase
    .from("visitas")
    .select("id, cliente_id, tipo, status")
    .eq("usuario_id", usuario.id)
    .eq("planejada_para", dia)
    .in("status", ["planejada", "em_andamento"]);
  const ids = [...new Set((visitas ?? []).map((v) => v.cliente_id))];
  const { data: clientes } = ids.length
    ? await supabase.from("clientes").select("id, nome, cidade, uf, telefone, latitude, longitude").in("id", ids)
    : { data: [] };

  const paradas = (clientes ?? []).map((c) => ({
    id: c.id,
    nome: c.nome,
    cidade: [c.cidade, c.uf].filter(Boolean).join(" – "),
    telefone: c.telefone,
    lat: c.latitude === null ? null : Number(c.latitude),
    lng: c.longitude === null ? null : Number(c.longitude),
    tecnica: (visitas ?? []).some((v) => v.cliente_id === c.id && v.tipo === "tecnica"),
  }));

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        titulo="Roteiro do dia"
        subtitulo="As visitas planejadas na ordem do menor caminho, saindo de onde você está."
        voltar="/visitas"
      />
      <div className="flex gap-2" role="tablist" aria-label="Dia">
        {[
          ["hoje", hoje, `Hoje · ${formatarData(hoje).slice(0, 5)}`],
          ["amanha", amanha, `Amanhã · ${formatarData(amanha).slice(0, 5)}`],
        ].map(([chave, d, rotulo]) => (
          <Link
            key={chave}
            role="tab"
            aria-selected={dia === d}
            href={chave === "hoje" ? "/visitas/roteiro" : "/visitas/roteiro?dia=amanha"}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              dia === d ? "border-primary bg-accent text-accent-foreground font-medium" : "bg-card hover:bg-muted",
            )}
          >
            {rotulo}
          </Link>
        ))}
      </div>
      <Roteiro paradas={paradas} key={dia} />
    </div>
  );
}
