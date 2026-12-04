"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Crosshair, Loader2, MapPin, Navigation, Sprout } from "lucide-react";

import { FormPlanejar } from "@/app/(app)/visitas/planejar";
import { salvarLocalizacao } from "@/app/(app)/visitas/acoes";
import { Button } from "@/components/ui/button";
import type { StatusVisita, TipoVisita } from "@/lib/database.types";
import { pegarPosicao } from "@/lib/fila-visitas";
import { formatarData, hojeBr } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { duracao, linkGoogleMaps, linkWaze, ROTULO_STATUS_VISITA } from "@/lib/visitas";

export type VisitaFicha = {
  id: string;
  planejada_para: string;
  status: StatusVisita;
  tipo: TipoVisita;
  pessoa: string;
  checkin_em: string | null;
  checkout_em: string | null;
  anotacao: string | null;
  praga: string | null;
  recomendacao: string | null;
  produto_texto: string | null;
  oportunidade_id: string | null;
  fotos: string[];
};

export function VisitasCliente({
  cliente,
  visitas,
  hoje,
  vendedores,
}: {
  cliente: {
    id: string;
    nome: string;
    cidade: string;
    vendedor_id: string | null;
    lat: number | null;
    lng: number | null;
  };
  visitas: VisitaFicha[];
  hoje: string;
  vendedores?: { id: string; nome: string }[];
}) {
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const ponto = cliente.lat !== null && cliente.lng !== null ? { lat: cliente.lat, lng: cliente.lng } : null;

  function marcarAqui() {
    iniciar(async () => {
      const p = await pegarPosicao();
      if (!p) return setMsg({ ok: false, texto: "Não deu para pegar o GPS do celular." });
      const r = await salvarLocalizacao(cliente.id, p.lat, p.lng);
      setMsg(r ? { ok: r.ok, texto: r.mensagem } : null);
    });
  }

  return (
    <section className="bg-card rounded-xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 md:px-5">
        <MapPin className="text-muted-foreground size-5" />
        <h2 className="flex-1 font-semibold">Visitas</h2>
        <Button asChild size="sm">
          <a href={`/visitas/campo?cliente=${cliente.id}`}>Registrar visita</a>
        </Button>
      </div>

      <div className="space-y-3 px-4 py-3 md:px-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {ponto ? (
            <>
              <span className="text-muted-foreground">
                Localização: {ponto.lat.toFixed(5)}, {ponto.lng.toFixed(5)}
              </span>
              <Button asChild variant="outline" size="sm">
                <a href={linkGoogleMaps([ponto])!} target="_blank" rel="noopener noreferrer">
                  <Navigation /> Google Maps
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={linkWaze(ponto)} target="_blank" rel="noopener noreferrer">
                  Waze
                </a>
              </Button>
            </>
          ) : (
            <span className="text-muted-foreground">
              Sem localização. Entra sozinha no primeiro check-in na fazenda.
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={marcarAqui} disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <Crosshair />}
            {ponto ? "Corrigir com meu GPS" : "Marcar com meu GPS"}
          </Button>
          {msg && <span className={cn("text-xs", msg.ok ? "text-primary" : "text-destructive")}>{msg.texto}</span>}
        </div>
        <FormPlanejar
          compacto
          hoje={hoje}
          clientes={[]}
          vendedores={vendedores}
          clienteFixo={{ id: cliente.id, nome: cliente.nome, cidade: cliente.cidade, vendedor_id: cliente.vendedor_id }}
        />
      </div>

      {visitas.length === 0 ? (
        <p className="text-muted-foreground border-t px-5 py-4 text-sm">Nenhuma visita registrada ainda.</p>
      ) : (
        <ul className="divide-y border-t">
          {visitas.map((v) => (
            <li key={v.id} className="space-y-1 px-4 py-3 md:px-5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">
                  {formatarData(v.checkin_em ? hojeBr(new Date(v.checkin_em)) : v.planejada_para)}
                </span>
                <span className="text-muted-foreground">· {v.pessoa}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-medium",
                    v.status === "realizada"
                      ? "bg-sucesso-suave text-sucesso"
                      : v.status === "cancelada"
                        ? "bg-muted text-muted-foreground"
                        : v.status === "planejada" && v.planejada_para < hoje
                          ? "bg-alerta-suave text-alerta"
                          : "bg-accent text-accent-foreground",
                  )}
                >
                  {v.status === "planejada" && v.planejada_para < hoje ? "Não feita" : ROTULO_STATUS_VISITA[v.status]}
                </span>
                {v.tipo === "tecnica" && (
                  <span className="bg-muted inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs">
                    <Sprout className="size-3" /> Técnica
                  </span>
                )}
                {duracao(v.checkin_em, v.checkout_em) && (
                  <span className="text-muted-foreground text-xs">{duracao(v.checkin_em, v.checkout_em)}</span>
                )}
              </div>
              {v.praga && (
                <p className="text-sm">
                  <span className="text-muted-foreground">Problema:</span> {v.praga}
                  {v.recomendacao && (
                    <>
                      {" "}
                      · <span className="text-muted-foreground">Recomendação:</span> {v.recomendacao}
                    </>
                  )}
                  {v.produto_texto && (
                    <>
                      {" "}
                      · <span className="text-muted-foreground">Produto:</span> {v.produto_texto}
                    </>
                  )}
                </p>
              )}
              {v.anotacao && <p className="text-muted-foreground text-sm">{v.anotacao}</p>}
              {v.fotos.length > 0 && (
                <div className="flex gap-2 pt-1">
                  {v.fotos.map((f, i) => (
                    // eslint-disable-next-line @next/next/no-img-element -- foto guardada no banco (data URL)
                    <img
                      key={i}
                      src={f}
                      alt={`Foto ${i + 1} da visita`}
                      className="size-24 rounded-md border object-cover"
                    />
                  ))}
                </div>
              )}
              {v.tipo === "tecnica" && v.status === "realizada" && (
                <div className="pt-0.5 text-xs">
                  {v.oportunidade_id ? (
                    <Link href={`/oportunidades/${v.oportunidade_id}`} className="text-primary font-medium">
                      Ver oportunidade
                    </Link>
                  ) : (
                    <Link href={`/oportunidades/nova?visita=${v.id}`} className="text-primary font-medium">
                      Criar oportunidade com a recomendação
                    </Link>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
