// "Como corrigir" de cada erro da importação, a partir do motivo (do navegador ou do banco).
const DICAS: [RegExp, string][] = [
  [/documento .* repetido/i, "Deixe só uma linha por título (mesmo cliente e documento)."],
  [/^limite_credito/i, "Informe o limite em reais, com vírgula decimal e sem R$, por exemplo 150000,00."],
  [/documento vazio/i, "Preencha o número do título (nota ou duplicata)."],
  [
    /^(vencimento|emissao|pagamento) ".*" inválid|^vencimento vazio/i,
    "Use o formato dd/mm/aaaa, por exemplo 14/05/2026.",
  ],
  [/pagamento .* futuro/i, "A data de pagamento não pode ser depois de hoje; deixe vazio se ainda está em aberto."],
  [/^valor_pago/i, "Informe quanto já foi pago, com vírgula decimal, ou deixe vazio."],
  [/faltam as colunas/i, "Baixe o modelo vazio e use os mesmos nomes de coluna na primeira linha."],
  [/codigo_erp_cliente vazio/i, "Preencha o código do cliente (o mesmo da aba clientes)."],
  [/codigo_erp vazio/i, "Preencha o código do cliente no ERP."],
  [/repetido/i, "Deixe só uma linha por cliente."],
  [/nome vazio/i, "Preencha o nome do cliente."],
  [/regi[aã]o vazia|região .* não cadastrada/i, "Use o nome exato de uma região cadastrada em Configurações."],
  [/não é da região/i, "Confira a região do cliente ou troque o representante por um da mesma região."],
  [
    /vendedor .* não encontrado|email_vendedor .* inválido/i,
    "Use o e-mail de um representante ativo cadastrado em Configurações.",
  ],
  [/uf .* inválida/i, "Use a sigla do estado com 2 letras, por exemplo GO."],
  [/data vazia|data .* inválida/i, "Use o formato dd/mm/aaaa, por exemplo 15/03/2026."],
  [/futuro/i, "Confira o dia, o mês e o ano da compra."],
  [/valor vazio|não é um número/i, "Use só números com vírgula decimal, sem R$, por exemplo 18450,90."],
  [/maior que zero/i, "Devoluções e valores zerados não entram; confira o valor."],
  [/categoria .* inválida/i, "Use semente, defensivo, fertilizante, nutricao_animal, maquinario ou outro."],
  [/preco_tabela/i, "Use só números com vírgula decimal, sem R$, por exemplo 395,00."],
  [/area_ha/i, "Informe a área em hectares, com vírgula decimal, por exemplo 850,5."],
  [/cabecas/i, "Informe a quantidade de cabeças como número inteiro, por exemplo 400."],
  [/latitude|longitude/i, "Use graus decimais, como o Google Maps mostra: latitude -17,7923 e longitude -50,9192."],
  [/cliente .* não encontrado/i, "Inclua o cliente na aba clientes ou confira o código."],
];

export function dicaErro(motivo: string): string {
  return DICAS.find(([re]) => re.test(motivo))?.[1] ?? "Confira a linha na planilha e envie de novo.";
}
