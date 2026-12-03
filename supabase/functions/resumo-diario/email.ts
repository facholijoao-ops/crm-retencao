// Monta o e-mail do resumo diário (HTML simples, com estilos inline, e versão em texto).
// Sem dependências: é usado pela Edge Function (Deno) e testado no vitest (Node).

export type ItemResumo = {
  cliente_id: string;
  cliente: string;
  local: string;
  motivo: string | null;
  prazo: string;
  tipo: "escalada" | "nova" | "hoje" | "atrasada";
};

export type Destinatario = {
  usuario_id: string;
  nome: string;
  email: string;
  perfil: "vendedor" | "chefe" | "gerencia";
  novas: number;
  escaladas: number;
  vencem_hoje: number;
  atrasadas: number;
  abertas: number;
  itens: ItemResumo[];
};

const ROTULO: Record<ItemResumo["tipo"], { texto: string; cor: string; fundo: string }> = {
  escalada: { texto: "Escalada para você", cor: "#9a5b00", fundo: "#fdf3dc" },
  nova: { texto: "Nova", cor: "#1f6b3f", fundo: "#e6f4ea" },
  hoje: { texto: "Vence hoje", cor: "#1f6b3f", fundo: "#e6f4ea" },
  atrasada: { texto: "Atrasada", cor: "#b42318", fundo: "#fdecea" },
};

export function dataBr(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

function esc(s: string | null | undefined): string {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

export function assunto(d: Destinatario): string {
  const partes: string[] = [];
  if (d.escaladas) partes.push(plural(d.escaladas, "escalada", "escaladas"));
  if (d.novas) partes.push(plural(d.novas, "nova", "novas"));
  if (d.vencem_hoje) partes.push(`${d.vencem_hoje} vence${d.vencem_hoje === 1 ? "" : "m"} hoje`);
  return `Recontato de clientes: ${partes.join(", ")}`;
}

export function montarEmail(d: Destinatario, appUrl: string, hoje: string) {
  const primeiro = d.nome.trim().split(/\s+/)[0] ?? d.nome;
  const resumo = [
    d.escaladas ? plural(d.escaladas, "tarefa escalada para você", "tarefas escaladas para você") : "",
    d.novas ? plural(d.novas, "cliente novo para recontatar", "clientes novos para recontatar") : "",
    d.vencem_hoje ? plural(d.vencem_hoje, "tarefa vence hoje", "tarefas vencem hoje") : "",
    d.atrasadas ? plural(d.atrasadas, "tarefa atrasada", "tarefas atrasadas") : "",
  ].filter(Boolean);

  const linhas = d.itens
    .map((i) => {
      const r = ROTULO[i.tipo];
      return `<tr>
  <td style="padding:10px 0;border-top:1px solid #e7ebe8">
    <a href="${esc(appUrl)}/clientes/${esc(i.cliente_id)}" style="color:#1d2a22;font-weight:600;text-decoration:none">${esc(i.cliente)}</a>
    <div style="color:#5f6f64;font-size:13px">${esc(i.local)}${i.local && i.motivo ? " · " : ""}${esc(i.motivo)}</div>
  </td>
  <td style="padding:10px 0 10px 12px;border-top:1px solid #e7ebe8;text-align:right;white-space:nowrap;vertical-align:top">
    <span style="display:inline-block;padding:2px 8px;border-radius:6px;font-size:12px;font-weight:600;color:${r.cor};background:${r.fundo}">${r.texto}</span>
    <div style="color:#5f6f64;font-size:12px;margin-top:4px">prazo ${dataBr(i.prazo)}</div>
  </td>
</tr>`;
    })
    .join("\n");

  const mais = d.abertas > d.itens.length ? d.abertas - d.itens.length : 0;

  const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;background:#f6f8f6;font-family:Arial,Helvetica,sans-serif;color:#1d2a22">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="font-weight:700;font-size:15px;color:#2f7a4f;margin-bottom:16px">CRM Retenção</div>
  <div style="background:#ffffff;border:1px solid #e7ebe8;border-radius:12px;padding:20px">
    <h1 style="font-size:20px;margin:0 0 4px">Bom dia, ${esc(primeiro)}!</h1>
    <p style="margin:0 0 16px;color:#5f6f64">Resumo de ${dataBr(hoje)}: ${esc(resumo.join(", "))}.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px">${linhas}</table>
    ${mais ? `<p style="margin:12px 0 0;color:#5f6f64;font-size:13px">E mais ${mais} na sua lista.</p>` : ""}
    <p style="margin:20px 0 0"><a href="${esc(appUrl)}/tarefas" style="display:inline-block;background:#2f7a4f;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">Abrir minhas tarefas</a></p>
  </div>
  <p style="color:#8a978f;font-size:12px;margin:16px 4px 0">Você recebe este e-mail porque tem clientes para recontatar no CRM Retenção. Ele só chega nos dias com tarefa nova, escalada ou vencendo.</p>
</div></body></html>`;

  const texto = [
    `Bom dia, ${primeiro}!`,
    `Resumo de ${dataBr(hoje)}: ${resumo.join(", ")}.`,
    "",
    ...d.itens.map(
      (i) => `- ${i.cliente} (${ROTULO[i.tipo].texto}, prazo ${dataBr(i.prazo)})${i.motivo ? `: ${i.motivo}` : ""}`,
    ),
    mais ? `E mais ${mais} na sua lista.` : "",
    "",
    `Abrir minhas tarefas: ${appUrl}/tarefas`,
  ]
    .filter((l, idx, arr) => !(l === "" && arr[idx - 1] === ""))
    .join("\n");

  return { assunto: assunto(d), html, texto };
}
