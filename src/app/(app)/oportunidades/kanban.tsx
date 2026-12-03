"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CalendarDays, Receipt } from "lucide-react";

import { Avatar } from "@/components/avatar";
import type { EtapaFunil, MotivoPerda } from "@/lib/database.types";
import { formatarData, formatarMoeda, formatarMoedaCurta } from "@/lib/formato";
import { ROTULO_MOTIVO } from "@/lib/funil";
import { cn } from "@/lib/utils";

import { moverEtapa } from "./acoes";
import type { CartaoOportunidade } from "./dados";
import { DialogoPerda } from "./dialogo-perda";

const COR_TIPO = {
  aberta: "border-t-primary/60",
  ganho: "border-t-sucesso",
  perdido: "border-t-perigo",
} as const;

function Cartao({
  c,
  hoje,
  mostrarVendedor,
  arrastando,
}: {
  c: CartaoOportunidade;
  hoje: string;
  mostrarVendedor: boolean;
  arrastando?: boolean;
}) {
  const atrasada = c.data_prevista && c.data_prevista < hoje;
  return (
    <div
      className={cn(
        "bg-card rounded-lg border p-3 text-sm shadow-xs",
        arrastando && "ring-primary rotate-1 shadow-lg ring-2",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{c.cliente}</div>
          <div className="text-muted-foreground truncate text-xs">{c.titulo || c.cidade || `Nº ${c.numero}`}</div>
        </div>
        {mostrarVendedor && (
          <span title={c.vendedor}>
            <Avatar nome={c.vendedor} className="size-6 text-[0.6rem]" />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="font-semibold tabular-nums">{formatarMoeda(c.valor_previsto)}</span>
        {c.motivo_perda ? (
          <span className="bg-perigo-suave text-perigo rounded px-1.5 py-0.5 text-xs">
            {ROTULO_MOTIVO[c.motivo_perda]}
          </span>
        ) : c.compra_id ? (
          <span className="bg-sucesso-suave text-sucesso inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs">
            <Receipt className="size-3" /> Faturado
          </span>
        ) : (
          c.data_prevista && (
            <span
              className={cn(
                "inline-flex items-center gap-1 text-xs tabular-nums",
                atrasada ? "text-perigo" : "text-muted-foreground",
              )}
            >
              <CalendarDays className="size-3" />
              {formatarData(c.data_prevista).slice(0, 5)}
            </span>
          )
        )}
      </div>
    </div>
  );
}

function CartaoArrastavel(props: {
  c: CartaoOportunidade;
  hoje: string;
  mostrarVendedor: boolean;
  recemArrastado: () => boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: props.c.id });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      aria-roledescription="cartão arrastável"
      className={cn(
        "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]",
        isDragging && "opacity-30",
      )}
    >
      <Link
        href={`/oportunidades/${props.c.id}`}
        draggable={false}
        onClick={(e) => props.recemArrastado() && e.preventDefault()}
        className="block"
      >
        <Cartao {...props} />
      </Link>
    </div>
  );
}

function Coluna({
  etapa,
  cartoes,
  children,
}: {
  etapa: EtapaFunil;
  cartoes: CartaoOportunidade[];
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: etapa.id });
  const total = cartoes.reduce((s, c) => s + c.valor_previsto, 0);
  return (
    <section
      ref={setNodeRef}
      className={cn(
        "bg-muted/50 flex w-[82vw] max-w-72 shrink-0 snap-start flex-col rounded-xl border border-t-4 sm:w-72",
        COR_TIPO[etapa.tipo],
        isOver && "bg-accent ring-primary ring-2",
      )}
    >
      <header className="flex items-baseline justify-between gap-2 px-3 pt-2.5 pb-2">
        <h2 className="font-semibold">
          {etapa.nome}{" "}
          <span className="text-muted-foreground text-sm font-normal tabular-nums">({cartoes.length})</span>
        </h2>
        <span className="text-muted-foreground text-sm font-medium tabular-nums">{formatarMoedaCurta(total)}</span>
      </header>
      <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-3 md:max-h-[calc(100dvh-16rem)]">
        {children}
        {cartoes.length === 0 && (
          <p className="text-muted-foreground rounded-lg border border-dashed px-3 py-6 text-center text-xs">
            Arraste uma oportunidade para cá
          </p>
        )}
      </div>
    </section>
  );
}

export function Kanban({
  etapas,
  cartoes: iniciais,
  hoje,
  mostrarVendedor,
}: {
  etapas: EtapaFunil[];
  cartoes: CartaoOportunidade[];
  hoje: string;
  mostrarVendedor: boolean;
}) {
  const [cartoes, setCartoes] = useState(iniciais);
  const [ativo, setAtivo] = useState<string | null>(null);
  const [perda, setPerda] = useState<{ id: string; etapa: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciar] = useTransition();
  // depois de soltar, o navegador ainda manda um clique no cartão: não abrir a oportunidade
  const soltouEm = useRef(0);
  const recemArrastado = () => Date.now() - soltouEm.current < 300;
  // sincroniza quando o servidor manda dados novos (filtro trocado, revalidação)
  const [base, setBase] = useState(iniciais);
  if (base !== iniciais) {
    setBase(iniciais);
    setCartoes(iniciais);
  }

  const sensores = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const etapa = new Map(etapas.map((e) => [e.id, e]));
  const visiveis = etapas.filter((e) => e.ativa || cartoes.some((c) => c.etapa_id === e.id));

  function mover(id: string, etapaId: string, motivo?: MotivoPerda, obs?: string) {
    const antes = cartoes;
    setErro(null);
    setCartoes((cs) => cs.map((c) => (c.id === id ? { ...c, etapa_id: etapaId, motivo_perda: motivo ?? null } : c)));
    iniciar(async () => {
      const r = await moverEtapa({ id, etapa_id: etapaId, motivo_perda: motivo ?? null, obs_perda: obs ?? null });
      if (!r?.ok) {
        setCartoes(antes);
        setErro(r?.mensagem ?? "Não foi possível mover.");
      }
    });
  }

  function aoSoltar(e: DragEndEvent) {
    setAtivo(null);
    soltouEm.current = Date.now();
    const destino = e.over?.id ? String(e.over.id) : null;
    const id = String(e.active.id);
    const atual = cartoes.find((c) => c.id === id);
    if (!destino || !atual || atual.etapa_id === destino) return;
    if (etapa.get(destino)?.tipo === "perdido") setPerda({ id, etapa: destino });
    else mover(id, destino);
  }

  const arrastado = ativo ? cartoes.find((c) => c.id === ativo) : null;

  return (
    <>
      {erro && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-lg px-4 py-2 text-sm">
          {erro}
        </p>
      )}
      <DndContext
        sensors={sensores}
        onDragStart={(e: DragStartEvent) => setAtivo(String(e.active.id))}
        onDragEnd={aoSoltar}
        onDragCancel={() => setAtivo(null)}
      >
        <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 md:-mx-8 md:px-8">
          {visiveis.map((et) => {
            const daEtapa = cartoes.filter((c) => c.etapa_id === et.id);
            return (
              <Coluna key={et.id} etapa={et} cartoes={daEtapa}>
                {daEtapa.map((c) => (
                  <CartaoArrastavel
                    key={c.id}
                    c={c}
                    hoje={hoje}
                    mostrarVendedor={mostrarVendedor}
                    recemArrastado={recemArrastado}
                  />
                ))}
              </Coluna>
            );
          })}
        </div>
        <DragOverlay>
          {arrastado && <Cartao c={arrastado} hoje={hoje} mostrarVendedor={mostrarVendedor} arrastando />}
        </DragOverlay>
      </DndContext>
      {perda && (
        <DialogoPerda
          aoCancelar={() => setPerda(null)}
          aoConfirmar={(motivo, obs) => {
            mover(perda.id, perda.etapa, motivo, obs);
            setPerda(null);
          }}
        />
      )}
    </>
  );
}
