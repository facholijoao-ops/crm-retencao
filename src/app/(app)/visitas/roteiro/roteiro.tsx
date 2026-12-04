"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Crosshair, Loader2, MapPinOff, Navigation, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { pegarPosicao } from "@/lib/fila-visitas";
import { linkLigar } from "@/lib/formato";
import { distanciaKm, distanciaRota, linkGoogleMaps, linkWaze, otimizarRota, type Ponto } from "@/lib/visitas";

type Parada = {
  id: string;
  nome: string;
  cidade: string;
  telefone: string | null;
  lat: number | null;
  lng: number | null;
  tecnica: boolean;
};

const km = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 10 ? 1 : 0 })} km`;

export function Roteiro({ paradas }: { paradas: Parada[] }) {
  const [origem, setOrigem] = useState<Ponto | null>(null);
  const [buscando, setBuscando] = useState(true);
  const [semGps, setSemGps] = useState(false);

  async function localizar() {
    setBuscando(true);
    const p = await pegarPosicao();
    setBuscando(false);
    setSemGps(!p);
    if (p) setOrigem({ lat: p.lat, lng: p.lng });
  }

  useEffect(() => {
    pegarPosicao().then((p) => {
      setBuscando(false);
      setSemGps(!p);
      if (p) setOrigem({ lat: p.lat, lng: p.lng });
    });
  }, []);

  const comPonto = useMemo(
    () => paradas.filter((p): p is Parada & Ponto => p.lat !== null && p.lng !== null),
    [paradas],
  );
  const semPonto = paradas.filter((p) => p.lat === null || p.lng === null);
  const ordem = useMemo(() => otimizarRota(comPonto, origem), [comPonto, origem]);
  const total = distanciaRota(origem, ordem);
  const google = linkGoogleMaps(ordem, origem);

  if (!paradas.length)
    return (
      <div className="bg-card text-muted-foreground rounded-xl border p-5 text-sm">
        Nenhuma visita planejada para este dia.{" "}
        <Link href="/visitas" className="text-primary font-medium">
          Planejar visitas
        </Link>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="bg-card flex flex-wrap items-center gap-3 rounded-xl border p-4">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <div className="text-muted-foreground text-xs">
            {origem ? "Saindo de onde você está" : buscando ? "Pegando sua localização…" : "Sem sua localização"}
          </div>
          <div className="text-lg font-semibold">
            {ordem.length} parada{ordem.length === 1 ? "" : "s"} · {km(total)} em linha reta
          </div>
          <div className="text-muted-foreground text-xs">Pela estrada costuma dar de 20% a 40% a mais.</div>
        </div>
        {google && (
          <Button asChild size="lg" className="h-11 w-full sm:w-auto">
            <a href={google} target="_blank" rel="noopener noreferrer">
              <Navigation /> Abrir no Google Maps
            </a>
          </Button>
        )}
        {semGps && !buscando && (
          <Button variant="outline" size="sm" onClick={localizar}>
            <Crosshair /> Tentar GPS de novo
          </Button>
        )}
        {buscando && <Loader2 className="text-muted-foreground size-5 animate-spin" />}
      </div>
      {ordem.length > 10 && (
        <p className="text-muted-foreground text-xs">
          O Google Maps abre até 10 paradas pelo link; as demais aparecem abaixo para seguir pelo Waze.
        </p>
      )}

      <ol className="bg-card divide-y rounded-xl border">
        {ordem.map((p, i) => {
          const anterior = i === 0 ? origem : ordem[i - 1];
          const ligar = linkLigar(p.telefone);
          return (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <span className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/clientes/${p.id}`} className="block truncate font-medium hover:underline">
                  {p.nome}
                </Link>
                <div className="text-muted-foreground text-xs">
                  {p.cidade || "—"}
                  {anterior && ` · ${km(distanciaKm(anterior, p))} ${i === 0 ? "daqui" : "da anterior"}`}
                  {p.tecnica && " · técnica"}
                </div>
              </div>
              {ligar && (
                <Button asChild variant="ghost" size="sm" aria-label={`Ligar para ${p.nome}`}>
                  <a href={ligar}>
                    <Phone />
                  </a>
                </Button>
              )}
              <Button asChild variant="outline" size="sm">
                <a href={linkWaze(p)} target="_blank" rel="noopener noreferrer">
                  Waze
                </a>
              </Button>
            </li>
          );
        })}
      </ol>

      {semPonto.length > 0 && (
        <section className="bg-card rounded-xl border">
          <h2 className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-semibold">
            <MapPinOff className="text-muted-foreground size-4" /> Sem localização (fora do roteiro)
          </h2>
          <ul className="divide-y">
            {semPonto.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Link href={`/clientes/${p.id}`} className="flex-1 truncate hover:underline">
                  {p.nome}
                </Link>
                <span className="text-muted-foreground text-xs">{p.cidade || "—"}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground border-t px-4 py-2 text-xs">
            A localização entra sozinha no primeiro check-in na fazenda, ou pode ser marcada na ficha do cliente.
          </p>
        </section>
      )}
    </div>
  );
}
