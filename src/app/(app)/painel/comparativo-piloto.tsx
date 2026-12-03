import { FlaskConical } from "lucide-react";

import { formatarMoedaCurta, formatarNumero } from "@/lib/formato";
import {
  formatarPct,
  formatarPp,
  pctEmRisco,
  pctInativos,
  retencaoAtual,
  retencaoFechada,
  somar,
  type Totais,
} from "@/lib/paineis";
import type { ResumoCarteira } from "@/lib/database.types";
import { cn } from "@/lib/utils";

import type { DadosComuns } from "./page";
import { Bloco } from "./painel-geral";

type Linha = {
  rotulo: string;
  valor: (t: Totais) => number | null;
  formato: (v: number | null) => string;
  /** true = maior é melhor */
  sobe: boolean;
  /** diferença mostrada em p.p. (percentuais) ou não mostrada */
  pp?: boolean;
};

/**
 * Piloto x demais regiões. O que interessa é quanto a retenção do piloto melhorou em relação à
 * safra anterior, comparado com o que aconteceu nas regiões que não usam o sistema.
 */
export function ComparativoPiloto({ linhas, comuns }: { linhas: ResumoCarteira[]; comuns: DadosComuns }) {
  const piloto = new Set(comuns.regioes.filter((r) => r.piloto).map((r) => r.id));
  if (!piloto.size) return null;
  const tp = somar(linhas.filter((l) => piloto.has(l.regiao_id)));
  const td = somar(linhas.filter((l) => !piloto.has(l.regiao_id)));
  const nomes = comuns.regioes.filter((r) => r.piloto).map((r) => r.nome);
  const outras = comuns.regioes.length - piloto.size;

  const ganho = (t: Totais) => {
    const a = retencaoAtual(t);
    const f = retencaoFechada(t);
    return a === null || f === null ? null : a - f;
  };
  const gp = ganho(tp);
  const gd = ganho(td);
  const vantagem = gp === null || gd === null ? null : gp - gd;

  const LINHAS: Linha[] = [
    {
      rotulo: `Retenção ${comuns.periodoAtual} (parcial)`,
      valor: retencaoAtual,
      formato: (v) => formatarPct(v),
      sobe: true,
      pp: true,
    },
    {
      rotulo: `Retenção ${comuns.periodoAnterior}`,
      valor: retencaoFechada,
      formato: (v) => formatarPct(v),
      sobe: true,
      pp: true,
    },
    { rotulo: "Variação da retenção", valor: ganho, formato: formatarPp, sobe: true },
    { rotulo: "% em risco", valor: pctEmRisco, formato: (v) => formatarPct(v), sobe: false, pp: true },
    { rotulo: "% inativos", valor: pctInativos, formato: (v) => formatarPct(v), sobe: false, pp: true },
    {
      rotulo: "Receita em risco",
      valor: (t) => t.receita_em_risco,
      formato: (v) => formatarMoedaCurta(v),
      sobe: false,
    },
    {
      rotulo: "Tarefas atrasadas",
      valor: (t) => t.tarefas_atrasadas,
      formato: (v) => formatarNumero(v ?? 0),
      sobe: false,
    },
  ];

  return (
    <Bloco
      titulo="Piloto x demais regiões"
      descricao={`Piloto: ${nomes.join(" e ")}. Comparação com as outras ${outras} regiões, que ainda não usam a régua.`}
      acoes={<FlaskConical className="text-primary size-5" />}
    >
      {vantagem !== null && (
        <p
          className={cn(
            "mb-4 rounded-lg px-3 py-2 text-sm",
            vantagem > 0 ? "bg-sucesso-suave" : vantagem < 0 ? "bg-perigo-suave" : "bg-muted",
          )}
        >
          Em relação à {comuns.periodoAnterior}, a retenção do piloto variou <b>{formatarPp(gp)}</b> e a das demais
          regiões <b>{formatarPp(gd)}</b>: diferença de <b>{formatarPp(vantagem)}</b>{" "}
          {vantagem > 0 ? "a favor do piloto." : vantagem < 0 ? "contra o piloto." : "."}
        </p>
      )}
      <div className="-mx-4 overflow-x-auto md:-mx-5">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-left text-xs">
            <tr className="border-b">
              <th className="px-4 pb-2 font-medium md:px-5" />
              <th className="px-3 pb-2 text-right font-medium">Piloto</th>
              <th className="px-3 pb-2 text-right font-medium">Demais</th>
              <th className="px-4 pb-2 text-right font-medium md:px-5">Diferença</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            <tr>
              <td className="text-muted-foreground px-4 py-2 md:px-5">Clientes</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatarNumero(tp.carteira)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatarNumero(td.carteira)}</td>
              <td className="px-4 md:px-5" />
            </tr>
            {LINHAS.map((l) => {
              const a = l.valor(tp);
              const b = l.valor(td);
              const dif = a === null || b === null || !l.pp ? null : a - b;
              const melhor = dif === null || dif === 0 ? null : dif > 0 === l.sobe;
              return (
                <tr key={l.rotulo}>
                  <td className="text-muted-foreground px-4 py-2 md:px-5">{l.rotulo}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{l.formato(a)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.formato(b)}</td>
                  <td
                    className={cn(
                      "px-4 py-2 text-right text-xs tabular-nums md:px-5",
                      melhor === true && "text-sucesso",
                      melhor === false && "text-perigo",
                    )}
                  >
                    {dif === null ? "" : formatarPp(dif)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Bloco>
  );
}
