// Regras e contas do funil de oportunidades, sem acesso ao banco (testáveis).
import type { CategoriaProduto, EtapaFunil, MotivoPerda, TipoEtapa } from "@/lib/database.types";

export const ROTULO_CATEGORIA: Record<CategoriaProduto, string> = {
  semente: "Semente",
  defensivo: "Defensivo",
  fertilizante: "Fertilizante",
  nutricao_animal: "Nutrição animal",
  maquinario: "Maquinário",
  outro: "Outro",
};

export const ROTULO_MOTIVO: Record<MotivoPerda, string> = {
  preco: "Preço",
  prazo: "Prazo",
  concorrente: "Concorrente",
  credito: "Crédito",
  outro: "Outro",
};

export const MOTIVOS = Object.keys(ROTULO_MOTIVO) as MotivoPerda[];
export const CATEGORIAS = Object.keys(ROTULO_CATEGORIA) as CategoriaProduto[];

/** Safra de uma data 'aaaa-mm-dd'. Início em julho: 03/12/2026 → '2026/27'; início em janeiro → '2026'. */
export function safraDe(data: string, inicioMes = 7): string {
  const ano = Number(data.slice(0, 4));
  const mes = Number(data.slice(5, 7));
  if (inicioMes === 1) return String(ano);
  const a = mes >= inicioMes ? ano : ano - 1;
  return `${a}/${String((a + 1) % 100).padStart(2, "0")}`;
}

/** As safras para escolher: a atual, as 2 anteriores e a próxima. */
export function safrasProximas(hoje: string, inicioMes = 7): string[] {
  const atual = safraDe(hoje, inicioMes);
  const a = Number(atual.slice(0, 4));
  return [a + 1, a, a - 1, a - 2].map((x) =>
    safraDe(`${x}-${String(Math.max(inicioMes, 1)).padStart(2, "0")}-15`, inicioMes),
  );
}

export function valorItem(quantidade: number, preco: number, descontoPct = 0): number {
  return Math.round(quantidade * preco * (1 - descontoPct / 100) * 100) / 100;
}

type OpResumo = {
  etapa_id: string;
  valor_previsto: number;
  motivo_perda: MotivoPerda | null;
};

export type Contagem = { qtd: number; valor: number };
export type ResumoFunil = {
  porEtapa: Map<string, Contagem>;
  abertas: Contagem;
  ganhas: Contagem;
  perdidas: Contagem;
  /** ganhas ÷ (ganhas + perdidas), em número de oportunidades; null sem nenhuma fechada */
  conversao: number | null;
  /** o mesmo, em valor */
  conversaoValor: number | null;
  perdasPorMotivo: Map<MotivoPerda, Contagem>;
};

const zero = (): Contagem => ({ qtd: 0, valor: 0 });
const somar = (c: Contagem, valor: number) => {
  c.qtd += 1;
  c.valor += Number(valor) || 0;
};

export function resumirFunil(ops: OpResumo[], etapas: Pick<EtapaFunil, "id" | "tipo">[]): ResumoFunil {
  const tipo = new Map<string, TipoEtapa>(etapas.map((e) => [e.id, e.tipo]));
  const r: ResumoFunil = {
    porEtapa: new Map(etapas.map((e) => [e.id, zero()])),
    abertas: zero(),
    ganhas: zero(),
    perdidas: zero(),
    conversao: null,
    conversaoValor: null,
    perdasPorMotivo: new Map(),
  };
  for (const o of ops) {
    const t = tipo.get(o.etapa_id) ?? "aberta";
    if (!r.porEtapa.has(o.etapa_id)) r.porEtapa.set(o.etapa_id, zero());
    somar(r.porEtapa.get(o.etapa_id)!, o.valor_previsto);
    if (t === "aberta") somar(r.abertas, o.valor_previsto);
    else if (t === "ganho") somar(r.ganhas, o.valor_previsto);
    else {
      somar(r.perdidas, o.valor_previsto);
      const m = o.motivo_perda ?? "outro";
      if (!r.perdasPorMotivo.has(m)) r.perdasPorMotivo.set(m, zero());
      somar(r.perdasPorMotivo.get(m)!, o.valor_previsto);
    }
  }
  const fechadas = r.ganhas.qtd + r.perdidas.qtd;
  if (fechadas) r.conversao = r.ganhas.qtd / fechadas;
  const valorFechado = r.ganhas.valor + r.perdidas.valor;
  if (valorFechado) r.conversaoValor = r.ganhas.valor / valorFechado;
  return r;
}

/** Número da proposta para mostrar: 'P-000123'. */
export function numeroProposta(numero: number): string {
  return `P-${String(numero).padStart(6, "0")}`;
}
