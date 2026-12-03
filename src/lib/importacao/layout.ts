// Layout da planilha de importação (definido no plano; o ERP do cliente exporta neste formato).
export const COLUNAS_CLIENTES = [
  { nome: "codigo_erp", obrigatoria: true, formato: "texto, único", exemplo: "C00123" },
  { nome: "nome", obrigatoria: true, formato: "texto", exemplo: "Fazenda Boa Vista" },
  { nome: "cidade", obrigatoria: false, formato: "texto", exemplo: "Rio Verde" },
  { nome: "uf", obrigatoria: false, formato: "2 letras", exemplo: "GO" },
  { nome: "cultura", obrigatoria: false, formato: "texto livre", exemplo: "soja" },
  { nome: "telefone", obrigatoria: false, formato: "só dígitos com DDD", exemplo: "64999990000" },
  { nome: "email_vendedor", obrigatoria: false, formato: "e-mail de um vendedor cadastrado", exemplo: "vendedor@empresa.com.br" },
  { nome: "regiao", obrigatoria: true, formato: "nome exato de uma região cadastrada", exemplo: "Sudoeste Goiano" },
] as const;

export const COLUNAS_COMPRAS = [
  { nome: "codigo_erp_cliente", obrigatoria: true, formato: "código existente na aba clientes ou no banco", exemplo: "C00123" },
  { nome: "data", obrigatoria: true, formato: "dd/mm/aaaa", exemplo: "15/03/2026" },
  { nome: "valor", obrigatoria: true, formato: "número, vírgula decimal, sem R$", exemplo: "18450,90" },
] as const;

export type Aba = "clientes" | "compras";

export type LinhaCliente = {
  linha: number;
  codigo_erp: string;
  nome: string;
  cidade: string;
  uf: string;
  cultura: string;
  telefone: string;
  email_vendedor: string;
  regiao: string;
};

export type LinhaCompra = {
  linha: number;
  codigo_erp_cliente: string;
  /** aaaa-mm-dd */
  data: string;
  valor: number;
};

export type ErroLinha = { aba: Aba; linha: number | null; motivo: string };

/** Uma aba lida: cabeçalho normalizado e linhas como texto (datas já em dd/mm/aaaa). */
export type AbaLida = { cabecalho: string[]; linhas: { linha: number; valores: Record<string, string> }[] };
