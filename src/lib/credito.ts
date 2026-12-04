// Crédito do cliente: rótulos, cores e o alerta que aparece antes da proposta.
import type { CreditoCliente, SituacaoCredito } from "@/lib/database.types";
import { formatarMoeda } from "@/lib/formato";

export const ROTULO_SITUACAO_CREDITO: Record<SituacaoCredito, string> = {
  sem_dados: "Sem dados de crédito",
  ok: "Crédito em dia",
  atencao: "Atenção ao crédito",
  estourado: "Limite estourado",
  inadimplente: "Inadimplente",
};

export type TomCredito = "neutro" | "sucesso" | "alerta" | "perigo";

export const TOM_SITUACAO_CREDITO: Record<SituacaoCredito, TomCredito> = {
  sem_dados: "neutro",
  ok: "sucesso",
  atencao: "alerta",
  estourado: "perigo",
  inadimplente: "perigo",
};

export const CLASSE_TOM: Record<TomCredito, string> = {
  neutro: "bg-muted text-muted-foreground",
  sucesso: "bg-sucesso-suave text-sucesso",
  alerta: "bg-alerta-suave text-alerta",
  perigo: "bg-perigo-suave text-perigo",
};

const n = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));

/** Fração do limite já usada (0 a 1+); null sem limite. */
export function usoDoLimite(c: Pick<CreditoCliente, "limite" | "usado">): number | null {
  const limite = n(c.limite);
  if (limite === null) return null;
  if (limite === 0) return n(c.usado)! > 0 ? Infinity : 1;
  return n(c.usado)! / limite;
}

/** Explicação curta da situação, em uma frase. */
export function explicarCredito(c: CreditoCliente): string {
  const limite = n(c.limite);
  const disponivel = n(c.disponivel);
  switch (c.situacao) {
    case "sem_dados":
      return "O ERP ainda não mandou limite nem títulos deste cliente.";
    case "inadimplente":
      return `${formatarMoeda(c.vencido)} vencidos em ${c.vencidos} ${c.vencidos === 1 ? "título" : "títulos"}, o mais antigo há ${c.maior_atraso_dias} dias.`;
    case "estourado":
      return `Usa ${formatarMoeda(c.usado)} de um limite de ${formatarMoeda(limite)}: passou ${formatarMoeda(-(disponivel ?? 0))}.`;
    case "atencao":
      if (limite === 0) return "Sem limite de crédito liberado: só vende à vista ou com aprovação do financeiro.";
      if (c.vencidos > 0)
        return `${formatarMoeda(c.vencido)} vencidos há ${c.maior_atraso_dias} ${c.maior_atraso_dias === 1 ? "dia" : "dias"} (ainda dentro da tolerância).`;
      return `Restam ${formatarMoeda(disponivel)} do limite de ${formatarMoeda(limite)}.`;
    default:
      return limite === null
        ? "Sem títulos vencidos."
        : `Disponível ${formatarMoeda(disponivel)} de ${formatarMoeda(limite)}.`;
  }
}

/** Histórico de pagamento em uma frase ("9 de 10 pagos em dia · atraso médio 2 dias"). */
export function resumoPagamentos(c: Pick<CreditoCliente, "pagos_24m" | "pagos_em_dia_24m" | "atraso_medio_dias">) {
  if (!c.pagos_24m) return "Nenhum título pago nos últimos 24 meses.";
  const atraso = n(c.atraso_medio_dias) ?? 0;
  return `${c.pagos_em_dia_24m} de ${c.pagos_24m} pagos em dia nos últimos 24 meses · atraso médio de ${String(atraso).replace(".", ",")} ${atraso === 1 ? "dia" : "dias"}`;
}

export type AlertaProposta = {
  /** bloqueio = precisa confirmar que viu antes de salvar; aviso = só informa */
  nivel: "bloqueio" | "aviso" | null;
  mensagens: string[];
};

/**
 * O que o vendedor precisa ver antes de fazer uma proposta para o cliente.
 * Inadimplente, estourado ou proposta maior que o disponível pedem confirmação.
 */
export function alertaProposta(c: CreditoCliente | null, valorProposta: number): AlertaProposta {
  if (!c) return { nivel: null, mensagens: [] };
  const mensagens: string[] = [];
  let nivel: AlertaProposta["nivel"] = null;
  const disponivel = n(c.disponivel);
  if (c.situacao === "inadimplente") {
    nivel = "bloqueio";
    mensagens.push(`Cliente inadimplente: ${explicarCredito(c)}`);
  } else if (c.situacao === "estourado") {
    nivel = "bloqueio";
    const t = explicarCredito(c);
    mensagens.push(`Limite estourado: ${t.charAt(0).toLowerCase()}${t.slice(1)}`);
  } else if (disponivel !== null && valorProposta > 0 && valorProposta > disponivel) {
    nivel = "bloqueio";
    mensagens.push(
      `Esta proposta (${formatarMoeda(valorProposta)}) passa do crédito disponível (${formatarMoeda(Math.max(disponivel, 0))}).`,
    );
  } else if (c.situacao === "atencao") {
    nivel = "aviso";
    mensagens.push(explicarCredito(c));
  }
  if (nivel === "bloqueio" && c.situacao !== "inadimplente" && c.vencidos > 0)
    mensagens.push(`Também há ${formatarMoeda(c.vencido)} vencidos.`);
  return { nivel, mensagens };
}
