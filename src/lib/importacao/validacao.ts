// Validação das linhas no navegador, antes de enviar ao banco. O banco (importar_erp) valida de novo
// e confere o que só ele sabe: se a região, o vendedor e o cliente existem.
import {
  COLUNAS_CLIENTES,
  COLUNAS_COMPRAS,
  COLUNAS_PRODUTOS,
  COLUNAS_TITULOS,
  type AbaLida,
  type ErroLinha,
  type LinhaCliente,
  type LinhaCompra,
  type LinhaProduto,
  type LinhaTitulo,
} from "./layout";

/** 'dd/mm/aaaa' → 'aaaa-mm-dd'; null se não for uma data real. */
export function lerDataBr(texto: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const data = new Date(Date.UTC(a, mes - 1, d));
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== d) return null;
  if (a < 1990) return null;
  return `${a}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** '18.450,90' / '18450,90' / '18450.90' / 'R$ 1.000' → número; null se não for número. */
export function lerValorBr(texto: string): number | null {
  let v = texto.trim().replace(/^R\$\s*/i, "");
  if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(v) || /^-?\d+(,\d+)?$/.test(v)) {
    v = v.replace(/\./g, "").replace(",", ".");
  } else if (!/^-?\d+(\.\d+)?$/.test(v)) {
    return null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function colunasFaltando(aba: AbaLida, obrigatorias: readonly { nome: string; obrigatoria: boolean }[]) {
  return obrigatorias.filter((c) => c.obrigatoria && !aba.cabecalho.includes(c.nome)).map((c) => c.nome);
}

/** Graus decimais com vírgula ou ponto ("-17,7923" ou "-17.7923"). */
export function lerGraus(texto: string | undefined): number | null {
  const t = (texto ?? "").trim().replace(",", ".");
  if (!/^[+-]?\d{1,3}(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

export function validarClientes(aba: AbaLida): { validas: LinhaCliente[]; erros: ErroLinha[] } {
  const erros: ErroLinha[] = [];
  const faltando = colunasFaltando(aba, COLUNAS_CLIENTES);
  if (faltando.length) {
    return { validas: [], erros: [{ aba: "clientes", linha: 1, motivo: `faltam as colunas: ${faltando.join(", ")}` }] };
  }
  const validas: LinhaCliente[] = [];
  const vistos = new Map<string, number>();
  for (const { linha, valores: v } of aba.linhas) {
    const motivo = (() => {
      if (!v.codigo_erp) return "codigo_erp vazio";
      if (vistos.has(v.codigo_erp))
        return `codigo_erp ${v.codigo_erp} repetido (já aparece na linha ${vistos.get(v.codigo_erp)})`;
      if (!v.nome) return "nome vazio";
      if (!v.regiao) return "regiao vazia";
      if (v.uf && !/^[A-Za-z]{2}$/.test(v.uf)) return `uf "${v.uf}" inválida (use 2 letras)`;
      if (v.email_vendedor && !EMAIL.test(v.email_vendedor)) return `email_vendedor "${v.email_vendedor}" inválido`;
      if (v.area_ha && !((lerValorBr(v.area_ha) ?? -1) >= 0)) return `area_ha "${v.area_ha}" inválida`;
      if (v.cabecas && !Number.isInteger(lerValorBr(v.cabecas) ?? -1))
        return `cabecas "${v.cabecas}" inválida (número inteiro)`;
      if (v.cabecas && (lerValorBr(v.cabecas) ?? -1) < 0) return `cabecas "${v.cabecas}" inválida (número inteiro)`;
      if (v.limite_credito && !((lerValorBr(v.limite_credito) ?? -1) >= 0))
        return `limite_credito "${v.limite_credito}" inválido`;
      if (!v.latitude !== !v.longitude) return "latitude e longitude vão juntas (preencha as duas ou nenhuma)";
      if (v.latitude) {
        const la = lerGraus(v.latitude);
        const lo = lerGraus(v.longitude);
        if (la === null || la < -90 || la > 90) return `latitude "${v.latitude}" inválida (ex.: -17,7923)`;
        if (lo === null || lo < -180 || lo > 180) return `longitude "${v.longitude}" inválida (ex.: -50,9192)`;
      }
      return null;
    })();
    if (v.codigo_erp && !vistos.has(v.codigo_erp)) vistos.set(v.codigo_erp, linha);
    if (motivo) {
      erros.push({ aba: "clientes", linha, motivo });
      continue;
    }
    validas.push({
      linha,
      codigo_erp: v.codigo_erp,
      nome: v.nome,
      cidade: v.cidade ?? "",
      uf: (v.uf ?? "").toUpperCase(),
      cultura: v.cultura ?? "",
      culturas: v.culturas ?? "",
      area_ha: v.area_ha ?? "",
      cabecas: v.cabecas ?? "",
      latitude: v.latitude ? String(lerGraus(v.latitude)) : "",
      longitude: v.longitude ? String(lerGraus(v.longitude)) : "",
      telefone: (v.telefone ?? "").replace(/\D/g, ""),
      email_vendedor: (v.email_vendedor ?? "").toLowerCase(),
      regiao: v.regiao,
      limite_credito: v.limite_credito ? String(lerValorBr(v.limite_credito)).replace(".", ",") : "",
    });
  }
  return { validas, erros };
}

export function validarCompras(aba: AbaLida, hoje = new Date()): { validas: LinhaCompra[]; erros: ErroLinha[] } {
  const erros: ErroLinha[] = [];
  const faltando = colunasFaltando(aba, COLUNAS_COMPRAS);
  if (faltando.length) {
    return { validas: [], erros: [{ aba: "compras", linha: 1, motivo: `faltam as colunas: ${faltando.join(", ")}` }] };
  }
  const hojeIso = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(hoje);
  const validas: LinhaCompra[] = [];
  for (const { linha, valores: v } of aba.linhas) {
    const data = v.data ? lerDataBr(v.data) : null;
    const valor = v.valor ? lerValorBr(v.valor) : null;
    const motivo = !v.codigo_erp_cliente
      ? "codigo_erp_cliente vazio"
      : !v.data
        ? "data vazia"
        : !data
          ? `data "${v.data}" inválida (use dd/mm/aaaa)`
          : data > hojeIso
            ? `data ${v.data} está no futuro`
            : !v.valor
              ? "valor vazio"
              : valor === null
                ? `valor "${v.valor}" não é um número`
                : valor <= 0
                  ? "valor precisa ser maior que zero"
                  : null;
    if (motivo) {
      erros.push({ aba: "compras", linha, motivo });
      continue;
    }
    validas.push({ linha, codigo_erp_cliente: v.codigo_erp_cliente, data: data!, valor: valor! });
  }
  return { validas, erros };
}

const CATEGORIAS = ["semente", "defensivo", "fertilizante", "nutricao_animal", "maquinario", "outro"];

export function validarProdutos(aba: AbaLida): { validas: LinhaProduto[]; erros: ErroLinha[] } {
  const faltando = colunasFaltando(aba, COLUNAS_PRODUTOS);
  if (faltando.length) {
    return { validas: [], erros: [{ aba: "produtos", linha: 1, motivo: `faltam as colunas: ${faltando.join(", ")}` }] };
  }
  const erros: ErroLinha[] = [];
  const validas: LinhaProduto[] = [];
  const vistos = new Map<string, number>();
  for (const { linha, valores: v } of aba.linhas) {
    const categoria = (v.categoria ?? "").trim().toLowerCase().replace(/\s+/g, "_").replace("nutrição", "nutricao");
    const preco = v.preco_tabela ? lerValorBr(v.preco_tabela) : null;
    const motivo = !v.codigo_erp
      ? "codigo_erp vazio"
      : vistos.has(v.codigo_erp)
        ? `codigo_erp ${v.codigo_erp} repetido (já aparece na linha ${vistos.get(v.codigo_erp)})`
        : !v.nome
          ? "nome vazio"
          : categoria && !CATEGORIAS.includes(categoria)
            ? `categoria "${v.categoria}" inválida`
            : !v.preco_tabela
              ? "preco_tabela vazio"
              : preco === null || preco < 0
                ? `preco_tabela "${v.preco_tabela}" não é um número`
                : null;
    if (v.codigo_erp && !vistos.has(v.codigo_erp)) vistos.set(v.codigo_erp, linha);
    if (motivo) {
      erros.push({ aba: "produtos", linha, motivo });
      continue;
    }
    validas.push({
      linha,
      codigo_erp: v.codigo_erp,
      nome: v.nome,
      categoria: categoria || "outro",
      unidade: (v.unidade ?? "").trim() || "un",
      preco_tabela: String(preco).replace(".", ","),
    });
  }
  return { validas, erros };
}

export function validarTitulos(aba: AbaLida, hoje = new Date()): { validas: LinhaTitulo[]; erros: ErroLinha[] } {
  const faltando = colunasFaltando(aba, COLUNAS_TITULOS);
  if (faltando.length) {
    return { validas: [], erros: [{ aba: "titulos", linha: 1, motivo: `faltam as colunas: ${faltando.join(", ")}` }] };
  }
  const hojeIso = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(hoje);
  const erros: ErroLinha[] = [];
  const validas: LinhaTitulo[] = [];
  const vistos = new Map<string, number>();
  for (const { linha, valores: v } of aba.linhas) {
    const chave = `${v.codigo_erp_cliente}|${v.documento}`;
    const vencimento = v.vencimento ? lerDataBr(v.vencimento) : null;
    const emissao = v.emissao ? lerDataBr(v.emissao) : null;
    const pagamento = v.pagamento ? lerDataBr(v.pagamento) : null;
    const valor = v.valor ? lerValorBr(v.valor) : null;
    const pago = v.valor_pago ? lerValorBr(v.valor_pago) : null;
    const motivo = !v.codigo_erp_cliente
      ? "codigo_erp_cliente vazio"
      : !v.documento
        ? "documento vazio"
        : vistos.has(chave)
          ? `documento ${v.documento} repetido (já aparece na linha ${vistos.get(chave)})`
          : !v.vencimento
            ? "vencimento vazio"
            : !vencimento
              ? `vencimento "${v.vencimento}" inválido (use dd/mm/aaaa)`
              : v.emissao && !emissao
                ? `emissao "${v.emissao}" inválida (use dd/mm/aaaa)`
                : v.pagamento && !pagamento
                  ? `pagamento "${v.pagamento}" inválido (use dd/mm/aaaa)`
                  : pagamento && pagamento > hojeIso
                    ? `pagamento ${v.pagamento} está no futuro`
                    : !v.valor
                      ? "valor vazio"
                      : valor === null
                        ? `valor "${v.valor}" não é um número`
                        : valor <= 0
                          ? "valor precisa ser maior que zero"
                          : v.valor_pago && (pago === null || pago < 0)
                            ? `valor_pago "${v.valor_pago}" não é um número`
                            : null;
    if (v.codigo_erp_cliente && v.documento && !vistos.has(chave)) vistos.set(chave, linha);
    if (motivo) {
      erros.push({ aba: "titulos", linha, motivo });
      continue;
    }
    validas.push({
      linha,
      codigo_erp_cliente: v.codigo_erp_cliente,
      documento: v.documento,
      emissao: emissao ?? "",
      vencimento: vencimento!,
      valor: valor!,
      pagamento: pagamento ?? "",
      valor_pago: v.valor_pago ? pago : null,
    });
  }
  return { validas, erros };
}
