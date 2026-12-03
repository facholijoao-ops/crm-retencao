"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Phone,
  PhoneMissed,
  RotateCcw,
  Tag,
  User,
  X,
  type LucideIcon,
} from "lucide-react";

import { registrarContato } from "@/app/(app)/acoes-contato";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ResultadoContato, TipoContato } from "@/lib/database.types";
import { hojeBr, somarDias } from "@/lib/formato";
import { cn } from "@/lib/utils";

type Props = {
  cliente: { id: string; nome: string };
  autor: string;
  /** o cliente tem tarefa aberta (muda o texto do botão e esconde "próximo contato" quando não conclui) */
  temTarefa: boolean;
  rotulo?: string;
  icone?: React.ReactNode;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
};

const CANAIS: [TipoContato, string, LucideIcon][] = [
  ["ligacao", "Ligação", Phone],
  ["whatsapp", "WhatsApp", MessageCircle],
  ["visita", "Visita", MapPin],
];

const RESULTADOS: [ResultadoContato, string, LucideIcon][] = [
  ["conversou", "Conversou", CheckCircle2],
  ["sem_resposta", "Sem resposta", PhoneMissed],
  ["precisa_retornar", "Precisa retornar", RotateCcw],
  ["outro", "Outro", MoreHorizontal],
];

const MOTIVOS = [
  "Apresentar proposta",
  "Retornar ligação",
  "Visita técnica",
  "Acompanhar pedido",
  "Renovação da safra",
];

function horaBr() {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(
    new Date(),
  );
}

function lerRascunho(chave: string): string {
  try {
    return localStorage.getItem(chave) ?? "";
  } catch {
    return "";
  }
}

function gravarRascunho(chave: string, texto: string) {
  try {
    if (texto) localStorage.setItem(chave, texto);
    else localStorage.removeItem(chave);
  } catch {
    // sem armazenamento (aba anônima): segue sem rascunho
  }
}

/** Botão + painel "Registro rápido de contato" (mockup): lateral no computador, de baixo no celular. */
export function RegistroContato({
  cliente,
  autor,
  temTarefa,
  rotulo = "Registrar contato",
  icone,
  variant = "default",
  size = "default",
  className,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={() => setAberto(true)}>
        {icone}
        {rotulo}
      </Button>
      {aberto && (
        <Painel
          cliente={cliente}
          autor={autor}
          temTarefa={temTarefa}
          fechar={(msg) => {
            setAberto(false);
            if (msg) setAviso(msg);
          }}
        />
      )}
      {aviso && (
        <div
          role="status"
          className="bg-foreground text-background fixed inset-x-4 bottom-20 z-[60] mx-auto max-w-md rounded-lg px-4 py-3 text-sm shadow-lg md:bottom-6"
        >
          {aviso}
        </div>
      )}
    </>
  );
}

function Painel({
  cliente,
  autor,
  temTarefa,
  fechar,
}: {
  cliente: Props["cliente"];
  autor: string;
  temTarefa: boolean;
  fechar: (mensagem?: string) => void;
}) {
  const router = useRouter();
  const chaveRascunho = `crm:rascunho-contato:${cliente.id}`;
  const hoje = hojeBr();
  const [canal, setCanal] = useState<TipoContato>("ligacao");
  const [resultado, setResultado] = useState<ResultadoContato>("conversou");
  const [observacao, setObservacao] = useState(() => lerRascunho(chaveRascunho));
  const [data, setData] = useState(hoje);
  const [hora, setHora] = useState(horaBr);
  const [marcar, setMarcar] = useState(false);
  const [proximaData, setProximaData] = useState(somarDias(hoje, 7));
  const [motivo, setMotivo] = useState(MOTIVOS[0]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const primeiroBotao = useRef<HTMLButtonElement>(null);
  const fecharRef = useRef(fechar);
  useEffect(() => {
    fecharRef.current = fechar;
  });

  const concluiTarefa = temTarefa && resultado !== "sem_resposta";
  const podeMarcar = !(temTarefa && resultado === "sem_resposta");

  useEffect(() => {
    primeiroBotao.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && fecharRef.current();
    window.addEventListener("keydown", esc);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = overflow;
    };
  }, []);

  function salvar() {
    setErro(null);
    iniciar(async () => {
      const r = await registrarContato({
        clienteId: cliente.id,
        tipo: canal,
        resultado,
        observacao: observacao.trim() || undefined,
        data: `${data}T${hora}:00-03:00`,
        proximo: marcar && podeMarcar ? { data: proximaData, motivo: motivo.trim() || "Recontato" } : undefined,
      });
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      gravarRascunho(chaveRascunho, "");
      router.refresh();
      fechar(r.mensagem);
    });
  }

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="titulo-registro">
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/40" onClick={() => fechar()} />
      <div
        className={cn(
          "bg-background absolute inset-x-0 bottom-0 flex max-h-[94dvh] flex-col rounded-t-2xl shadow-2xl",
          "md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[32rem] md:rounded-none md:rounded-l-2xl",
        )}
      >
        <div className="bg-muted-foreground/30 mx-auto mt-2 h-1.5 w-12 rounded-full md:hidden" />
        <div className="flex items-start justify-between gap-3 px-5 pt-4 md:px-6 md:pt-6">
          <div>
            <h2 id="titulo-registro" className="text-xl font-bold md:text-2xl">
              Registro rápido de contato
            </h2>
            <p className="text-muted-foreground text-sm">
              {temTarefa ? "Registre o contato e conclua a tarefa." : "Registre o contato com o cliente."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fechar()}
            className="hover:bg-muted rounded-md p-1.5"
            aria-label="Fechar"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 md:px-6">
          <div className="space-y-2">
            <Linha icone={User} rotulo="Cliente" valor={cliente.nome} />
            <Linha icone={User} rotulo="Responsável" valor={autor} />
            <div className="grid grid-cols-2 gap-2">
              <label className="bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2">
                <Calendar className="text-muted-foreground size-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="text-muted-foreground block text-xs">Data</span>
                  <input
                    type="date"
                    value={data}
                    max={hoje}
                    onChange={(e) => setData(e.target.value || hoje)}
                    className="w-full bg-transparent font-semibold outline-none"
                  />
                </span>
              </label>
              <label className="bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2">
                <Clock className="text-muted-foreground size-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="text-muted-foreground block text-xs">Hora</span>
                  <input
                    type="time"
                    value={hora}
                    onChange={(e) => setHora(e.target.value || horaBr())}
                    className="w-full bg-transparent font-semibold outline-none"
                  />
                </span>
              </label>
            </div>
          </div>

          <Grupo titulo="Canal do contato">
            <div className="grid grid-cols-3 gap-2">
              {CANAIS.map(([valor, nome, Icone], i) => (
                <Opcao
                  key={valor}
                  ref={i === 0 ? primeiroBotao : undefined}
                  ativo={canal === valor}
                  onClick={() => setCanal(valor)}
                  icone={<Icone className="size-5" />}
                  rotulo={nome}
                />
              ))}
            </div>
          </Grupo>

          <Grupo titulo="Resultado do contato">
            <div className="grid grid-cols-4 gap-2">
              {RESULTADOS.map(([valor, nome, Icone]) => (
                <Opcao
                  key={valor}
                  ativo={resultado === valor}
                  onClick={() => setResultado(valor)}
                  icone={<Icone className="size-5" />}
                  rotulo={nome}
                  compacto
                />
              ))}
            </div>
            {temTarefa && resultado === "sem_resposta" && (
              <p className="text-muted-foreground mt-2 text-sm">
                Sem resposta não conclui a tarefa: ela continua aberta até alguém conversar com o cliente.
              </p>
            )}
          </Grupo>

          <Grupo
            titulo={
              <>
                Observação <span className="text-muted-foreground font-normal">(opcional)</span>
              </>
            }
          >
            <textarea
              value={observacao}
              onChange={(e) => {
                setObservacao(e.target.value);
                gravarRascunho(chaveRascunho, e.target.value);
              }}
              rows={3}
              maxLength={1000}
              placeholder="Ex.: falamos da renovação; vai confirmar o volume até sexta."
              className="border-input focus-visible:ring-ring/50 w-full rounded-lg border bg-transparent px-3 py-2 text-base outline-none focus-visible:ring-[3px]"
            />
            <p className="bg-sucesso-suave text-sucesso mt-2 flex items-center gap-2 rounded-md px-3 py-1.5 text-xs">
              <CheckCircle2 className="size-4" /> O texto fica guardado neste aparelho se a internet cair.
            </p>
          </Grupo>

          {podeMarcar && (
            <div className="space-y-3 border-t pt-4">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-semibold">
                  <Calendar className="size-5" /> Marcar próximo contato
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={marcar}
                  onChange={(e) => setMarcar(e.target.checked)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    "relative h-7 w-12 rounded-full transition-colors",
                    "peer-focus-visible:ring-ring/50 peer-focus-visible:ring-[3px]",
                    marcar ? "bg-primary" : "bg-muted-foreground/30",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-1 size-5 rounded-full bg-white shadow transition-all",
                      marcar ? "left-6" : "left-1",
                    )}
                  />
                </span>
              </label>
              {marcar && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2">
                    <Calendar className="text-muted-foreground size-5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="text-muted-foreground block text-xs">Próxima data</span>
                      <input
                        type="date"
                        value={proximaData}
                        min={somarDias(hoje, 1)}
                        onChange={(e) => setProximaData(e.target.value)}
                        className="w-full bg-transparent font-semibold outline-none"
                      />
                    </span>
                  </label>
                  <label className="bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2">
                    <Tag className="text-muted-foreground size-5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="text-muted-foreground block text-xs">Motivo</span>
                      <input
                        list="motivos-contato"
                        value={motivo}
                        maxLength={120}
                        onChange={(e) => setMotivo(e.target.value)}
                        className="w-full bg-transparent font-semibold outline-none"
                      />
                      <datalist id="motivos-contato">
                        {MOTIVOS.map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>
                    </span>
                  </label>
                </div>
              )}
            </div>
          )}

          {erro && <Alert variant="destructive">{erro}</Alert>}
        </div>

        <div className="grid grid-cols-[auto_1fr] gap-2 border-t px-5 py-4 md:px-6">
          <Button type="button" variant="outline" size="lg" onClick={() => fechar()} disabled={salvando}>
            Cancelar
          </Button>
          <Button type="button" size="lg" onClick={salvar} disabled={salvando}>
            <CheckCircle2 />
            {salvando ? "Salvando…" : concluiTarefa ? "Salvar e concluir tarefa" : "Salvar contato"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Linha({ icone: Icone, rotulo, valor }: { icone: LucideIcon; rotulo: string; valor: string }) {
  return (
    <div className="bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2">
      <Icone className="text-muted-foreground size-5 shrink-0" />
      <div className="min-w-0">
        <div className="text-muted-foreground text-xs">{rotulo}</div>
        <div className="truncate font-semibold">{valor}</div>
      </div>
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 font-semibold">{titulo}</h3>
      {children}
    </div>
  );
}

function Opcao({
  ativo,
  onClick,
  icone,
  rotulo,
  compacto,
  ref,
}: {
  ativo: boolean;
  onClick: () => void;
  icone: React.ReactNode;
  rotulo: string;
  compacto?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "relative flex flex-col items-center justify-center gap-1 rounded-lg border text-center leading-tight transition-colors",
        compacto ? "min-h-[4.5rem] px-1 py-2 text-xs sm:text-sm" : "min-h-16 px-2 py-2.5 text-sm sm:text-base",
        ativo
          ? "border-primary bg-sucesso-suave text-primary font-semibold"
          : "bg-muted/60 text-foreground/80 hover:bg-muted border-transparent",
      )}
    >
      {ativo && (
        <span className="bg-primary text-primary-foreground absolute top-1 right-1 rounded-full p-0.5">
          <Check className="size-3" />
        </span>
      )}
      {icone}
      {rotulo}
    </button>
  );
}
