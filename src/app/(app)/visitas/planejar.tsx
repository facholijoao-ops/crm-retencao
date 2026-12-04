"use client";

import { useState, useTransition } from "react";
import { CalendarPlus, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

import { cancelarVisita, planejarVisita } from "./acoes";

type Opcao = { id: string; nome: string };
type ClienteOpcao = { id: string; nome: string; cidade: string; vendedor_id: string | null };

/** Planejar visita: cliente, dia, tipo e (para chefe/gerência) quem vai. */
export function FormPlanejar({
  clientes,
  vendedores,
  hoje,
  clienteFixo,
  compacto,
}: {
  clientes: ClienteOpcao[];
  /** só para chefe e gerência */
  vendedores?: Opcao[];
  hoje: string;
  clienteFixo?: ClienteOpcao;
  compacto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [cliente, setCliente] = useState<ClienteOpcao | null>(clienteFixo ?? null);
  const [data, setData] = useState(hoje);
  const [tipo, setTipo] = useState<"comercial" | "tecnica">("comercial");
  const [vendedor, setVendedor] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  const termo = busca.trim().toLowerCase();
  const achados = termo
    ? clientes.filter((c) => c.nome.toLowerCase().includes(termo) || c.cidade.toLowerCase().includes(termo)).slice(0, 6)
    : [];

  if (!aberto)
    return (
      <Button
        variant={compacto ? "outline" : "default"}
        size={compacto ? "sm" : "default"}
        onClick={() => setAberto(true)}
      >
        <CalendarPlus /> Planejar visita
      </Button>
    );

  return (
    <form
      className="bg-card w-full space-y-3 rounded-xl border p-4 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!cliente) return setMsg({ ok: false, texto: "Escolha o cliente." });
        iniciar(async () => {
          const r = await planejarVisita({
            cliente_id: cliente.id,
            data,
            tipo,
            usuario_id: vendedor || cliente.vendedor_id || null,
          });
          setMsg(r ? { ok: r.ok, texto: r.mensagem } : null);
          if (r?.ok && !clienteFixo) {
            setCliente(null);
            setBusca("");
          }
        });
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Planejar visita</h2>
        <button
          type="button"
          onClick={() => setAberto(false)}
          aria-label="Fechar"
          className="hover:bg-muted rounded p-1"
        >
          <X className="size-4" />
        </button>
      </div>
      {clienteFixo ? null : cliente ? (
        <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <span className="flex-1 font-medium">{cliente.nome}</span>
          <button type="button" className="text-primary text-xs" onClick={() => setCliente(null)}>
            trocar
          </button>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="relative">
            <Search className="text-muted-foreground absolute top-2.5 left-3 size-4" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Cliente (nome ou cidade)"
              className="pl-9"
              aria-label="Cliente"
              autoFocus
            />
          </div>
          {achados.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {achados.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="hover:bg-muted w-full px-3 py-2 text-left text-sm"
                    onClick={() => {
                      setCliente(c);
                      if (c.vendedor_id && vendedores?.some((v) => v.id === c.vendedor_id)) setVendedor(c.vendedor_id);
                    }}
                  >
                    <span className="font-medium">{c.nome}</span>
                    <span className="text-muted-foreground"> · {c.cidade || "—"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className={cn("grid gap-2", vendedores ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Dia</span>
          <Input type="date" value={data} min={hoje} onChange={(e) => setData(e.target.value)} required />
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Tipo</span>
          <NativeSelect value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} className="h-9">
            <option value="comercial">Comercial</option>
            <option value="tecnica">Técnica / agronômica</option>
          </NativeSelect>
        </label>
        {vendedores && (
          <label className="space-y-1">
            <span className="text-muted-foreground text-xs">Quem vai</span>
            <NativeSelect value={vendedor} onChange={(e) => setVendedor(e.target.value)} className="h-9">
              <option value="">Representante do cliente</option>
              {vendedores.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nome}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pendente}>
          {pendente ? "Salvando…" : "Planejar"}
        </Button>
        {msg && (
          <p role="status" className={cn("text-sm", msg.ok ? "text-primary" : "text-destructive")}>
            {msg.texto}
          </p>
        )}
      </div>
    </form>
  );
}

export function BotaoCancelarVisita({ id }: { id: string }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await cancelarVisita(id);
            if (!r?.ok) setErro(r?.mensagem ?? "Não foi possível cancelar.");
          })
        }
        className="text-muted-foreground hover:text-perigo text-xs underline-offset-2 hover:underline"
      >
        {pendente ? "cancelando…" : "cancelar"}
      </button>
      {erro && <span className="text-destructive text-xs">{erro}</span>}
    </>
  );
}
