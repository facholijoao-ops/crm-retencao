// PDF da proposta comercial (A4), gerado no servidor com pdf-lib.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";

export type DadosProposta = {
  numero: string;
  emitidaEm: string; // dd/mm/aaaa
  validaAte: string; // dd/mm/aaaa
  safra: string;
  empresa: { nome: string; cnpj: string | null; telefone: string | null; endereco: string | null; logo: string | null };
  cliente: { nome: string; codigo: string; cidade: string | null; uf: string | null; telefone: string | null };
  vendedor: { nome: string; email: string };
  itens: { descricao: string; unidade: string; quantidade: number; preco: number; desconto: number; valor: number }[];
  total: number;
  observacao: string | null;
  condicoes: string | null;
};

const VERDE = rgb(0.13, 0.42, 0.24);
const CINZA = rgb(0.42, 0.45, 0.43);
const PRETO = rgb(0.1, 0.12, 0.11);
const LINHA = rgb(0.86, 0.88, 0.86);

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const fmtMoeda = (v: number) => moeda.format(v).replace(/ /g, " ");

/** As fontes padrão do PDF usam WinAnsi: troca o que não existe nela. */
export function textoPdf(s: string): string {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[  ]/g, " ")
    .replace(/…/g, "...")
    .replace(/[^\x09\x0a\x0d\x20-\x7e¡-ÿ€]/g, "");
}

function quebrar(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const linhas: string[] = [];
  for (const paragrafo of textoPdf(texto).split(/\r?\n/)) {
    let atual = "";
    for (const palavra of paragrafo.split(/\s+/)) {
      const teste = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(teste, tamanho) <= largura) atual = teste;
      else {
        if (atual) linhas.push(atual);
        atual = palavra;
      }
    }
    linhas.push(atual);
  }
  return linhas;
}

async function carregarLogo(doc: PDFDocument, dataUrl: string | null): Promise<PDFImage | null> {
  if (!dataUrl) return null;
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  try {
    const bytes = Uint8Array.from(Buffer.from(m[2], "base64"));
    return m[1] === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  } catch {
    return null;
  }
}

export async function gerarPropostaPdf(d: DadosProposta): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(textoPdf(`Proposta ${d.numero} - ${d.cliente.nome}`));
  doc.setAuthor(textoPdf(d.empresa.nome));
  doc.setCreator("CRM Retenção");
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await carregarLogo(doc, d.empresa.logo);

  const L = 595.28;
  const A = 841.89;
  const M = 40;
  let pagina: PDFPage = doc.addPage([L, A]);
  let y = A - M;

  const escrever = (t: string, x: number, yy: number, o: { tam?: number; f?: PDFFont; cor?: typeof PRETO } = {}) =>
    pagina.drawText(textoPdf(t), { x, y: yy, size: o.tam ?? 10, font: o.f ?? fonte, color: o.cor ?? PRETO });
  const direita = (t: string, xDir: number, yy: number, o: { tam?: number; f?: PDFFont; cor?: typeof PRETO } = {}) =>
    escrever(t, xDir - (o.f ?? fonte).widthOfTextAtSize(textoPdf(t), o.tam ?? 10), yy, o);

  // ---- cabeçalho: logo + empresa | proposta ----
  let xTexto = M;
  if (logo) {
    const escala = Math.min(120 / logo.width, 56 / logo.height);
    pagina.drawImage(logo, {
      x: M,
      y: y - logo.height * escala + 4,
      width: logo.width * escala,
      height: logo.height * escala,
    });
    xTexto = M + logo.width * escala + 14;
  }
  escrever(d.empresa.nome, xTexto, y - 10, { tam: 14, f: negrito, cor: VERDE });
  let yEmp = y - 24;
  for (const linha of [d.empresa.cnpj && `CNPJ ${d.empresa.cnpj}`, d.empresa.endereco, d.empresa.telefone].filter(
    Boolean,
  )) {
    escrever(linha as string, xTexto, yEmp, { tam: 8.5, cor: CINZA });
    yEmp -= 11;
  }
  direita("PROPOSTA COMERCIAL", L - M, y - 10, { tam: 12, f: negrito });
  direita(`Nº ${d.numero}`, L - M, y - 24, { tam: 10 });
  direita(`Emitida em ${d.emitidaEm}`, L - M, y - 37, { tam: 8.5, cor: CINZA });
  direita(`Válida até ${d.validaAte}`, L - M, y - 48, { tam: 8.5, cor: CINZA });
  y = Math.min(yEmp, y - 60) - 8;
  pagina.drawRectangle({ x: M, y, width: L - 2 * M, height: 2, color: VERDE });
  y -= 22;

  // ---- cliente e vendedor ----
  escrever("CLIENTE", M, y, { tam: 7.5, f: negrito, cor: CINZA });
  escrever("VENDEDOR", L / 2 + 10, y, { tam: 7.5, f: negrito, cor: CINZA });
  y -= 14;
  escrever(d.cliente.nome, M, y, { tam: 11, f: negrito });
  escrever(d.vendedor.nome, L / 2 + 10, y, { tam: 11, f: negrito });
  y -= 13;
  const local = [d.cliente.cidade, d.cliente.uf].filter(Boolean).join(" - ");
  escrever([`Código ${d.cliente.codigo}`, local].filter(Boolean).join(" · "), M, y, { tam: 9, cor: CINZA });
  escrever(d.vendedor.email, L / 2 + 10, y, { tam: 9, cor: CINZA });
  y -= 12;
  if (d.cliente.telefone) escrever(`Tel. ${d.cliente.telefone}`, M, y, { tam: 9, cor: CINZA });
  escrever(`Safra ${d.safra}`, L / 2 + 10, y, { tam: 9, cor: CINZA });
  y -= 26;

  // ---- tabela de itens ----
  const col = { desc: M + 6, qtd: 352, preco: 430, desc_: 478, total: L - M - 6 };
  const cabecalho = () => {
    pagina.drawRectangle({ x: M, y: y - 6, width: L - 2 * M, height: 20, color: rgb(0.93, 0.96, 0.93) });
    escrever("Produto", col.desc, y, { tam: 8.5, f: negrito });
    direita("Qtd", col.qtd, y, { tam: 8.5, f: negrito });
    direita("Preço unit.", col.preco, y, { tam: 8.5, f: negrito });
    direita("Desc.", col.desc_, y, { tam: 8.5, f: negrito });
    direita("Total", col.total, y, { tam: 8.5, f: negrito });
    y -= 22;
  };
  cabecalho();
  for (const it of d.itens) {
    const linhas = quebrar(it.descricao, fonte, 9, col.qtd - 60 - col.desc);
    const altura = linhas.length * 11 + 14;
    if (y - altura < M + 120) {
      pagina = doc.addPage([L, A]);
      y = A - M;
      cabecalho();
    }
    linhas.forEach((t, i) => escrever(t, col.desc, y - i * 11, { tam: 9 }));
    direita(`${numero.format(it.quantidade)} ${it.unidade}`, col.qtd, y, { tam: 9 });
    direita(fmtMoeda(it.preco), col.preco, y, { tam: 9 });
    direita(it.desconto ? `${numero.format(it.desconto)}%` : "-", col.desc_, y, { tam: 9, cor: CINZA });
    direita(fmtMoeda(it.valor), col.total, y, { tam: 9, f: negrito });
    const linhaY = y - (linhas.length - 1) * 11 - 6;
    pagina.drawLine({ start: { x: M, y: linhaY }, end: { x: L - M, y: linhaY }, thickness: 0.5, color: LINHA });
    y = linhaY - 14;
  }
  if (d.itens.length === 0) {
    escrever("Valor estimado da negociação (itens a detalhar)", col.desc, y, { tam: 9, cor: CINZA });
    y -= 20;
  }
  y -= 6;
  const totalTxt = fmtMoeda(d.total);
  direita(totalTxt, col.total, y, { tam: 14, f: negrito, cor: VERDE });
  direita("TOTAL", col.total - negrito.widthOfTextAtSize(textoPdf(totalTxt), 14) - 10, y + 1, {
    tam: 9,
    f: negrito,
    cor: CINZA,
  });
  y -= 30;

  // ---- observações e condições ----
  for (const [titulo, texto] of [
    ["OBSERVAÇÕES", d.observacao],
    ["CONDIÇÕES GERAIS", d.condicoes],
  ] as const) {
    if (!texto?.trim()) continue;
    const linhas = quebrar(texto, fonte, 9, L - 2 * M);
    if (y - linhas.length * 12 - 20 < M + 40) {
      pagina = doc.addPage([L, A]);
      y = A - M;
    }
    escrever(titulo, M, y, { tam: 7.5, f: negrito, cor: CINZA });
    y -= 13;
    for (const t of linhas) {
      escrever(t, M, y, { tam: 9 });
      y -= 12;
    }
    y -= 10;
  }

  // ---- rodapé em todas as páginas ----
  const paginas = doc.getPages();
  paginas.forEach((p, i) => {
    p.drawText(textoPdf(`Proposta ${d.numero} · ${d.empresa.nome} · página ${i + 1} de ${paginas.length}`), {
      x: M,
      y: 22,
      size: 7.5,
      font: fonte,
      color: CINZA,
    });
  });

  return doc.save();
}
