import Link from "next/link";

import type { JanelaChegando } from "@/lib/database.types";
import { capitalizar, formatarData, formatarMoedaCurta } from "@/lib/formato";
import { ROTULO_ETAPA_SAFRA } from "@/lib/safra";
import { cn } from "@/lib/utils";

import { Bloco } from "./painel-geral";

const MOSTRAR = 15;

/** Clientes com janela de compra chegando, ordenados pelo potencial ainda não capturado. */
export function JanelasChegando({
  janelas,
  dias,
  vendedores,
}: {
  janelas: JanelaChegando[];
  dias: number;
  vendedores: Map<string, string>;
}) {
  const ordenadas = [...janelas].sort((a, b) => (b.nao_capturado ?? -1) - (a.nao_capturado ?? -1));
  const naoCapturado = janelas.reduce((s, j) => s + Number(j.nao_capturado ?? 0), 0);
  const potencial = janelas.reduce((s, j) => s + Number(j.potencial ?? 0), 0);
  const comprado = janelas.reduce((s, j) => s + (j.potencial ? Number(j.comprado_12m ?? 0) : 0), 0);
  const em30 = janelas.filter((j) => j.dias <= 30).length;
  const semPotencial = janelas.filter((j) => !j.potencial).length;

  return (
    <Bloco
      titulo="Janelas de compra chegando"
      descricao={`Clientes cuja janela de compra começa nos próximos ${dias} dias, pelo calendário da safra. O maior potencial não capturado vem primeiro.`}
    >
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Clientes com janela" valor={String(janelas.length)} extra={`${em30} nos próximos 30 dias`} />
        <Numero rotulo="Potencial não capturado" valor={formatarMoedaCurta(naoCapturado)} destaque />
        <Numero rotulo="Potencial desses clientes" valor={formatarMoedaCurta(potencial)} />
        <Numero
          rotulo="Share of wallet"
          valor={potencial ? `${Math.round((comprado / potencial) * 100)}%` : "—"}
          extra="compras de 12 meses ÷ potencial"
        />
      </div>

      {janelas.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nenhuma janela de compra nos próximos {dias} dias para clientes com culturas cadastradas.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs">
                  <th className="py-2 pr-3 font-medium">Cliente</th>
                  <th className="py-2 pr-3 font-medium">Janela</th>
                  <th className="py-2 pr-3 font-medium">Começa</th>
                  <th className="py-2 pr-3 font-medium">Representante</th>
                  <th className="py-2 pr-3 font-medium">Share</th>
                  <th className="py-2 text-right font-medium">Não capturado</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {ordenadas.slice(0, MOSTRAR).map((j) => (
                  <tr key={j.cliente_id}>
                    <td className="py-2 pr-3">
                      <Link href={`/clientes/${j.cliente_id}`} className="font-medium hover:underline">
                        {j.nome}
                      </Link>
                      <div className="text-muted-foreground text-xs">
                        {[j.cidade, j.uf].filter(Boolean).join(" – ")}
                      </div>
                    </td>
                    <td className="py-2 pr-3">
                      {ROTULO_ETAPA_SAFRA[j.etapa]} · {capitalizar(j.cultura)}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                      {formatarData(j.inicio)} <Dias dias={j.dias} />
                    </td>
                    <td className="py-2 pr-3">{(j.vendedor_id && vendedores.get(j.vendedor_id)) || "—"}</td>
                    <td className="py-2 pr-3">
                      <BarraShare share={j.share} />
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums">
                      {formatarMoedaCurta(j.nao_capturado)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y md:hidden">
            {ordenadas.slice(0, MOSTRAR).map((j) => (
              <li key={j.cliente_id}>
                <Link href={`/clientes/${j.cliente_id}`} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{j.nome}</div>
                    <div className="text-muted-foreground text-xs">
                      {ROTULO_ETAPA_SAFRA[j.etapa]} · {capitalizar(j.cultura)} · {formatarData(j.inicio)}{" "}
                      <Dias dias={j.dias} />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums">{formatarMoedaCurta(j.nao_capturado)}</div>
                    <div className="text-muted-foreground text-xs tabular-nums">
                      {j.share !== null ? `${Math.round(Number(j.share) * 100)}% share` : "sem potencial"}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <p className="text-muted-foreground mt-3 text-xs">
            {janelas.length > MOSTRAR && `Mostrando ${MOSTRAR} de ${janelas.length}. `}
            {semPotencial > 0 &&
              `${semPotencial} ${semPotencial === 1 ? "cliente está" : "clientes estão"} sem área ou cabeças cadastradas (sem potencial). `}
            A régua cria o recontato automaticamente antes de cada janela.
          </p>
        </>
      )}
    </Bloco>
  );
}

function Numero({
  rotulo,
  valor,
  extra,
  destaque,
}: {
  rotulo: string;
  valor: string;
  extra?: string;
  destaque?: boolean;
}) {
  return (
    <div className={cn("rounded-lg border px-3 py-2.5", destaque && "bg-alerta-suave border-alerta/25")}>
      <div className="text-muted-foreground text-xs">{rotulo}</div>
      <div className="text-xl font-bold tabular-nums">{valor}</div>
      {extra && <div className="text-muted-foreground text-xs">{extra}</div>}
    </div>
  );
}

function Dias({ dias }: { dias: number }) {
  return (
    <span className={cn("text-xs", dias <= 30 ? "text-alerta font-medium" : "text-muted-foreground")}>
      {dias === 0 ? "hoje" : `em ${dias} d`}
    </span>
  );
}

function BarraShare({ share }: { share: number | null }) {
  if (share === null) return <span className="text-muted-foreground text-xs">sem potencial</span>;
  const pct = Math.round(Math.min(1, Number(share)) * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="bg-muted h-1.5 w-20 overflow-hidden rounded-full">
        <div
          className={cn("h-full", pct < 30 ? "bg-alerta" : "bg-primary")}
          style={{ width: `${Math.max(3, pct)}%` }}
        />
      </div>
      <span className="w-9 text-xs tabular-nums">{pct}%</span>
    </div>
  );
}
