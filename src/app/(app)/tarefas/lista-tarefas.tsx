"use client";

import Link from "next/link";
import {
  BadgeCheck,
  CalendarCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
} from "lucide-react";

import { Avatar } from "@/components/avatar";
import { RegistroContato } from "@/components/registro-contato";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type LinhaTarefa = {
  id: string;
  clienteId: string;
  cliente: string;
  local: string;
  titulo: string;
  subtitulo: string;
  prazo: string;
  /** dias desde o prazo: positivo = atrasada, 0 = hoje, negativo = faltam */
  dias: number;
  concluida: boolean;
  ligar: string | null;
  whats: string | null;
  /** null quando a tarefa é de quem está vendo */
  responsavel: string | null;
  /** prioridade máxima da régua (bom pagador sumido) */
  prioritaria: boolean;
};

export type GrupoTarefas = {
  chave: "atrasadas" | "hoje" | "proximas" | "concluidas";
  titulo: string;
  linhas: LinhaTarefa[];
};

const ESTILO_GRUPO = {
  atrasadas: { Icone: Clock, cor: "text-perigo" },
  hoje: { Icone: CalendarCheck, cor: "text-sucesso" },
  proximas: { Icone: CalendarClock, cor: "text-alerta" },
  concluidas: { Icone: CheckCircle2, cor: "text-sucesso" },
} as const;

const ROTULO_ABA = { atrasadas: "Atrasadas", hoje: "Hoje", proximas: "Próximas", concluidas: "Concluídas" } as const;

function Selo({ l }: { l: LinhaTarefa }) {
  const [texto, classe] = l.concluida
    ? ["Concluída", "bg-muted text-muted-foreground"]
    : l.dias > 0
      ? [`Atrasada há ${l.dias} ${l.dias === 1 ? "dia" : "dias"}`, "bg-perigo-suave text-perigo"]
      : l.dias === 0
        ? ["Vence hoje", "bg-sucesso-suave text-sucesso"]
        : [`Vence em ${-l.dias} ${l.dias === -1 ? "dia" : "dias"}`, "bg-alerta-suave text-alerta"];
  return <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap", classe)}>{texto}</span>;
}

function SeloPrioridade() {
  return (
    <span className="bg-sucesso-suave text-sucesso inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.7rem] font-semibold whitespace-nowrap">
      <BadgeCheck className="size-3" /> Prioridade máxima
    </span>
  );
}

function Acoes({ l, autor, largo }: { l: LinhaTarefa; autor: string; largo?: boolean }) {
  const tam = largo ? "h-10 flex-1" : "h-8";
  return (
    <>
      {l.ligar ? (
        <Button asChild variant="outline" size="sm" className={tam}>
          <a href={l.ligar}>
            <Phone /> Ligar
          </a>
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          disabled
          className={cn(tam, "text-[0.7rem] leading-tight whitespace-normal")}
        >
          <Phone /> Sem telefone
        </Button>
      )}
      {l.whats ? (
        <Button asChild variant="outline" size="sm" className={tam}>
          <a href={l.whats} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="text-sucesso" /> WhatsApp
          </a>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled className={tam}>
          <MessageCircle /> WhatsApp
        </Button>
      )}
      {!l.concluida && (
        <RegistroContato
          cliente={{ id: l.clienteId, nome: l.cliente }}
          autor={autor}
          temTarefa
          rotulo="Concluir"
          icone={<Check />}
          size="sm"
          className={tam}
        />
      )}
    </>
  );
}

export function ListaTarefas({
  grupos,
  autor,
  filtro,
}: {
  grupos: GrupoTarefas[];
  autor: string;
  filtro: React.ReactNode;
}) {
  const total = grupos.reduce((s, g) => s + g.linhas.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:gap-1 md:border-b md:px-0">
          {grupos.map((g) => (
            <a
              key={g.chave}
              href={`#${g.chave}`}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm md:-mb-px md:rounded-none md:border-0 md:border-b-2 md:px-4 md:pb-2.5",
                g.chave === "atrasadas" && g.linhas.length
                  ? "bg-primary text-primary-foreground md:border-primary md:text-foreground md:bg-transparent md:font-semibold"
                  : "bg-card md:border-transparent md:bg-transparent",
              )}
            >
              {ROTULO_ABA[g.chave]}
              <span className="bg-muted text-foreground rounded-full px-1.5 text-xs tabular-nums">
                {g.linhas.length}
              </span>
            </a>
          ))}
        </nav>
        {filtro && <div className="md:ml-auto md:w-64">{filtro}</div>}
      </div>

      {total === 0 && (
        <div className="bg-card rounded-xl border px-6 py-10 text-center">
          <CheckCircle2 className="text-sucesso mx-auto size-10" />
          <p className="mt-3 text-lg font-semibold">Nenhuma tarefa por aqui</p>
          <p className="text-muted-foreground text-sm">
            Quando um cliente passar do ritmo normal de compra, a tarefa de recontato aparece nesta lista.
          </p>
        </div>
      )}

      {grupos
        .filter((g) => g.linhas.length > 0)
        .map((g) => {
          const { Icone, cor } = ESTILO_GRUPO[g.chave];
          return (
            <details key={g.chave} id={g.chave} open={g.chave !== "concluidas"} className="group scroll-mt-20">
              <summary className="flex cursor-pointer list-none items-center gap-2 py-1 [&::-webkit-details-marker]:hidden">
                <Icone className={cn("size-5", cor)} />
                <h2 className="text-lg font-bold">{g.titulo}</h2>
                <span className="bg-muted rounded-full px-2 text-xs tabular-nums">{g.linhas.length}</span>
                <ChevronDown className="text-muted-foreground ml-auto size-5 transition-transform group-open:rotate-180" />
              </summary>

              {/* computador: tabela */}
              <ul className="bg-card mt-2 hidden divide-y rounded-xl border shadow-xs md:block">
                {g.linhas.map((l) => (
                  <li
                    key={l.id}
                    className={cn(
                      "grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto_auto] items-center gap-4 px-4 py-2.5",
                      l.concluida && "opacity-70",
                    )}
                  >
                    <div className="min-w-0">
                      <Link href={`/clientes/${l.clienteId}`} className="block truncate font-semibold hover:underline">
                        {l.cliente}
                      </Link>
                      <div className="text-muted-foreground flex items-center gap-1 truncate text-xs">
                        <MapPin className="size-3 shrink-0" />
                        {l.local || "Sem município"}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                        {l.prioritaria && <SeloPrioridade />}
                        <span className="truncate">{l.titulo}</span>
                      </div>
                      <div className="text-muted-foreground truncate text-xs">
                        {l.responsavel && (
                          <span className="text-foreground/80 mr-1 inline-flex items-center gap-1 align-middle">
                            <Avatar nome={l.responsavel} className="size-4 text-[0.5rem]" />
                            {l.responsavel} ·
                          </span>
                        )}
                        {l.subtitulo}
                      </div>
                    </div>
                    <Selo l={l} />
                    <div className="flex items-center gap-2">
                      <Acoes l={l} autor={autor} />
                    </div>
                  </li>
                ))}
              </ul>

              {/* celular: cartões */}
              <ol className="mt-2 space-y-3 md:hidden">
                {g.linhas.map((l, i) => (
                  <li
                    key={l.id}
                    className={cn("bg-card rounded-xl border p-3.5 shadow-xs", l.concluida && "opacity-70")}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                          g.chave === "atrasadas" ? "bg-perigo-suave text-perigo" : "bg-muted",
                        )}
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/clientes/${l.clienteId}`} className="font-semibold">
                            {l.cliente}
                          </Link>
                          <Selo l={l} />
                        </div>
                        <div className="text-muted-foreground flex items-center gap-1 text-xs">
                          <MapPin className="size-3" />
                          {l.local || "Sem município"}
                        </div>
                        {l.prioritaria && (
                          <div className="mt-1">
                            <SeloPrioridade />
                          </div>
                        )}
                        <div className="mt-1 text-sm">{l.titulo}</div>
                        {l.subtitulo && <div className="text-muted-foreground text-xs">{l.subtitulo}</div>}
                        {l.responsavel && (
                          <div className="text-muted-foreground mt-0.5 text-xs">Com {l.responsavel}</div>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Acoes l={l} autor={autor} largo />
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          );
        })}
    </div>
  );
}
