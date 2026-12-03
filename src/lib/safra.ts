import type { BaseCultura, EtapaSafra } from "@/lib/database.types";

export const ETAPAS_SAFRA: EtapaSafra[] = ["pre_plantio", "plantio", "cobertura", "colheita", "seca", "aguas", "outra"];

export const ROTULO_ETAPA_SAFRA: Record<EtapaSafra, string> = {
  pre_plantio: "Pré-plantio",
  plantio: "Plantio",
  cobertura: "Cobertura",
  colheita: "Colheita",
  seca: "Período seco",
  aguas: "Período das águas",
  outra: "Outra",
};

export const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "jul–ago", "dez–jan", "mai" */
export function faixaMeses(inicio: number, fim: number): string {
  const a = MESES_CURTOS[inicio - 1] ?? "?";
  const b = MESES_CURTOS[fim - 1] ?? "?";
  return inicio === fim ? a : `${a}–${b}`;
}

/** Meses (1–12) cobertos pela janela, atravessando a virada do ano quando fim < início. */
export function mesesDaJanela(inicio: number, fim: number): number[] {
  const n = ((fim - inicio + 12) % 12) + 1;
  return Array.from({ length: n }, (_, i) => ((inicio - 1 + i) % 12) + 1);
}

/** Primeiro dia do próximo mês de início a partir de hoje (hoje conta), em aaaa-mm-dd. Igual a proximo_inicio() no banco. */
export function proximoInicio(mes: number, hoje: string): string {
  const ano = Number(hoje.slice(0, 4));
  const candidato = `${ano}-${String(mes).padStart(2, "0")}-01`;
  return candidato >= hoje ? candidato : `${ano + 1}-${String(mes).padStart(2, "0")}-01`;
}

export type CulturaTicket = { nome: string; base: BaseCultura; ticket_medio: number };

/** Potencial anual = área × tickets/ha + cabeças × tickets/cabeça das culturas do cliente. Igual à view potencial_clientes. */
export function calcularPotencial(
  culturas: string[],
  area: number | null,
  cabecas: number | null,
  tabela: CulturaTicket[],
): number | null {
  const doCliente = tabela.filter((t) => culturas.includes(t.nome));
  const ha = doCliente.filter((t) => t.base === "ha").reduce((s, t) => s + Number(t.ticket_medio), 0);
  const cab = doCliente.filter((t) => t.base === "cabeca").reduce((s, t) => s + Number(t.ticket_medio), 0);
  const total = (area ?? 0) * ha + (cabecas ?? 0) * cab;
  return total > 0 ? Math.round(total * 100) / 100 : null;
}

/** Lê a lista digitada ("Soja; milho, café") como o banco guarda: minúsculas, sem repetidas. */
export function lerCulturas(texto: string): string[] {
  const vistas = new Set<string>();
  for (const parte of texto.split(/[;,/]/)) {
    const c = parte.trim().toLowerCase();
    if (c) vistas.add(c);
  }
  return [...vistas];
}
