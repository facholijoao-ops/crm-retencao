// Formatação em pt-BR: datas dd/mm/aaaa, moeda R$, telefone.
import type { Perfil, ResultadoContato, StatusCliente, TipoContato } from "@/lib/database.types";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numero = new Intl.NumberFormat("pt-BR");

/** 'aaaa-mm-dd' (date do Postgres) ou ISO com hora → 'dd/mm/aaaa'. Não usa fuso: a data é a do banco. */
export function formatarData(valor: string | null | undefined): string {
  if (!valor) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!m) return valor;
  if (valor.length > 10) {
    // timestamp: mostra no fuso de Brasília
    return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(valor));
  }
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatarDataHora(valor: string | null | undefined): string {
  if (!valor) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(valor));
}

export function formatarMoeda(valor: number | string | null | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  return moeda.format(Number(valor));
}

export function formatarNumero(valor: number): string {
  return numero.format(valor);
}

/** Só dígitos; tira o 55 do começo se vier com código do país. */
export function digitosTelefone(telefone: string | null | undefined): string {
  let d = (telefone ?? "").replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  return d;
}

export function formatarTelefone(telefone: string | null | undefined): string {
  const d = digitosTelefone(telefone);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return telefone || "—";
}

export function linkLigar(telefone: string | null | undefined): string | null {
  const d = digitosTelefone(telefone);
  return d.length >= 10 ? `tel:+55${d}` : null;
}

export function linkWhatsApp(telefone: string | null | undefined): string | null {
  const d = digitosTelefone(telefone);
  return d.length >= 10 ? `https://wa.me/55${d}` : null;
}

/** Dias entre uma data 'aaaa-mm-dd' e hoje (no fuso de Brasília). */
export function diasDesde(data: string | null | undefined, hoje: Date = new Date()): number | null {
  if (!data) return null;
  const hojeBr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(hoje);
  const a = Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10));
  const b = Date.UTC(+hojeBr.slice(0, 4), +hojeBr.slice(5, 7) - 1, +hojeBr.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export const ROTULO_STATUS: Record<StatusCliente, string> = {
  ativo: "Ativo",
  em_risco: "Em risco",
  inativo: "Inativo",
};

export const ROTULO_PERFIL: Record<Perfil, string> = {
  vendedor: "Representante",
  supervisor: "Supervisor",
  chefe: "Gerente regional",
  gerencia: "Gerência",
};

export const ROTULO_CONTATO: Record<TipoContato, string> = {
  ligacao: "Ligação",
  visita: "Visita",
  whatsapp: "WhatsApp",
};

/** Só a primeira letra maiúscula ("gado de leite" → "Gado de leite"). */
export function capitalizar(texto: string | null | undefined): string {
  if (!texto) return "";
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export const ROTULO_RESULTADO: Record<ResultadoContato, string> = {
  conversou: "Conversou",
  sem_resposta: "Sem resposta",
  precisa_retornar: "Precisa retornar",
  outro: "Outro",
};

/** Hoje em Brasília, como 'aaaa-mm-dd'. */
export function hojeBr(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

/** Soma dias a 'aaaa-mm-dd' sem passar por fuso. */
export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** "3 de dez. de 2026" (data do banco, sem fuso). */
export function formatarDataExtenso(data: string | null | undefined): string {
  if (!data) return "—";
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${data.slice(0, 10)}T12:00:00Z`),
  );
}

const moedaCurta = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/** R$ 1,2 mi · R$ 850 mil — para cartões onde o valor exato não cabe. */
export function formatarMoedaCurta(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—";
  return moedaCurta.format(valor).replace(/ /g, " ");
}
