// Regras do WhatsApp que não dependem do servidor (testadas no vitest).
export type VariavelModelo = "cliente_nome" | "vendedor_nome" | "cultura" | "empresa_nome";

export const ROTULO_VARIAVEL: Record<VariavelModelo, string> = {
  cliente_nome: "nome do cliente",
  vendedor_nome: "nome de quem envia",
  cultura: "safra principal",
  empresa_nome: "nome da empresa",
};

export const ROTULO_FINALIDADE = {
  recompra: "Lembrete de recompra",
  oferta_safra: "Oferta de safra",
  pos_venda: "Pós-venda",
  outro: "Outro",
} as const;

/** Janela de atendimento: até 24 h depois da última mensagem do cliente dá para mandar texto livre. */
export function janelaAberta(ultimaEntrada: string | null, agora: Date = new Date()): boolean {
  if (!ultimaEntrada) return false;
  return agora.getTime() - Date.parse(ultimaEntrada) < 24 * 60 * 60 * 1000;
}

/** Horas que faltam para a janela fechar (null se fechada). */
export function horasRestantes(ultimaEntrada: string | null, agora: Date = new Date()): number | null {
  if (!janelaAberta(ultimaEntrada, agora)) return null;
  return Math.max(0, Math.floor((Date.parse(ultimaEntrada!) + 24 * 3600 * 1000 - agora.getTime()) / 3600000));
}

/** Valores das variáveis do modelo, na ordem dos {{n}}. Vazio vira "-" (a Meta recusa parâmetro vazio). */
export function parametrosModelo(variaveis: string[], dados: Partial<Record<VariavelModelo, string | null>>): string[] {
  return variaveis.map((v) => {
    const t = (dados[v as VariavelModelo] ?? "").trim();
    if (!t) return "-";
    return v === "cliente_nome" || v === "vendedor_nome" ? primeiroNome(t, v === "vendedor_nome") : t;
  });
}

/** "Fazenda Boa Vista 012" fica inteiro; nome de pessoa usa só o primeiro nome. */
function primeiroNome(nome: string, pessoa: boolean): string {
  return pessoa ? nome.split(/\s+/)[0] : nome;
}

/** Texto do modelo com as variáveis preenchidas (para mostrar e guardar no histórico). */
export function preencherModelo(corpo: string, parametros: string[]): string {
  return corpo.replace(/\{\{(\d+)\}\}/g, (m, n) => parametros[Number(n) - 1] ?? m);
}

/** Quantos {{n}} o corpo usa (para conferir com a lista de variáveis). */
export function contarVariaveis(corpo: string): number {
  const ns = [...corpo.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  return ns.length ? Math.max(...ns) : 0;
}

/** Número para a Meta: só dígitos, com 55 na frente quando vier só DDD + número. */
export function numeroWhatsApp(telefone: string | null | undefined): string | null {
  let d = (telefone ?? "").replace(/\D/g, "");
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return /^\d{12,15}$/.test(d) ? d : null;
}

/** Corpo do POST para a Meta: texto livre (dentro da janela) ou modelo aprovado. */
export function corpoEnvio(
  para: string,
  envio: { texto: string } | { modelo: string; idioma: string; parametros: string[] },
) {
  if ("texto" in envio) {
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: para,
      type: "text",
      text: { body: envio.texto },
    };
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "template",
    template: {
      name: envio.modelo,
      language: { code: envio.idioma },
      ...(envio.parametros.length
        ? { components: [{ type: "body", parameters: envio.parametros.map((t) => ({ type: "text", text: t })) }] }
        : {}),
    },
  };
}

export type EventoWhatsApp =
  | {
      tipo: "mensagem";
      de: string;
      waId: string;
      texto: string | null;
      formato: "texto" | "midia" | "outro";
      nome: string | null;
      quando: string;
    }
  | { tipo: "status"; waId: string; status: "enviada" | "entregue" | "lida" | "falhou"; erro: string | null };

const STATUS_META: Record<string, "enviada" | "entregue" | "lida" | "falhou"> = {
  sent: "enviada",
  delivered: "entregue",
  read: "lida",
  failed: "falhou",
};

type AvisoMeta = {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: {
          from?: string;
          id?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
          image?: { caption?: string };
          document?: { caption?: string; filename?: string };
        }[];
        statuses?: { id?: string; status?: string; errors?: { title?: string; message?: string; code?: number }[] }[];
      };
    }[];
  }[];
};

/** Lê o aviso (webhook) da Meta: mensagens que chegaram e mudanças de status das que saíram. */
export function lerAviso(json: unknown): EventoWhatsApp[] {
  const out: EventoWhatsApp[] = [];
  for (const entry of (json as AvisoMeta)?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field && change.field !== "messages") continue;
      const v = change.value ?? {};
      const nomes = new Map((v.contacts ?? []).map((c) => [c.wa_id, c.profile?.name ?? null]));
      for (const m of v.messages ?? []) {
        if (!m.from || !m.id) continue;
        const texto =
          m.text?.body ??
          m.button?.text ??
          m.interactive?.button_reply?.title ??
          m.interactive?.list_reply?.title ??
          m.image?.caption ??
          m.document?.caption ??
          null;
        const midia = ["image", "audio", "video", "document", "sticker"].includes(m.type ?? "");
        out.push({
          tipo: "mensagem",
          de: m.from,
          waId: m.id,
          texto:
            texto ?? (midia ? `(${ROTULO_MIDIA[m.type!] ?? "arquivo"} recebido: abra no WhatsApp do celular)` : null),
          formato:
            m.type === "text" || m.type === "button" || m.type === "interactive" ? "texto" : midia ? "midia" : "outro",
          nome: nomes.get(m.from) ?? null,
          quando: new Date(Number(m.timestamp ?? Date.now() / 1000) * 1000).toISOString(),
        });
      }
      for (const s of v.statuses ?? []) {
        const status = STATUS_META[s.status ?? ""];
        if (!s.id || !status) continue;
        const e = s.errors?.[0];
        out.push({
          tipo: "status",
          waId: s.id,
          status,
          erro: e ? [e.code, e.title, e.message].filter(Boolean).join(" · ") : null,
        });
      }
    }
  }
  return out;
}

const ROTULO_MIDIA: Record<string, string> = {
  image: "foto",
  audio: "áudio",
  video: "vídeo",
  document: "documento",
  sticker: "figurinha",
};

/** Erro da Meta em português para quem está enviando. */
export function explicarErroMeta(codigo: number | undefined, mensagem: string | undefined): string {
  switch (codigo) {
    case 131047:
    case 131026:
      return "A janela de 24 h fechou (ou o número não recebe mensagens). Envie um modelo aprovado.";
    case 132001:
      return "Esse modelo não existe na Meta com esse nome e idioma. Confira em Configurações → WhatsApp.";
    case 132000:
      return "O número de variáveis não bate com o modelo aprovado na Meta.";
    case 131063:
      return "A conta está configurada para não mandar modelo de marketing pela Cloud API.";
    case 190:
      return "O token da Meta venceu ou é inválido. A gerência precisa trocar WHATSAPP_TOKEN na Vercel.";
    case 131030:
      return "Esse número não está na lista de teste da conta Meta.";
    default:
      return mensagem ? `A Meta recusou: ${mensagem}` : "A Meta recusou o envio.";
  }
}

/** Hora (se hoje) ou dd/mm, no horário de Brasília. */
export function quandoCurto(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  return new Intl.DateTimeFormat(
    "pt-BR",
    dia === hoje
      ? { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }
      : { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" },
  ).format(d);
}
