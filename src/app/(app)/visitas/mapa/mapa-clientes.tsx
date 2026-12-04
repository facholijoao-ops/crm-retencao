"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Map as LMap, LayerGroup } from "leaflet";
import "leaflet/dist/leaflet.css";

import { NativeSelect } from "@/components/ui/native-select";
import type { Perfil, StatusCliente, StatusVisita, TipoVisita } from "@/lib/database.types";
import { ROTULO_STATUS } from "@/lib/formato";
import { cn } from "@/lib/utils";

type ClienteMapa = {
  id: string;
  nome: string;
  cidade: string;
  status: StatusCliente;
  vendedor_id: string | null;
  regiao_id: string;
  lat: number | null;
  lng: number | null;
};
type VisitaMapa = {
  id: string;
  cliente_id: string;
  usuario_id: string;
  tipo: TipoVisita;
  status: StatusVisita;
  checkin_em: string | null;
  checkout_em: string | null;
  lat: number | null;
  lng: number | null;
};
type Pessoa = { id: string; nome: string; regiao_id: string | null; perfil: Perfil };

const COR_PADRAO: Record<StatusCliente, string> = { ativo: "#2f8a4f", em_risco: "#c98a12", inativo: "#c43c2c" };
const VAR_STATUS: Record<StatusCliente, string> = { ativo: "--sucesso", em_risco: "--alerta", inativo: "--perigo" };

function quando(iso: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));
}

function escapar(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function MapaClientes({
  perfil,
  semana,
  clientes,
  visitas,
  vendedores,
  regioes,
}: {
  perfil: Perfil;
  semana: number;
  clientes: ClienteMapa[];
  visitas: VisitaMapa[];
  vendedores: Pessoa[];
  regioes: { id: string; nome: string }[];
}) {
  const [regiao, setRegiao] = useState("");
  const [vendedor, setVendedor] = useState("");
  const [status, setStatus] = useState<StatusCliente | "">("");
  const [soVisitados, setSoVisitados] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<LMap | null>(null);
  const camada = useRef<LayerGroup | null>(null);
  const [pronto, setPronto] = useState(false);

  const nomePessoa = useMemo(() => new Map(vendedores.map((p) => [p.id, p.nome])), [vendedores]);
  const visitasPorCliente = useMemo(() => {
    const m = new Map<string, VisitaMapa[]>();
    for (const v of visitas) m.set(v.cliente_id, [...(m.get(v.cliente_id) ?? []), v]);
    return m;
  }, [visitas]);

  const filtrados = useMemo(
    () =>
      clientes.filter(
        (c) =>
          (!regiao || c.regiao_id === regiao) &&
          (!status || c.status === status) &&
          (!vendedor ||
            c.vendedor_id === vendedor ||
            (visitasPorCliente.get(c.id) ?? []).some((v) => v.usuario_id === vendedor)) &&
          (!soVisitados || visitasPorCliente.has(c.id)),
      ),
    [clientes, regiao, status, vendedor, soVisitados, visitasPorCliente],
  );
  const noMapa = useMemo(() => filtrados.filter((c) => c.lat !== null && c.lng !== null), [filtrados]);
  const semPonto = filtrados.length - noMapa.length;

  // quem visitou quem: por vendedor, na semana
  const quemVisitou = useMemo(() => {
    const ids = new Set(filtrados.map((c) => c.id));
    const nomeCli = new Map(clientes.map((c) => [c.id, c.nome]));
    const m = new Map<string, { cliente: string; quando: string | null; tipo: TipoVisita; clienteId: string }[]>();
    for (const v of visitas) {
      if (!ids.has(v.cliente_id) || (vendedor && v.usuario_id !== vendedor)) continue;
      m.set(v.usuario_id, [
        ...(m.get(v.usuario_id) ?? []),
        { cliente: nomeCli.get(v.cliente_id) ?? "—", quando: v.checkin_em, tipo: v.tipo, clienteId: v.cliente_id },
      ]);
    }
    return [...m.entries()]
      .map(([id, lista]) => ({
        id,
        nome: nomePessoa.get(id) ?? "—",
        lista: lista.sort((a, b) => ((a.quando ?? "") < (b.quando ?? "") ? -1 : 1)),
      }))
      .sort((a, b) => b.lista.length - a.lista.length);
  }, [filtrados, clientes, visitas, vendedor, nomePessoa]);

  // cria o mapa uma vez (Leaflet só existe no navegador)
  useEffect(() => {
    let vivo = true;
    import("leaflet").then((L) => {
      if (!vivo || !caixa.current || mapa.current) return;
      const m = L.map(caixa.current, { zoomControl: true, attributionControl: true }).setView([-15.8, -50], 5);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(m);
      camada.current = L.layerGroup().addTo(m);
      mapa.current = m;
      setPronto(true);
    });
    return () => {
      vivo = false;
      mapa.current?.remove();
      mapa.current = null;
    };
  }, []);

  // redesenha os pontos quando muda o filtro
  useEffect(() => {
    if (!pronto) return;
    let vivo = true;
    import("leaflet").then((L) => {
      if (!vivo || !mapa.current || !camada.current) return;
      const estilo = getComputedStyle(document.documentElement);
      const cor = (s: StatusCliente) => estilo.getPropertyValue(VAR_STATUS[s]).trim() || COR_PADRAO[s];
      camada.current.clearLayers();
      const pontos: [number, number][] = [];
      for (const c of noMapa) {
        const vs = visitasPorCliente.get(c.id) ?? [];
        const visitado = vs.length > 0;
        const marca = L.circleMarker([c.lat!, c.lng!], {
          radius: visitado ? 9 : 6,
          color: visitado ? "#1d4ed8" : cor(c.status),
          weight: visitado ? 3 : 1.5,
          fillColor: cor(c.status),
          fillOpacity: 0.85,
        });
        const linhasVisita = vs
          .map(
            (v) =>
              `<div>✔ ${escapar(nomePessoa.get(v.usuario_id) ?? "—")} · ${escapar(quando(v.checkin_em))}${v.tipo === "tecnica" ? " · técnica" : ""}${v.status === "em_andamento" ? " · em andamento" : ""}</div>`,
          )
          .join("");
        marca.bindPopup(
          `<div style="min-width:12rem"><a href="/clientes/${c.id}" style="font-weight:600">${escapar(c.nome)}</a>` +
            `<div>${escapar(c.cidade || "—")} · ${ROTULO_STATUS[c.status]}</div>` +
            `<div>Representante: ${escapar((c.vendedor_id && nomePessoa.get(c.vendedor_id)) || "sem representante")}</div>` +
            (linhasVisita ? `<div style="margin-top:4px">${linhasVisita}</div>` : "") +
            `</div>`,
        );
        marca.addTo(camada.current);
        pontos.push([c.lat!, c.lng!]);
      }
      if (pontos.length) mapa.current.fitBounds(pontos, { padding: [24, 24], maxZoom: 11 });
    });
    return () => {
      vivo = false;
    };
  }, [pronto, noMapa, visitasPorCliente, nomePessoa]);

  const vendedoresFiltro = vendedores.filter((p) => p.perfil === "vendedor" && (!regiao || p.regiao_id === regiao));
  const contagem = (s: StatusCliente) => noMapa.filter((c) => c.status === s).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="tablist" aria-label="Semana">
          {[
            [0, "Esta semana", "/visitas/mapa"],
            [-1, "Semana passada", "/visitas/mapa?semana=passada"],
          ].map(([s, r, href]) => (
            <Link
              key={String(s)}
              href={String(href)}
              role="tab"
              aria-selected={semana === s}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm",
                semana === s ? "border-primary bg-accent text-accent-foreground font-medium" : "bg-card hover:bg-muted",
              )}
            >
              {r}
            </Link>
          ))}
        </div>
        {regioes.length > 0 && (
          <NativeSelect
            value={regiao}
            onChange={(e) => {
              setRegiao(e.target.value);
              setVendedor("");
            }}
            className="h-9 w-48"
            aria-label="Região"
          >
            <option value="">Todas as regiões</option>
            {regioes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </NativeSelect>
        )}
        {perfil !== "vendedor" && (
          <NativeSelect
            value={vendedor}
            onChange={(e) => setVendedor(e.target.value)}
            className="h-9 w-48"
            aria-label="Representante"
          >
            <option value="">Todos os representantes</option>
            {vendedoresFiltro.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </NativeSelect>
        )}
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusCliente | "")}
          className="h-9 w-48"
          aria-label="Situação"
        >
          <option value="">Todas as situações</option>
          <option value="ativo">Ativos</option>
          <option value="em_risco">Em risco</option>
          <option value="inativo">Inativos</option>
        </NativeSelect>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={soVisitados}
            onChange={(e) => setSoVisitados(e.target.checked)}
            className="size-4"
          />
          Só visitados na semana
        </label>
      </div>

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {(["ativo", "em_risco", "inativo"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                "size-3 rounded-full",
                s === "ativo" ? "bg-sucesso" : s === "em_risco" ? "bg-alerta" : "bg-perigo",
              )}
            />
            {ROTULO_STATUS[s]} ({contagem(s)})
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3.5 rounded-full border-[3px] border-blue-700" /> Visitado na semana (
          {noMapa.filter((c) => visitasPorCliente.has(c.id)).length})
        </span>
        {semPonto > 0 && <span>· {semPonto} sem localização</span>}
      </div>

      <div
        ref={caixa}
        className="bg-muted relative z-0 h-[60dvh] min-h-80 w-full overflow-hidden rounded-xl border"
        role="region"
        aria-label="Mapa dos clientes"
      />

      <section className="bg-card rounded-xl border">
        <h2 className="border-b px-4 py-3 font-semibold md:px-5">Quem visitou quem</h2>
        {quemVisitou.length === 0 ? (
          <p className="text-muted-foreground px-5 py-4 text-sm">
            Nenhuma visita feita nesse período com esses filtros.
          </p>
        ) : (
          <div className="divide-y">
            {quemVisitou.map((p) => (
              <details key={p.id} className="group px-4 py-2.5 md:px-5" open={quemVisitou.length <= 3}>
                <summary className="flex cursor-pointer items-center gap-2 text-sm">
                  <span className="flex-1 font-medium">{p.nome}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {p.lista.length} visita{p.lista.length === 1 ? "" : "s"}
                  </span>
                </summary>
                <ul className="mt-2 space-y-1 pl-1 text-sm">
                  {p.lista.map((v, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-muted-foreground w-32 shrink-0 text-xs tabular-nums">
                        {quando(v.quando)}
                      </span>
                      <Link href={`/clientes/${v.clienteId}`} className="truncate hover:underline">
                        {v.cliente}
                      </Link>
                      {v.tipo === "tecnica" && <span className="text-muted-foreground text-xs">técnica</span>}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
