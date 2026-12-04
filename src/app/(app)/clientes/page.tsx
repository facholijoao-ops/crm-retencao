import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUp, BadgeCheck, CalendarDays, ChevronRight, MapPin, Search, Users, X } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { CulturaIcone } from "@/components/cultura-icone";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { PontoStatus, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { StatusCliente } from "@/lib/database.types";
import { capitalizar, formatarData, formatarNumero, ROTULO_STATUS } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Clientes" };

const POR_PAGINA = 50;
const STATUS: StatusCliente[] = ["ativo", "em_risco", "inativo"];
const TOM = { ativo: "sucesso", em_risco: "alerta", inativo: "perigo" } as const;

type Busca = {
  status?: string;
  q?: string;
  regiao?: string;
  vendedor?: string;
  pagina?: string;
  ordem?: string;
  /** bom_sumido: bom pagador em risco ou inativo (prioridade máxima da régua) */
  segmento?: string;
};

function limparBusca(q: string) {
  // tira caracteres que têm significado no filtro do PostgREST
  return q.replace(/[,()%*\\:"']/g, " ").trim().slice(0, 60);
}

function porcentagem(parte: number, total: number) {
  return total ? `${Math.round((parte / total) * 100)}%` : "—";
}

export default async function PaginaClientes({ searchParams }: PageProps<"/clientes">) {
  const usuario = await usuarioAtual();
  const busca = (await searchParams) as Busca;
  const supabase = await criarClienteServidor();

  const status = STATUS.includes(busca.status as StatusCliente) ? (busca.status as StatusCliente) : undefined;
  const q = limparBusca(busca.q ?? "");
  const pagina = Math.max(1, Number(busca.pagina) || 1);
  const veOutros = usuario.perfil !== "vendedor";
  const regiaoFiltro = usuario.perfil === "gerencia" ? busca.regiao || undefined : undefined;
  const vendedorFiltro = veOutros ? busca.vendedor || undefined : undefined;
  // padrão: com filtro de status, quem está há mais tempo sem comprar vem primeiro
  const bomSumido = busca.segmento === "bom_sumido";
  const ordem = busca.ordem ?? (status || bomSumido ? "antiga" : "nome");

  // A RLS já limita o que cada perfil enxerga; os filtros aqui são só de tela.
  let consulta = supabase.from("clientes").select("*", { count: "exact" });
  if (status) consulta = consulta.eq("status", status);
  if (bomSumido) consulta = consulta.eq("bom_pagador", true).neq("status", "ativo");
  if (q) consulta = consulta.or(`nome.ilike.%${q}%,cidade.ilike.%${q}%,codigo_erp.ilike.%${q}%`);
  if (regiaoFiltro) consulta = consulta.eq("regiao_id", regiaoFiltro);
  if (vendedorFiltro === "sem") consulta = consulta.is("vendedor_id", null);
  else if (vendedorFiltro) consulta = consulta.eq("vendedor_id", vendedorFiltro);
  consulta =
    ordem === "antiga"
      ? consulta.order("ultima_compra", { ascending: true, nullsFirst: true }).order("nome")
      : ordem === "recente"
        ? consulta.order("ultima_compra", { ascending: false, nullsFirst: false }).order("nome")
        : consulta.order("nome");

  // contagens dos cartões respeitam região/vendedor/busca, mas não o status (o cartão é o filtro)
  const contar = async (s?: StatusCliente, sumidos = false) => {
    let c = supabase.from("clientes").select("id", { count: "exact", head: true });
    if (s) c = c.eq("status", s);
    if (sumidos) c = c.eq("bom_pagador", true).neq("status", "ativo");
    if (q) c = c.or(`nome.ilike.%${q}%,cidade.ilike.%${q}%,codigo_erp.ilike.%${q}%`);
    if (regiaoFiltro) c = c.eq("regiao_id", regiaoFiltro);
    if (vendedorFiltro === "sem") c = c.is("vendedor_id", null);
    else if (vendedorFiltro) c = c.eq("vendedor_id", vendedorFiltro);
    return (await c).count ?? 0;
  };

  const [{ data: clientes, count }, total, bonsSumidos, ...porStatus] = await Promise.all([
    consulta.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    contar(),
    contar(undefined, true),
    ...STATUS.map((s) => contar(s)),
  ]);
  const contagem = Object.fromEntries(STATUS.map((s, i) => [s, porStatus[i]])) as Record<StatusCliente, number>;

  const [{ data: usuarios }, { data: regioes }] = await Promise.all([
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
    (u) => u.perfil === "vendedor" && (!regiaoFiltro || u.regiao_id === regiaoFiltro),
  );
  const encontrados = count ?? 0;
  const paginas = Math.max(1, Math.ceil(encontrados / POR_PAGINA));
  const titulo =
    usuario.perfil === "vendedor"
      ? "Minha carteira"
      : usuario.perfil === "chefe"
        ? "Clientes da região"
        : usuario.perfil === "supervisor"
          ? "Clientes da equipe"
          : "Clientes";
  const subtitulo =
    usuario.perfil === "vendedor"
      ? "Quais clientes estão na minha carteira e quais precisam de atenção?"
      : usuario.perfil === "chefe"
        ? "Todos os clientes da sua região e quem precisa de atenção."
        : usuario.perfil === "supervisor"
          ? "A carteira dos representantes da sua equipe e quem precisa de atenção."
          : "Carteira de todas as regiões.";

  const atual: Busca = {
    status,
    q: q || undefined,
    regiao: regiaoFiltro,
    vendedor: vendedorFiltro,
    ordem: busca.ordem,
    segmento: bomSumido ? "bom_sumido" : undefined,
  };
  function href(extra: Partial<Busca>) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...atual, pagina: undefined, ...extra })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `/clientes?${s}` : "/clientes";
  }

  const chips: { rotulo: string; remover: string }[] = [];
  if (status) chips.push({ rotulo: `Situação: ${ROTULO_STATUS[status]}`, remover: href({ status: undefined }) });
  if (bomSumido) chips.push({ rotulo: "Bons pagadores sumidos", remover: href({ segmento: undefined }) });
  if (q) chips.push({ rotulo: `Busca: ${q}`, remover: href({ q: undefined }) });
  if (regiaoFiltro) chips.push({ rotulo: `Região: ${nomeRegiao.get(regiaoFiltro) ?? "?"}`, remover: href({ regiao: undefined }) });
  if (vendedorFiltro)
    chips.push({
      rotulo: `Representante: ${vendedorFiltro === "sem" ? "sem representante" : (nomeUsuario.get(vendedorFiltro) ?? "?")}`,
      remover: href({ vendedor: undefined }),
    });

  const proximaOrdem = ordem === "antiga" ? "recente" : "antiga";

  return (
    <div className="space-y-5">
      <PageHeader titulo={titulo} subtitulo={subtitulo} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          rotulo="Total de clientes"
          valor={formatarNumero(total)}
          icone={<Users />}
          href={href({ status: undefined })}
          ativo={!status}
        />
        {STATUS.map((s) => (
          <KpiCard
            key={s}
            rotulo={ROTULO_STATUS[s] + (s === "em_risco" ? "" : "s")}
            valor={formatarNumero(contagem[s])}
            extra={porcentagem(contagem[s], total)}
            tom={TOM[s]}
            icone={<PontoStatus status={s} />}
            href={href({ status: status === s ? undefined : s })}
            ativo={status === s}
          />
        ))}
      </div>

      {(bonsSumidos > 0 || bomSumido) && (
        <Link
          href={href({ segmento: bomSumido ? undefined : "bom_sumido", status: undefined })}
          className={cn(
            "bg-sucesso-suave border-sucesso/20 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-xs hover:shadow-md",
            bomSumido && "ring-primary ring-2",
          )}
        >
          <BadgeCheck className="text-sucesso size-5 shrink-0" />
          <span className="flex-1">
            <b className="tabular-nums">{formatarNumero(bonsSumidos)}</b>{" "}
            {bonsSumidos === 1 ? "bom pagador sumido" : "bons pagadores sumidos"}: sempre pagaram em dia e pararam de
            comprar. São a prioridade máxima da régua.
          </span>
          <span className="text-primary inline-flex items-center font-medium whitespace-nowrap">
            {bomSumido ? "Ver todos" : "Ver lista"}
            <ChevronRight className="size-4" />
          </span>
        </Link>
      )}

      <form action="/clientes" className="space-y-3">
        {bomSumido && <input type="hidden" name="segmento" value="bom_sumido" />}
        {status && <input type="hidden" name="status" value={status} />}
        {busca.ordem && <input type="hidden" name="ordem" value={busca.ordem} />}
        <div className="flex flex-col gap-2 md:flex-row">
          <div className="relative flex-1">
            <Search className="text-muted-foreground absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="Buscar cliente, código ou município…"
              className="bg-card h-11 pl-10"
            />
          </div>
          {usuario.perfil === "gerencia" && (
            <NativeSelect name="regiao" defaultValue={regiaoFiltro ?? ""} className="bg-card h-11 md:w-52" aria-label="Região">
              <option value="">Todas as regiões</option>
              {(regioes ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome}
                </option>
              ))}
            </NativeSelect>
          )}
          {veOutros && (
            <NativeSelect name="vendedor" defaultValue={vendedorFiltro ?? ""} className="bg-card h-11 md:w-52" aria-label="Vendedor">
              <option value="">Todos os representantes</option>
              <option value="sem">Sem representante</option>
              {vendedores.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nome}
                  {v.ativo ? "" : " (desligado)"}
                </option>
              ))}
            </NativeSelect>
          )}
          <Button type="submit" className="h-11">
            Buscar
          </Button>
        </div>
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <Link
                key={c.rotulo}
                href={c.remover}
                className="bg-accent text-accent-foreground inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm"
              >
                {c.rotulo} <X className="size-3.5" />
              </Link>
            ))}
            <Link href="/clientes" className="text-muted-foreground px-2 text-sm hover:underline">
              Limpar
            </Link>
          </div>
        )}
      </form>

      <div className="flex items-center justify-between">
        <span className="text-muted-foreground text-sm">
          {formatarNumero(encontrados)} {encontrados === 1 ? "cliente encontrado" : "clientes encontrados"}
        </span>
        <Link href={href({ ordem: proximaOrdem })} className="text-muted-foreground text-sm hover:underline md:hidden">
          {ordem === "antiga" ? "Mais antigas primeiro ↑" : ordem === "recente" ? "Mais recentes primeiro ↓" : "Ordenar por última compra"}
        </Link>
      </div>

      {(clientes ?? []).length === 0 ? (
        <div className="bg-card text-muted-foreground rounded-xl border p-10 text-center text-sm">
          Nenhum cliente encontrado.
        </div>
      ) : (
        <>
          {/* computador: tabela */}
          <div className="bg-card hidden overflow-hidden rounded-xl border md:block">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground border-b text-left">
                <tr>
                  <th className="px-4 py-3 font-medium">Cliente</th>
                  <th className="px-4 py-3 font-medium">Município</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                  <th className="px-4 py-3 font-medium">
                    <Link
                      href={href({ ordem: proximaOrdem })}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md px-2 py-1 -mx-2",
                        ordem !== "nome" && "bg-muted text-foreground",
                      )}
                    >
                      Última compra
                      {ordem === "antiga" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
                    </Link>
                  </th>
                  {veOutros && <th className="px-4 py-3 font-medium">Representante</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {(clientes ?? []).map((c) => (
                  <tr key={c.id} className="hover:bg-muted/40 relative">
                    <td className="px-4 py-2.5">
                      <Link href={`/clientes/${c.id}`} className="flex items-center gap-3 after:absolute after:inset-0">
                        <CulturaIcone cultura={c.cultura} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{c.nome}</span>
                          <span className="text-muted-foreground block text-xs">
                            {capitalizar(c.cultura) || "—"}
                            {usuario.perfil === "gerencia" && ` · ${nomeRegiao.get(c.regiao_id) ?? ""}`}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{[c.cidade, c.uf].filter(Boolean).join(" – ") || "—"}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{formatarData(c.ultima_compra)}</td>
                    {veOutros && (
                      <td className="px-4 py-2.5">
                        {c.vendedor_id ? (
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <Avatar nome={nomeUsuario.get(c.vendedor_id)} className="size-7 text-[0.65rem]" />
                            {nomeUsuario.get(c.vendedor_id) ?? "—"}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Sem representante</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* celular: cartões */}
          <ul className="space-y-2 md:hidden">
            {(clientes ?? []).map((c) => (
              <li key={c.id}>
                <Link href={`/clientes/${c.id}`} className="bg-card flex gap-3 rounded-xl border p-3 active:bg-muted/50">
                  <CulturaIcone cultura={c.cultura} className="size-10" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold leading-tight">{c.nome}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <MapPin className="size-3.5" />
                      {[c.cidade, c.uf].filter(Boolean).join(" – ") || "Sem município"}
                    </div>
                    <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <CalendarDays className="size-3.5" />
                      Última compra: {formatarData(c.ultima_compra)}
                    </div>
                    {veOutros && (
                      <div className="text-muted-foreground text-xs">
                        {c.vendedor_id ? nomeUsuario.get(c.vendedor_id) : "Sem representante"}
                      </div>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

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
