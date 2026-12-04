"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Camera,
  Check,
  CloudOff,
  CloudUpload,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Search,
  Sprout,
  Trash2,
  Wifi,
} from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TipoVisita } from "@/lib/database.types";
import {
  guardarNaFila,
  listarFila,
  pegarPosicao,
  reduzirFoto,
  sincronizar,
  tirarDaFila,
  type VisitaLocal,
} from "@/lib/fila-visitas";
import { formatarData } from "@/lib/formato";
import { criarClienteNavegador } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { duracao } from "@/lib/visitas";

type ClienteCampo = { id: string; nome: string; cidade: string };
type Planejada = {
  id: string;
  cliente_id: string;
  cliente_nome: string;
  cidade: string;
  planejada_para: string;
  tipo: TipoVisita;
  atrasada: boolean;
};

const MAX_FOTOS = 4;

function assinarOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function hora(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(
    new Date(iso),
  );
}

export function CampoVisitas({
  usuarioId,
  hoje,
  clientes,
  planejadas,
  clienteInicial,
}: {
  usuarioId: string;
  hoje: string;
  clientes: ClienteCampo[];
  planejadas: Planejada[];
  clienteInicial: string | null;
}) {
  const online = useSyncExternalStore(
    assinarOnline,
    () => navigator.onLine,
    () => true,
  );
  const [fila, setFila] = useState<VisitaLocal[]>([]);
  const [ativaId, setAtivaId] = useState<string | null>(null);
  // aberto pela ficha do cliente: já mostra o cliente para o check-in
  const [busca, setBusca] = useState(() =>
    clienteInicial && !planejadas.some((p) => p.cliente_id === clienteInicial)
      ? (clientes.find((c) => c.id === clienteInicial)?.nome ?? "")
      : "",
  );
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [gps, setGps] = useState(false);
  const [feitas, setFeitas] = useState<{ id: string; nome: string; tecnica: boolean }[]>([]);
  const supabase = useMemo(() => criarClienteNavegador(), []);

  const recarregar = useCallback(async () => {
    const f = await listarFila();
    setFila(f.filter((v) => v.usuario_id === usuarioId));
    return f;
  }, [usuarioId]);

  const enviar = useCallback(async () => {
    if (!navigator.onLine) return;
    setEnviando(true);
    try {
      const r = await sincronizar(supabase);
      if (r.erro && r.erro !== "Sem conexão.") setAviso({ ok: false, texto: `Não subiu: ${r.erro}` });
      else if (r.enviadas) setAviso({ ok: true, texto: `${r.enviadas} visita(s) enviadas para o sistema.` });
    } finally {
      setEnviando(false);
      await recarregar();
    }
  }, [supabase, recarregar]);

  // carrega a fila do celular e tenta subir o que ficou pendente
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fila vem do IndexedDB (sistema externo)
    recarregar().then((f) => {
      const andamento = f.find((v) => v.usuario_id === usuarioId && !v.checkout_em);
      if (andamento) setAtivaId(andamento.id);
      if (navigator.onLine && f.length) enviar();
    });
  }, [recarregar, enviar, usuarioId]);

  // sinal voltou: sobe a fila sozinho
  useEffect(() => {
    const voltou = () => enviar();
    window.addEventListener("online", voltou);
    return () => window.removeEventListener("online", voltou);
  }, [enviar]);

  const ativa = fila.find((v) => v.id === ativaId) ?? null;
  const naFila = new Set(fila.map((v) => v.id));
  const pendentes = fila.filter((v) => v.checkout_em).length;

  async function checkin(base: { id?: string; cliente_id: string; cliente_nome: string; tipo?: TipoVisita }) {
    setAviso(null);
    setGps(true);
    const pos = await pegarPosicao();
    setGps(false);
    const v: VisitaLocal = {
      id: base.id ?? crypto.randomUUID(),
      cliente_id: base.cliente_id,
      cliente_nome: base.cliente_nome,
      usuario_id: usuarioId,
      tipo: base.tipo ?? "comercial",
      checkin_em: new Date().toISOString(),
      checkin_lat: pos?.lat ?? null,
      checkin_lng: pos?.lng ?? null,
      checkin_precisao_m: pos?.precisao ?? null,
      checkout_em: null,
      checkout_lat: null,
      checkout_lng: null,
      anotacao: null,
      praga: null,
      recomendacao: null,
      produto_texto: null,
      fotos: [],
      fotos_enviadas: [],
      atualizada_local: new Date().toISOString(),
    };
    await guardarNaFila(v);
    await recarregar();
    setAtivaId(v.id);
    setBusca("");
    if (!pos) setAviso({ ok: false, texto: "Não deu para pegar o GPS. A visita foi registrada sem localização." });
    enviar();
  }

  async function atualizar(mudanca: Partial<VisitaLocal>) {
    if (!ativa) return;
    const nova = { ...ativa, ...mudanca };
    setFila((f) => f.map((v) => (v.id === nova.id ? nova : v)));
    await guardarNaFila(nova);
  }

  async function adicionarFotos(arquivos: FileList | null) {
    if (!ativa || !arquivos) return;
    const espaco = MAX_FOTOS - ativa.fotos.length;
    const novas = [];
    for (const a of Array.from(arquivos).slice(0, espaco)) {
      try {
        novas.push({ id: crypto.randomUUID(), imagem: await reduzirFoto(a) });
      } catch {
        setAviso({ ok: false, texto: "Não deu para ler uma das fotos." });
      }
    }
    await atualizar({ fotos: [...ativa.fotos, ...novas] });
  }

  async function checkout() {
    if (!ativa) return;
    setGps(true);
    const pos = await pegarPosicao();
    setGps(false);
    const fim = new Date().toISOString();
    await atualizar({ checkout_em: fim, checkout_lat: pos?.lat ?? null, checkout_lng: pos?.lng ?? null });
    setFeitas((f) => [{ id: ativa.id, nome: ativa.cliente_nome, tecnica: ativa.tipo === "tecnica" }, ...f]);
    setAtivaId(null);
    setAviso({
      ok: true,
      texto: navigator.onLine
        ? `Visita a ${ativa.cliente_nome} registrada.`
        : `Visita a ${ativa.cliente_nome} guardada no celular. Sobe sozinha quando voltar o sinal.`,
    });
    await enviar();
  }

  async function descartar() {
    if (!ativa) return;
    await tirarDaFila(ativa.id);
    setAtivaId(null);
    await recarregar();
  }

  const termo = busca.trim().toLowerCase();
  const encontrados = termo
    ? clientes.filter((c) => c.nome.toLowerCase().includes(termo) || c.cidade.toLowerCase().includes(termo)).slice(0, 8)
    : [];

  return (
    <div className="space-y-4">
      {/* situação da conexão e da fila */}
      <div
        className={cn(
          "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
          online ? "bg-card" : "border-alerta/40 bg-alerta-suave text-alerta",
        )}
        role="status"
      >
        {online ? <Wifi className="size-4" /> : <CloudOff className="size-4" />}
        <span className="flex-1">
          {online ? "Com internet" : "Sem internet: o registro fica guardado no celular"}
          {pendentes > 0 && ` · ${pendentes} visita(s) esperando para subir`}
        </span>
        {online && pendentes > 0 && (
          <Button size="sm" variant="outline" onClick={enviar} disabled={enviando}>
            {enviando ? <Loader2 className="animate-spin" /> : <CloudUpload />} Enviar
          </Button>
        )}
      </div>

      {aviso && (
        <Alert variant={aviso.ok ? "success" : "destructive"} className="text-sm">
          {aviso.texto}
        </Alert>
      )}

      {ativa ? (
        <section className="bg-card space-y-4 rounded-xl border p-4" aria-label="Visita em andamento">
          <div className="flex items-start gap-3">
            <span className="bg-sucesso-suave text-sucesso grid size-10 shrink-0 place-items-center rounded-full">
              <MapPin className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-muted-foreground text-xs">Visita em andamento</div>
              <div className="truncate text-lg font-semibold">{ativa.cliente_nome}</div>
              <div className="text-muted-foreground text-sm">
                Check-in às {hora(ativa.checkin_em)}
                {ativa.checkin_lat !== null
                  ? ` · GPS ok${ativa.checkin_precisao_m ? ` (±${ativa.checkin_precisao_m} m)` : ""}`
                  : " · sem GPS"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo da visita">
            {(
              [
                ["comercial", "Comercial"],
                ["tecnica", "Técnica / agronômica"],
              ] as const
            ).map(([t, r]) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={ativa.tipo === t}
                onClick={() => atualizar({ tipo: t })}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-sm font-medium",
                  ativa.tipo === t ? "border-primary bg-accent text-accent-foreground" : "hover:bg-muted",
                )}
              >
                {r}
              </button>
            ))}
          </div>

          {ativa.tipo === "tecnica" && (
            <div className="bg-muted/40 space-y-3 rounded-lg border p-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Sprout className="text-primary size-4" /> Recomendação técnica
              </div>
              <label className="block space-y-1">
                <span className="text-muted-foreground text-xs">Praga, doença ou problema</span>
                <Input
                  value={ativa.praga ?? ""}
                  maxLength={200}
                  placeholder="Ex.: ferrugem asiática"
                  onChange={(e) => atualizar({ praga: e.target.value || null })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground text-xs">Recomendação</span>
                <textarea
                  value={ativa.recomendacao ?? ""}
                  maxLength={2000}
                  rows={2}
                  placeholder="O que foi recomendado ao produtor"
                  onChange={(e) => atualizar({ recomendacao: e.target.value || null })}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground text-xs">Produto indicado</span>
                <Input
                  value={ativa.produto_texto ?? ""}
                  maxLength={200}
                  placeholder="Ex.: fungicida X, 2 L/ha"
                  onChange={(e) => atualizar({ produto_texto: e.target.value || null })}
                />
              </label>
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-muted-foreground text-xs">Anotação</span>
            <textarea
              value={ativa.anotacao ?? ""}
              maxLength={4000}
              rows={3}
              placeholder="Como foi a visita, o que o cliente pediu"
              onChange={(e) => atualizar({ anotacao: e.target.value || null })}
              className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
            />
          </label>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {ativa.fotos.map((f) => (
                <div key={f.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- foto local (data URL) */}
                  <img src={f.imagem} alt="Foto da visita" className="size-20 rounded-md border object-cover" />
                  {!ativa.fotos_enviadas.includes(f.id) && (
                    <button
                      type="button"
                      aria-label="Tirar foto"
                      onClick={() => atualizar({ fotos: ativa.fotos.filter((x) => x.id !== f.id) })}
                      className="bg-card absolute -top-2 -right-2 rounded-full border p-1"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </div>
              ))}
              {ativa.fotos.length < MAX_FOTOS && (
                <label className="hover:bg-muted text-muted-foreground grid size-20 cursor-pointer place-items-center rounded-md border border-dashed text-xs">
                  <span className="flex flex-col items-center gap-1">
                    <Camera className="size-5" /> Foto
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      adicionarFotos(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>
            <p className="text-muted-foreground text-xs">Até {MAX_FOTOS} fotos (lavoura, praga, nota).</p>
          </div>

          <div className="flex gap-2">
            <Button size="lg" className="h-12 flex-1 text-base" onClick={checkout} disabled={gps}>
              {gps ? <Loader2 className="animate-spin" /> : <LogOut />} Fazer check-out
            </Button>
            {!ativa.fotos_enviadas.length && (
              <Button size="lg" variant="ghost" className="h-12" onClick={descartar} aria-label="Descartar visita">
                <Trash2 />
              </Button>
            )}
          </div>
        </section>
      ) : (
        <>
          {feitas.length > 0 && (
            <section className="bg-card rounded-xl border">
              <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Feitas agora</h2>
              <ul className="divide-y">
                {feitas.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <Check className="text-sucesso size-4" />
                    <span className="flex-1 truncate">{f.nome}</span>
                    {f.tecnica && online && !naFila.has(f.id) && (
                      <a href={`/oportunidades/nova?visita=${f.id}`} className="text-primary text-xs font-medium">
                        Criar oportunidade
                      </a>
                    )}
                    {naFila.has(f.id) && <span className="text-muted-foreground text-xs">no celular</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="bg-card rounded-xl border">
            <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Planejadas para hoje</h2>
            {planejadas.filter((p) => !feitas.some((f) => f.id === p.id) && !naFila.has(p.id)).length === 0 ? (
              <p className="text-muted-foreground px-4 py-3 text-sm">
                Nenhuma visita planejada para hoje. Escolha o cliente abaixo para registrar uma visita.
              </p>
            ) : (
              <ul className="divide-y">
                {planejadas
                  .filter((p) => !feitas.some((f) => f.id === p.id) && !naFila.has(p.id))
                  .map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{p.cliente_nome}</div>
                        <div className="text-muted-foreground text-xs">
                          {p.cidade || "—"}
                          {p.atrasada && (
                            <span className="text-alerta"> · era para {formatarData(p.planejada_para)}</span>
                          )}
                          {p.tipo === "tecnica" && " · técnica"}
                        </div>
                      </div>
                      <Button size="sm" onClick={() => checkin(p)} disabled={gps}>
                        <LogIn /> Check-in
                      </Button>
                    </li>
                  ))}
              </ul>
            )}
          </section>

          <section className="bg-card space-y-2 rounded-xl border p-4">
            <h2 className="text-sm font-semibold">Visita sem planejamento</h2>
            <div className="relative">
              <Search className="text-muted-foreground absolute top-2.5 left-3 size-4" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome do cliente ou cidade"
                className="pl-9"
                aria-label="Buscar cliente"
              />
            </div>
            {encontrados.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {encontrados.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{c.nome}</div>
                      <div className="text-muted-foreground text-xs">{c.cidade || "—"}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={gps}
                      onClick={() => {
                        const p = planejadas.find((x) => x.cliente_id === c.id);
                        checkin(p ?? { cliente_id: c.id, cliente_nome: c.nome });
                      }}
                    >
                      <LogIn /> Check-in
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {termo && !encontrados.length && (
              <p className="text-muted-foreground text-sm">Nenhum cliente com esse nome na sua lista.</p>
            )}
          </section>

          {fila.filter((v) => v.checkout_em).length > 0 && (
            <section className="bg-card rounded-xl border">
              <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Guardadas no celular</h2>
              <ul className="divide-y">
                {fila
                  .filter((v) => v.checkout_em)
                  .map((v) => (
                    <li key={v.id} className="px-4 py-2.5 text-sm">
                      <div className="flex items-center gap-2">
                        <CloudOff className="text-muted-foreground size-4" />
                        <span className="flex-1 truncate">{v.cliente_nome}</span>
                        <span className="text-muted-foreground text-xs">
                          {hora(v.checkin_em)}–{hora(v.checkout_em)} · {duracao(v.checkin_em, v.checkout_em)}
                        </span>
                      </div>
                      {v.erro && <p className="text-destructive mt-1 text-xs">{v.erro}</p>}
                    </li>
                  ))}
              </ul>
            </section>
          )}
          <p className="text-muted-foreground text-center text-xs">Hoje: {formatarData(hoje)}</p>
        </>
      )}
    </div>
  );
}
