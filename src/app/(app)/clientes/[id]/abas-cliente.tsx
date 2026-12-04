"use client";

import { useState } from "react";
import { MapPin, MessageCircle, MessageSquare, Package, Phone } from "lucide-react";

import type { ResultadoContato, TipoContato } from "@/lib/database.types";
import {
  capitalizar,
  formatarData,
  formatarDataHora,
  formatarMoeda,
  formatarTelefone,
  ROTULO_CONTATO,
  ROTULO_RESULTADO,
} from "@/lib/formato";
import { cn } from "@/lib/utils";

import { ReatribuirVendedor } from "./reatribuir-vendedor";

export type EventoLinha =
  | {
      tipo: "contato";
      id: string;
      quando: string;
      canal: TipoContato;
      pessoa: string;
      resultado: ResultadoContato | null;
      observacao: string | null;
    }
  | { tipo: "compra"; id: string; quando: string; valor: number };

type Props = {
  eventos: EventoLinha[];
  compras: { id: string; data: string; valor: number }[];
  detalhes: {
    codigo: string;
    telefone: string | null;
    cidade: string;
    cultura: string | null;
    regiao: string;
    vendedor: string | null;
  };
  reatribuir: React.ComponentProps<typeof ReatribuirVendedor> | null;
};

const ICONE_CANAL = {
  ligacao: Phone,
  whatsapp: MessageCircle,
  visita: MapPin,
} as const;

export function AbasCliente({ eventos, compras, detalhes, reatribuir }: Props) {
  const [aba, setAba] = useState<"linha" | "compras" | "detalhes">("linha");
  const [filtro, setFiltro] = useState<"tudo" | "contato" | "compra">("tudo");
  const visiveis = eventos.filter((e) => filtro === "tudo" || e.tipo === filtro).slice(0, 60);

  const porAno = new Map<string, { total: number; qtd: number }>();
  for (const c of compras) {
    const ano = c.data.slice(0, 4);
    const v = porAno.get(ano) ?? { total: 0, qtd: 0 };
    v.total += c.valor;
    v.qtd += 1;
    porAno.set(ano, v);
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-6 overflow-x-auto border-b" role="tablist">
        {(
          [
            ["linha", "Linha do tempo"],
            ["compras", "Compras"],
            ["detalhes", "Detalhes"],
          ] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            role="tab"
            aria-selected={aba === valor}
            onClick={() => setAba(valor)}
            className={cn(
              "-mb-px border-b-2 px-1 pb-2.5 text-[0.95rem] whitespace-nowrap",
              aba === valor ? "border-primary font-semibold" : "text-muted-foreground border-transparent",
            )}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba === "linha" && (
        <div className="space-y-4">
          <div className="flex gap-2">
            {(
              [
                ["tudo", "Tudo", null],
                ["contato", "Contatos", MessageSquare],
                ["compra", "Compras", Package],
              ] as const
            ).map(([valor, rotulo, Icone]) => (
              <button
                key={valor}
                onClick={() => setFiltro(valor)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm",
                  filtro === valor ? "bg-foreground text-background" : "bg-muted text-foreground/80",
                )}
              >
                {Icone && <Icone className="size-4" />}
                {rotulo}
              </button>
            ))}
          </div>

          {visiveis.length === 0 ? (
            <Vazio
              icone={filtro === "compra" ? <Package /> : <MessageSquare />}
              titulo={filtro === "compra" ? "Nenhuma compra registrada" : "Nenhum contato registrado"}
              texto={
                filtro === "compra"
                  ? "Ainda não há compras deste cliente."
                  : "Os contatos registrados pela equipe aparecem aqui."
              }
            />
          ) : (
            <ol className="relative space-y-3 before:absolute before:top-2 before:bottom-2 before:left-[1.1rem] before:w-px before:bg-border">
              {visiveis.map((e) => (
                <li key={`${e.tipo}-${e.id}`} className="relative flex gap-3">
                  <span
                    className={cn(
                      "z-10 flex size-9 shrink-0 items-center justify-center rounded-full",
                      e.tipo === "contato" ? "bg-sucesso-suave text-sucesso" : "bg-muted text-foreground/70",
                    )}
                  >
                    {e.tipo === "contato" ? <MessageSquare className="size-4" /> : <Package className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-muted-foreground mb-1 text-xs">
                      {e.tipo === "contato" ? formatarDataHora(e.quando) : formatarData(e.quando)}
                    </div>
                    {e.tipo === "contato" ? <CartaoContato e={e} /> : <CartaoCompra valor={e.valor} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {aba === "compras" &&
        (compras.length === 0 ? (
          <Vazio icone={<Package />} titulo="Nenhuma compra registrada" texto="Ainda não há compras deste cliente." />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[...porAno.entries()].map(([ano, v]) => (
                <div key={ano} className="bg-card rounded-xl border px-4 py-3">
                  <div className="text-muted-foreground text-xs">
                    {ano} · {v.qtd} {v.qtd === 1 ? "compra" : "compras"}
                  </div>
                  <div className="text-lg font-bold tabular-nums">{formatarMoeda(v.total)}</div>
                </div>
              ))}
            </div>
            <ul className="bg-card divide-y rounded-xl border text-sm">
              {compras.map((c) => (
                <li key={c.id} className="flex justify-between px-4 py-2.5">
                  <span className="tabular-nums">{formatarData(c.data)}</span>
                  <span className="font-medium tabular-nums">{formatarMoeda(c.valor)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}

      {aba === "detalhes" && (
        <div className="bg-card space-y-4 rounded-xl border p-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
            <Dado rotulo="Código no ERP">{detalhes.codigo}</Dado>
            <Dado rotulo="Telefone">{formatarTelefone(detalhes.telefone)}</Dado>
            <Dado rotulo="Município">{detalhes.cidade || "—"}</Dado>
            <Dado rotulo="Safra principal">{capitalizar(detalhes.cultura) || "—"}</Dado>
            <Dado rotulo="Região">{detalhes.regiao}</Dado>
            <Dado rotulo="Representante">{detalhes.vendedor ?? "Sem representante"}</Dado>
          </dl>
          {reatribuir && (
            <div className="border-t pt-4">
              <ReatribuirVendedor {...reatribuir} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CartaoContato({ e }: { e: Extract<EventoLinha, { tipo: "contato" }> }) {
  const Icone = ICONE_CANAL[e.canal];
  return (
    <div className="bg-card rounded-xl border p-3.5">
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold">
          {e.resultado === "sem_resposta" ? "Tentativa de contato" : "Contato realizado"}
        </span>
        <span className="bg-sucesso-suave text-sucesso inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium">
          <Icone className="size-3.5" />
          {ROTULO_CONTATO[e.canal]}
        </span>
      </div>
      <div className="text-muted-foreground mt-1 text-sm">
        {e.pessoa}
        {e.resultado && ` · Resultado: ${ROTULO_RESULTADO[e.resultado]}`}
      </div>
      {e.observacao && <p className="mt-1 text-sm">{e.observacao}</p>}
    </div>
  );
}

function CartaoCompra({ valor }: { valor: number }) {
  return (
    <div className="bg-card flex items-center justify-between rounded-xl border p-3.5">
      <span className="font-semibold">Compra registrada</span>
      <span className="font-medium tabular-nums">{formatarMoeda(valor)}</span>
    </div>
  );
}

function Vazio({ icone, titulo, texto }: { icone: React.ReactNode; titulo: string; texto: string }) {
  return (
    <div className="bg-muted/60 flex items-center gap-3 rounded-xl border p-4">
      <span className="text-muted-foreground [&_svg]:size-6">{icone}</span>
      <div>
        <div className="font-semibold">{titulo}</div>
        <div className="text-muted-foreground text-sm">{texto}</div>
      </div>
    </div>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
