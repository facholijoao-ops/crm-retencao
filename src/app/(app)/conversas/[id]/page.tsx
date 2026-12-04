import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Check, CheckCheck, Clock, X } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import type { StatusMensagem } from "@/lib/database.types";
import { formatarTelefone } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { horasRestantes, parametrosModelo, preencherModelo } from "@/lib/whatsapp";
import { whatsappLigado } from "@/lib/whatsapp-api";

import { AcoesConversa, Composer } from "./composer";

export const metadata: Metadata = { title: "Conversa" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hora(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));
}

function IconeStatus({ status }: { status: StatusMensagem }) {
  if (status === "pendente") return <Clock className="size-3" aria-label="enviando" />;
  if (status === "enviada") return <Check className="size-3" aria-label="enviada" />;
  if (status === "entregue") return <CheckCheck className="size-3" aria-label="entregue" />;
  if (status === "lida") return <CheckCheck className="size-3 text-sky-600" aria-label="lida" />;
  if (status === "falhou") return <X className="text-destructive size-3" aria-label="não enviada" />;
  return null;
}

export default async function PaginaConversa({ params }: PageProps<"/conversas/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const usuario = await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { data: conversa } = await supabase.from("conversas").select("*").eq("id", id).maybeSingle();
  if (!conversa) notFound();

  // quem é responsável abriu: zera as não lidas
  if (conversa.nao_lidas > 0 && conversa.responsavel_id === usuario.id) {
    await supabase.from("conversas").update({ nao_lidas: 0 }).eq("id", id);
  }

  const [
    { data: mensagens },
    { data: cliente },
    { data: pessoas },
    { data: modelos },
    { data: empresa },
    { data: destinosRpc },
  ] = await Promise.all([
    supabase.from("mensagens").select("*").eq("conversa_id", id).order("criada_em").limit(500),
    conversa.cliente_id
      ? supabase
          .from("clientes")
          .select("id, nome, cidade, uf, cultura, regiao_id, vendedor_id")
          .eq("id", conversa.cliente_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
    supabase.from("modelos_whatsapp").select("*").eq("ativo", true).order("rotulo"),
    supabase.from("empresa").select("nome").eq("id", 1).maybeSingle(),
    supabase.rpc("destinos_transferencia", { p_conversa: id }),
  ]);
  const nomePessoa = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));
  const nome = cliente?.nome ?? conversa.nome_contato ?? formatarTelefone(conversa.telefone);
  const destinos = (destinosRpc ?? []).filter((d) => !d.atual);
  const responsavel = (destinosRpc ?? []).find((d) => d.atual)?.nome;
  const restantes = horasRestantes(conversa.ultima_entrada_em);
  const dados = {
    cliente_nome: cliente?.nome,
    cultura: cliente?.cultura,
    vendedor_nome: usuario.nome,
    empresa_nome: empresa?.nome,
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        titulo={nome}
        voltar="/conversas"
        subtitulo={
          <>
            {formatarTelefone(conversa.telefone)}
            {cliente ? (
              <>
                {" · "}
                <Link href={`/clientes/${cliente.id}`} className="text-primary font-medium">
                  ficha do cliente
                </Link>
              </>
            ) : (
              " · número sem cadastro de cliente"
            )}
            {" · com "}
            {conversa.responsavel_id
              ? (responsavel ?? nomePessoa.get(conversa.responsavel_id) ?? "outra pessoa da equipe")
              : "ninguém"}
          </>
        }
      />

      <AcoesConversa conversaId={conversa.id} status={conversa.status} destinos={destinos} />

      {!whatsappLigado() && (
        <div className="border-alerta/40 bg-alerta-suave text-alerta flex gap-2 rounded-lg border px-3 py-2 text-sm">
          <AlertTriangle className="size-4 shrink-0" /> WhatsApp ainda não ligado à Meta: as mensagens ficam no
          histórico, mas não chegam ao cliente.
        </div>
      )}

      <section className="bg-muted/40 space-y-2 rounded-xl border p-3 md:p-4" aria-label="Mensagens">
        {(mensagens ?? []).length === 0 && (
          <p className="text-muted-foreground py-6 text-center text-sm">Nenhuma mensagem ainda.</p>
        )}
        {(mensagens ?? []).map((m) =>
          m.direcao === "nota" ? (
            <p key={m.id} className="text-muted-foreground py-1 text-center text-xs">
              {m.texto} · {hora(m.criada_em)}
            </p>
          ) : (
            <div key={m.id} className={cn("flex", m.direcao === "saida" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[85%] rounded-xl px-3 py-2 text-sm shadow-xs",
                  m.direcao === "saida" ? "bg-sucesso-suave rounded-tr-none" : "bg-card rounded-tl-none",
                  m.status === "falhou" && "border-destructive/50 border",
                )}
              >
                {m.tipo === "modelo" && (
                  <div className="text-muted-foreground mb-0.5 text-[0.7rem] font-medium">Modelo aprovado</div>
                )}
                <p className="whitespace-pre-wrap">{m.texto ?? "(mídia)"}</p>
                <div className="text-muted-foreground mt-1 flex items-center justify-end gap-1 text-[0.7rem]">
                  {m.direcao === "saida" && m.autor_id && <span>{nomePessoa.get(m.autor_id)?.split(" ")[0]} ·</span>}
                  {hora(m.criada_em)}
                  {m.direcao === "saida" && <IconeStatus status={m.status} />}
                </div>
                {m.erro && <p className="text-destructive mt-1 text-xs">{m.erro}</p>}
              </div>
            </div>
          ),
        )}
      </section>

      <Composer
        conversaId={conversa.id}
        janelaHoras={restantes}
        modelos={(modelos ?? []).map((m) => ({
          id: m.id,
          rotulo: m.rotulo,
          previa: preencherModelo(m.corpo, parametrosModelo(m.variaveis, dados)),
        }))}
      />
    </div>
  );
}
