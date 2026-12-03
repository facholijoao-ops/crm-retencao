import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";

import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { StatusCliente } from "@/lib/database.types";
import { diasDesde, formatarData, formatarNumero, ROTULO_STATUS } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Clientes" };

const POR_PAGINA = 50;
const STATUS: StatusCliente[] = ["em_risco", "inativo", "ativo"];

type Busca = { status?: string; q?: string; regiao?: string; vendedor?: string; pagina?: string };

function limparBusca(q: string) {
  // tira caracteres que têm significado no filtro do PostgREST
  return q.replace(/[,()%*\\:"']/g, " ").trim().slice(0, 60);
}

export default async function PaginaClientes({ searchParams }: PageProps<"/clientes">) {
  const usuario = await usuarioAtual();
  const busca = (await searchParams) as Busca;
  const supabase = await criarClienteServidor();

  const status = STATUS.includes(busca.status as StatusCliente) ? (busca.status as StatusCliente) : undefined;
  const q = limparBusca(busca.q ?? "");
  const pagina = Math.max(1, Number(busca.pagina) || 1);
  const veOutros = usuario.perfil !== "vendedor";

  // A RLS já limita o que cada perfil enxerga; os filtros aqui são só de tela.
  let consulta = supabase.from("clientes").select("*", { count: "exact" });
  if (status) consulta = consulta.eq("status", status);
  if (q) consulta = consulta.or(`nome.ilike.%${q}%,cidade.ilike.%${q}%,codigo_erp.ilike.%${q}%`);
  if (veOutros && busca.regiao) consulta = consulta.eq("regiao_id", busca.regiao);
  if (veOutros && busca.vendedor === "sem") consulta = consulta.is("vendedor_id", null);
  else if (veOutros && busca.vendedor) consulta = consulta.eq("vendedor_id", busca.vendedor);
  consulta = status
    ? consulta.order("ultima_compra", { ascending: true, nullsFirst: true }).order("nome")
    : consulta.order("nome");

  const [{ data: clientes, count }, contagens, { data: usuarios }, { data: regioes }] = await Promise.all([
    consulta.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    Promise.all(
      STATUS.map(async (s) => {
        const { count: c } = await supabase.from("clientes").select("id", { count: "exact", head: true }).eq("status", s);
        return [s, c ?? 0] as const;
      }),
    ),
    veOutros
      ? supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome")
      : Promise.resolve({ data: [] as { id: string; nome: string; perfil: string; regiao_id: string | null; ativo: boolean }[] }),
    usuario.perfil === "gerencia"
      ? supabase.from("regioes").select("id, nome").order("nome")
      : Promise.resolve({ data: [] as { id: string; nome: string }[] }),
  ]);

  const nomeUsuario = new Map((usuarios ?? []).map((u) => [u.id, u.nome]));
  const nomeRegiao = new Map((regioes ?? []).map((r) => [r.id, r.nome]));
  const vendedores = (usuarios ?? []).filter(
    (u) => u.perfil === "vendedor" && (!busca.regiao || u.regiao_id === busca.regiao),
  );
  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const titulo =
    usuario.perfil === "vendedor" ? "Minha carteira" : usuario.perfil === "chefe" ? "Clientes da região" : "Clientes";

  function href(extra: Partial<Busca>) {
    const p = new URLSearchParams();
    const tudo = { status, q: q || undefined, regiao: busca.regiao, vendedor: busca.vendedor, ...extra };
    for (const [k, v] of Object.entries(tudo)) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `/clientes?${s}` : "/clientes";
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">{titulo}</h1>
        <span className="text-muted-foreground text-sm">{formatarNumero(total)} clientes</span>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <Link
          href={href({ status: undefined, pagina: undefined })}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm whitespace-nowrap",
            !status && "bg-primary text-primary-foreground border-primary",
          )}
        >
          Todos
        </Link>
        {contagens.map(([s, c]) => (
          <Link
            key={s}
            href={href({ status: s, pagina: undefined })}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm whitespace-nowrap",
              status === s && "bg-primary text-primary-foreground border-primary",
            )}
          >
            {ROTULO_STATUS[s]} · {formatarNumero(c)}
          </Link>
        ))}
      </div>

      <form className="flex flex-col gap-2 sm:flex-row" action="/clientes">
        {status && <input type="hidden" name="status" value={status} />}
        <div className="relative flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input name="q" defaultValue={q} placeholder="Buscar por nome, cidade ou código" className="pl-9" />
        </div>
        {usuario.perfil === "gerencia" && (
          <NativeSelect name="regiao" defaultValue={busca.regiao ?? ""} className="sm:w-52" aria-label="Região">
            <option value="">Todas as regiões</option>
            {(regioes ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </NativeSelect>
        )}
        {veOutros && (
          <NativeSelect name="vendedor" defaultValue={busca.vendedor ?? ""} className="sm:w-52" aria-label="Vendedor">
            <option value="">Todos os vendedores</option>
            <option value="sem">Sem vendedor</option>
            {vendedores.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nome}
                {v.ativo ? "" : " (desligado)"}
              </option>
            ))}
          </NativeSelect>
        )}
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>

      <Card className="gap-0 py-0">
        {(clientes ?? []).length === 0 ? (
          <p className="text-muted-foreground p-6 text-center text-sm">Nenhum cliente encontrado.</p>
        ) : (
          <ul className="divide-y">
            {(clientes ?? []).map((c) => {
              const dias = diasDesde(c.ultima_compra);
              return (
                <li key={c.id}>
                  <Link href={`/clientes/${c.id}`} className="hover:bg-muted/50 flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{c.nome}</span>
                        <StatusBadge status={c.status} />
                      </div>
                      <div className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
                        <span>{[c.cidade, c.uf].filter(Boolean).join("/") || "Sem cidade"}</span>
                        {c.cultura && <span className="capitalize">{c.cultura}</span>}
                        <span>
                          Última compra {formatarData(c.ultima_compra)}
                          {dias !== null && ` (há ${dias} dias)`}
                        </span>
                        {veOutros && <span>{c.vendedor_id ? nomeUsuario.get(c.vendedor_id) ?? "—" : "Sem vendedor"}</span>}
                        {usuario.perfil === "gerencia" && <span>{nomeRegiao.get(c.regiao_id)}</span>}
                      </div>
                    </div>
                    <ChevronRight className="text-muted-foreground size-4 shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {paginas > 1 && (
        <div className="flex items-center justify-between text-sm">
          <Button asChild variant="outline" size="sm" className={cn(pagina <= 1 && "pointer-events-none opacity-50")}>
            <Link href={href({ pagina: String(pagina - 1) })}>Anterior</Link>
          </Button>
          <span className="text-muted-foreground">
            Página {pagina} de {paginas}
          </span>
          <Button asChild variant="outline" size="sm" className={cn(pagina >= paginas && "pointer-events-none opacity-50")}>
            <Link href={href({ pagina: String(pagina + 1) })}>Próxima</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
