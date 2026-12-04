import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, MessageCircle } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Avatar } from "@/components/avatar";
import { formatarTelefone } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { janelaAberta, parametrosModelo, preencherModelo, quandoCurto } from "@/lib/whatsapp";
import { whatsappLigado } from "@/lib/whatsapp-api";

import { CartaoSugestao } from "./sugestao";

export const metadata: Metadata = { title: "WhatsApp" };

const ABAS = ["minhas", "equipe", "sugestoes", "encerradas"] as const;
type Aba = (typeof ABAS)[number];

export default async function PaginaConversas({ searchParams }: PageProps<"/conversas">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const equipe = usuario.perfil !== "vendedor";
  const pedida = ABAS.includes(sp.aba as Aba) ? (sp.aba as Aba) : "minhas";
  const aba: Aba = pedida === "equipe" && !equipe ? "minhas" : pedida;
  const supabase = await criarClienteServidor();

  let conversasQ = supabase
    .from("conversas")
    .select("*")
    .order("ultima_mensagem_em", { ascending: false, nullsFirst: false })
    .limit(200);
  if (aba === "minhas") conversasQ = conversasQ.eq("responsavel_id", usuario.id).eq("status", "aberta");
  if (aba === "equipe") conversasQ = conversasQ.eq("status", "aberta");
  if (aba === "encerradas") conversasQ = conversasQ.eq("status", "encerrada");

  const [{ data: conversas }, { data: sugestoes }, { data: pessoas }, { count: minhasNaoLidas }] = await Promise.all([
    aba === "sugestoes" ? Promise.resolve({ data: [] }) : conversasQ,
    supabase
      .from("envios_sugeridos")
      .select("*")
      .eq("responsavel_id", usuario.id)
      .eq("status", "pendente")
      .order("criado_em")
      .limit(100),
    supabase.from("usuarios").select("id, nome"),
    supabase
      .from("conversas")
      .select("id", { count: "exact", head: true })
      .eq("responsavel_id", usuario.id)
      .gt("nao_lidas", 0),
  ]);
  const lista = conversas ?? [];
  const nomePessoa = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));
  const idsClientes = [
    ...new Set([...lista.map((c) => c.cliente_id), ...(sugestoes ?? []).map((s) => s.cliente_id)].filter(Boolean)),
  ] as string[];
  const [{ data: clientes }, { data: ultimas }, { data: modelos }, { data: empresa }] = await Promise.all([
    idsClientes.length
      ? supabase.from("clientes").select("id, nome, cidade, cultura, telefone").in("id", idsClientes)
      : Promise.resolve({ data: [] }),
    lista.length
      ? supabase
          .from("mensagens")
          .select("conversa_id, texto, direcao, criada_em, status")
          .in(
            "conversa_id",
            lista.map((c) => c.id),
          )
          .neq("direcao", "nota")
          .order("criada_em", { ascending: false })
          .limit(1000)
      : Promise.resolve({ data: [] }),
    supabase.from("modelos_whatsapp").select("*"),
    supabase.from("empresa").select("nome").eq("id", 1).maybeSingle(),
  ]);
  const cliente = new Map((clientes ?? []).map((c) => [c.id, c]));
  const ultima = new Map<string, NonNullable<typeof ultimas>[number]>();
  for (const m of ultimas ?? []) if (!ultima.has(m.conversa_id)) ultima.set(m.conversa_id, m);
  const modelo = new Map((modelos ?? []).map((m) => [m.id, m]));
  const ligado = whatsappLigado();

  const abas: [Aba, string, number | null][] = [
    ["minhas", "Minhas", minhasNaoLidas ?? 0],
    ...(equipe ? ([["equipe", "Da equipe", null]] as [Aba, string, null][]) : []),
    ["sugestoes", "Sugestões da régua", (sugestoes ?? []).length],
    ["encerradas", "Encerradas", null],
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="WhatsApp"
        subtitulo="Conversas com os clientes pelo número oficial da empresa. Tudo fica no histórico do cliente."
      />

      {!ligado && (
        <div className="border-alerta/40 bg-alerta-suave text-alerta flex gap-3 rounded-xl border p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <div>
            O WhatsApp ainda não está ligado à conta da Meta, então nada é enviado nem recebido de verdade.{" "}
            {usuario.perfil === "gerencia" ? (
              <Link href="/configuracoes/whatsapp" className="font-semibold underline">
                Ver o passo a passo
              </Link>
            ) : (
              "A gerência precisa concluir a configuração."
            )}
          </div>
        </div>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="Filtro">
        {abas.map(([a, rotulo, n]) => (
          <Link
            key={a}
            href={a === "minhas" ? "/conversas" : `/conversas?aba=${a}`}
            aria-current={aba === a ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm",
              aba === a ? "border-primary bg-accent text-accent-foreground font-medium" : "bg-card hover:bg-muted",
            )}
          >
            {rotulo}
            {!!n && (
              <span className="bg-sucesso min-w-5 rounded-full px-1.5 text-center text-xs font-semibold text-white">
                {n}
              </span>
            )}
          </Link>
        ))}
      </nav>

      {aba === "sugestoes" ? (
        (sugestoes ?? []).length === 0 ? (
          <p className="bg-card text-muted-foreground rounded-xl border p-5 text-sm">
            Nenhuma mensagem esperando sua aprovação. Quando a régua criar um recontato e houver um modelo ligado, a
            mensagem sugerida aparece aqui e só sai depois que você aprovar.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {(sugestoes ?? []).map((s) => {
              const c = cliente.get(s.cliente_id);
              const m = modelo.get(s.modelo_id);
              const texto = m
                ? preencherModelo(
                    m.corpo,
                    parametrosModelo(m.variaveis, {
                      cliente_nome: c?.nome,
                      cultura: c?.cultura,
                      vendedor_nome: usuario.nome,
                      empresa_nome: empresa?.nome,
                    }),
                  )
                : "";
              return (
                <CartaoSugestao
                  key={s.id}
                  id={s.id}
                  clienteId={s.cliente_id}
                  cliente={c?.nome ?? "Cliente"}
                  telefone={formatarTelefone(c?.telefone)}
                  motivo={s.motivo}
                  modelo={m?.rotulo ?? "—"}
                  texto={texto}
                />
              );
            })}
          </div>
        )
      ) : lista.length === 0 ? (
        <div className="bg-card text-muted-foreground flex items-center gap-3 rounded-xl border p-5 text-sm">
          <MessageCircle className="size-5" />
          {aba === "minhas"
            ? "Nenhuma conversa aberta com você. Para começar, use o botão “WhatsApp pelo CRM” na ficha do cliente."
            : "Nenhuma conversa aqui."}
        </div>
      ) : (
        <ul className="bg-card divide-y rounded-xl border">
          {lista.map((cv) => {
            const c = cv.cliente_id ? cliente.get(cv.cliente_id) : null;
            const u = ultima.get(cv.id);
            const nome = c?.nome ?? cv.nome_contato ?? formatarTelefone(cv.telefone);
            return (
              <li key={cv.id}>
                <Link href={`/conversas/${cv.id}`} className="hover:bg-muted/50 flex items-center gap-3 px-4 py-3">
                  <Avatar nome={nome} className="size-10 shrink-0 text-sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className={cn("truncate", cv.nao_lidas ? "font-semibold" : "font-medium")}>{nome}</span>
                      {!c && <span className="text-alerta text-xs">sem cadastro</span>}
                      <span className="text-muted-foreground ml-auto shrink-0 text-xs tabular-nums">
                        {quandoCurto(cv.ultima_mensagem_em)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground truncate text-sm">
                        {u ? `${u.direcao === "saida" ? "Você: " : ""}${u.texto ?? "(mídia)"}` : "—"}
                      </span>
                      {cv.nao_lidas > 0 && (
                        <span className="bg-sucesso ml-auto min-w-5 shrink-0 rounded-full px-1.5 text-center text-xs font-semibold text-white">
                          {cv.nao_lidas}
                        </span>
                      )}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      {janelaAberta(cv.ultima_entrada_em) ? "Pode responder com texto livre" : "Só modelo aprovado"}
                      {aba !== "minhas" &&
                        ` · com ${cv.responsavel_id ? (nomePessoa.get(cv.responsavel_id) ?? "—") : "ninguém"}`}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
