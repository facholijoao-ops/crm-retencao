import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Plus } from "lucide-react";

import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { formatarMoedaCurta, formatarNumero } from "@/lib/formato";
import { resumirFunil } from "@/lib/funil";
import { formatarPct } from "@/lib/paineis";
import { usuarioAtual } from "@/lib/sessao";

import { carregarFunil } from "./dados";
import { FiltrosFunil } from "./filtros";
import { Kanban } from "./kanban";

export const metadata: Metadata = { title: "Oportunidades" };

const plural = (n: number, um: string, varios: string) => `${formatarNumero(n)} ${n === 1 ? um : varios}`;

export default async function PaginaOportunidades({ searchParams }: PageProps<"/oportunidades">) {
  const usuario = await usuarioAtual();
  const f = await carregarFunil(usuario, await searchParams);
  const r = resumirFunil(f.cartoes, f.etapas);
  const gestor = usuario.perfil !== "vendedor";

  return (
    <div className="space-y-4">
      <PageHeader
        titulo="Oportunidades"
        subtitulo="Vendas em andamento. Arraste o cartão para mudar de etapa (no celular, segure o cartão um instante)."
        acoes={
          <div className="flex gap-2">
            {gestor && (
              <Button asChild variant="outline" className="hidden sm:inline-flex">
                <Link href={`/oportunidades/relatorio?safra=${encodeURIComponent(f.safra)}`}>
                  <BarChart3 /> Relatório
                </Link>
              </Button>
            )}
            <Button asChild>
              <Link href="/oportunidades/nova">
                <Plus /> <span className="hidden sm:inline">Nova oportunidade</span>
                <span className="sm:hidden">Nova</span>
              </Link>
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FiltrosFunil
          safra={f.safra}
          safras={f.safras}
          regiao={f.regiao ?? undefined}
          regioes={usuario.perfil === "gerencia" ? f.regioes : undefined}
          vendedor={f.vendedor ?? undefined}
          vendedores={gestor ? f.vendedores : undefined}
        />
        {gestor && (
          <Link
            href={`/oportunidades/relatorio?safra=${encodeURIComponent(f.safra)}`}
            className="text-primary text-sm font-medium sm:hidden"
          >
            Ver relatório
          </Link>
        )}
      </div>

      {/* celular: resumo numa linha, para o funil aparecer logo */}
      <div className="bg-card flex justify-between gap-2 rounded-xl border px-3 py-2 text-xs sm:hidden">
        <span>
          <span className="text-muted-foreground block">Andamento</span>
          <b className="text-sm tabular-nums">{formatarMoedaCurta(r.abertas.valor)}</b>
        </span>
        <span>
          <span className="text-muted-foreground block">Ganhas</span>
          <b className="text-sucesso text-sm tabular-nums">{formatarMoedaCurta(r.ganhas.valor)}</b>
        </span>
        <span>
          <span className="text-muted-foreground block">Perdidas</span>
          <b className="text-perigo text-sm tabular-nums">{formatarMoedaCurta(r.perdidas.valor)}</b>
        </span>
        <span>
          <span className="text-muted-foreground block">Conversão</span>
          <b className="text-sm tabular-nums">{formatarPct(r.conversao, 0)}</b>
        </span>
      </div>

      <div className="hidden grid-cols-2 gap-3 sm:grid lg:grid-cols-4">
        <KpiCard
          rotulo="Em andamento"
          valor={formatarMoedaCurta(r.abertas.valor)}
          rodape={plural(r.abertas.qtd, "oportunidade", "oportunidades")}
        />
        <KpiCard
          rotulo="Ganhas (pedidos)"
          valor={formatarMoedaCurta(r.ganhas.valor)}
          tom="sucesso"
          rodape={plural(r.ganhas.qtd, "pedido", "pedidos")}
        />
        <KpiCard
          rotulo="Perdidas"
          valor={formatarMoedaCurta(r.perdidas.valor)}
          tom="perigo"
          rodape={plural(r.perdidas.qtd, "oportunidade", "oportunidades")}
        />
        <KpiCard
          rotulo="Taxa de conversão"
          valor={formatarPct(r.conversao, 0)}
          rodape="ganhas ÷ fechadas (ganhas + perdidas)"
        />
      </div>

      <Kanban etapas={f.etapas} cartoes={f.cartoes} hoje={f.hoje} mostrarVendedor={gestor} />
    </div>
  );
}
