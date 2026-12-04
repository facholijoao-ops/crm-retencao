// Layout da planilha de importação (definido no plano; o ERP do cliente exporta neste formato).
export const COLUNAS_CLIENTES = [
  { nome: "codigo_erp", obrigatoria: true, formato: "texto, único", exemplo: "C00123" },
  { nome: "nome", obrigatoria: true, formato: "texto", exemplo: "Fazenda Boa Vista" },
  { nome: "cidade", obrigatoria: false, formato: "texto", exemplo: "Rio Verde" },
  { nome: "uf", obrigatoria: false, formato: "2 letras", exemplo: "GO" },
  { nome: "cultura", obrigatoria: false, formato: "safra principal (texto livre)", exemplo: "soja" },
  {
    nome: "culturas",
    obrigatoria: false,
    formato: "todas as culturas, separadas por ponto e vírgula",
    exemplo: "soja; milho",
  },
  { nome: "area_ha", obrigatoria: false, formato: "área plantada em hectares, vírgula decimal", exemplo: "850,5" },
  { nome: "cabecas", obrigatoria: false, formato: "cabeças de gado, número inteiro", exemplo: "" },
  {
    nome: "latitude",
    obrigatoria: false,
    formato: "localização da fazenda, graus decimais (vírgula ou ponto)",
    exemplo: "-17,7923",
  },
  { nome: "longitude", obrigatoria: false, formato: "junto com a latitude", exemplo: "-50,9192" },
  { nome: "telefone", obrigatoria: false, formato: "só dígitos com DDD", exemplo: "64999990000" },
  {
    nome: "email_vendedor",
    obrigatoria: false,
    formato: "e-mail de um vendedor cadastrado",
    exemplo: "vendedor@empresa.com.br",
  },
  { nome: "regiao", obrigatoria: true, formato: "nome exato de uma região cadastrada", exemplo: "Sudoeste Goiano" },
] as const;

export const COLUNAS_COMPRAS = [
  {
    nome: "codigo_erp_cliente",
    obrigatoria: true,
    formato: "código existente na aba clientes ou no banco",
    exemplo: "C00123",
  },
  { nome: "data", obrigatoria: true, formato: "dd/mm/aaaa", exemplo: "15/03/2026" },
  { nome: "valor", obrigatoria: true, formato: "número, vírgula decimal, sem R$", exemplo: "18450,90" },
] as const;

export const COLUNAS_PRODUTOS = [
  { nome: "codigo_erp", obrigatoria: true, formato: "texto, único", exemplo: "P1001" },
  { nome: "nome", obrigatoria: true, formato: "texto", exemplo: "Semente de soja (saco 40 kg)" },
  {
    nome: "categoria",
    obrigatoria: false,
    formato: "semente, defensivo, fertilizante, nutricao_animal, maquinario ou outro",
    exemplo: "semente",
  },
  { nome: "unidade", obrigatoria: false, formato: "sc, t, gl, un...", exemplo: "sc" },
  { nome: "preco_tabela", obrigatoria: true, formato: "número, vírgula decimal, sem R$", exemplo: "395,00" },
] as const;

export type Aba = "clientes" | "compras" | "produtos";

export type LinhaProduto = {
  linha: number;
  codigo_erp: string;
  nome: string;
  categoria: string;
  unidade: string;
  /** texto no padrão brasileiro; o banco converte */
  preco_tabela: string;
};

export type LinhaCliente = {
  linha: number;
  codigo_erp: string;
  nome: string;
  cidade: string;
  uf: string;
  cultura: string;
  /** "soja; milho" (o banco separa e normaliza); vazio mantém o que está no CRM */
  culturas: string;
  /** texto no padrão brasileiro; vazio mantém o que está no CRM */
  area_ha: string;
  cabecas: string;
  /** graus decimais; vazio mantém o que está no CRM */
  latitude: string;
  longitude: string;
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
