import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Map as MapaIcone, MapPin, Navigation, Sprout } from "lucide-react";

import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import type { StatusVisita } from "@/lib/database.types";
import { formatarData, hojeBr } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { DIAS_SEMANA, diasDaSemana, duracao, resumoVisitas, ROTULO_STATUS_VISITA } from "@/lib/visitas";

import { BotaoCancelarVisita, FormPlanejar } from "./planejar";

export const metadata: Metadata = { title: "Visitas" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COR_STATUS: Record<StatusVisita, string> = {
  planejada: "bg-accent text-accent-foreground",
  em_andamento: "bg-alerta-suave text-alerta",
  realizada: "bg-sucesso-suave text-sucesso",
  cancelada: "bg-muted text-muted-foreground line-through",
};

function hora(iso: string | null) {
  if (!iso) return null;
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(
    new Date(iso),
  );
}

export default async function PaginaVisitas({ searchParams }: PageProps<"/visitas">) {
  const usuario = await usuarioAtual();
  const sp = await searchParams;
  const deslocamento = Math.max(-52, Math.min(52, Number.parseInt(String(sp.semana ?? "0"), 10) || 0));
  const equipe = usuario.perfil !== "vendedor";
  const filtroVendedor = equipe && typeof sp.vendedor === "string" && UUID.test(sp.vendedor) ? sp.vendedor : null;
  const filtroRegiao =
    usuario.perfil === "gerencia" && typeof sp.regiao === "string" && UUID.test(sp.regiao) ? sp.regiao : null;

  const hoje = hojeBr();
  const dias = diasDaSemana(hoje, deslocamento);
  const supabase = await criarClienteServidor();

  let visitasQ = supabase
    .from("visitas")
    .select("id, cliente_id, usuario_id, planejada_para, tipo, status, checkin_em, checkout_em, praga, oportunidade_id")
    .gte("planejada_para", dias[0])
    .lte("planejada_para", dias[6])
    .order("planejada_para")
    .order("checkin_em", { nullsFirst: false })
    .limit(3000);
  if (!equipe) visitasQ = visitasQ.eq("usuario_id", usuario.id);
  else if (filtroVendedor) visitasQ = visitasQ.eq("usuario_id", filtroVendedor);

  let clientesQ = supabase
    .from("clientes")
    .select("id, nome, cidade, uf, vendedor_id, regiao_id")
    .order("nome")
    .limit(5000);
  if (!equipe) clientesQ = clientesQ.eq("vendedor_id", usuario.id);
  else if (filtroRegiao) clientesQ = clientesQ.eq("regiao_id", filtroRegiao);

  const [{ data: visitasTodas }, { data: clientes }, { data: pessoas }, { data: regioes }] = await Promise.all([
    visitasQ,
    clientesQ,
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
    usuario.perfil === "gerencia"
      ? supabase.from("regioes").select("id, nome").order("nome")
      : Promise.resolve({ data: [] as { id: string; nome: string }[] }),
  ]);

  const cliente = new Map((clientes ?? []).map((c) => [c.id, c]));
  // na gerência com região escolhida, só visitas de clientes daquela região
  const visitas = (visitasTodas ?? []).filter((v) => !filtroRegiao || cliente.has(v.cliente_id));
  const nomePessoa = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));
  const vendedores = (pessoas ?? []).filter(
    (p) =>
      p.perfil === "vendedor" &&
      p.ativo &&
      (usuario.perfil === "chefe" ? p.regiao_id === usuario.regiao_id : !filtroRegiao || p.regiao_id === filtroRegiao),
  );
  const resumo = resumoVisitas(visitas, hoje);
  const tecnicas = visitas.filter((v) => v.tipo === "tecnica" && v.status === "realizada").length;

  // planejado × feito por vendedor (chefe e gerência)
  const porPessoa = new Map<string, typeof visitas>();
  for (const v of visitas) porPessoa.set(v.usuario_id, [...(porPessoa.get(v.usuario_id) ?? []), v]);
  const linhasEquipe = [
    ...new Set([...(filtroVendedor ? [filtroVendedor] : vendedores.map((v) => v.id)), ...porPessoa.keys()]),
  ]
    .map((id) => ({ id, nome: nomePessoa.get(id) ?? "—", ...resumoVisitas(porPessoa.get(id) ?? [], hoje) }))
    .sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1) || a.nome.localeCompare(b.nome));

  const fimDeSemana = visitas.some((v) => v.planejada_para >= dias[5]);
  const colunas = fimDeSemana ? dias : dias.slice(0, 5);
  const link = (mudar: Record<string, string | number | null>) => {
    const q = new URLSearchParams();
    const atual = { semana: deslocamento || null, vendedor: filtroVendedor, regiao: filtroRegiao, ...mudar };
    for (const [k, v] of Object.entries(atual)) if (v !== null && v !== 0 && v !== "") q.set(k, String(v));
    const s = q.toString();
    return s ? `/visitas?${s}` : "/visitas";
  };
  const opcoesClientes = (clientes ?? []).map((c) => ({
    id: c.id,
    nome: c.nome,
    cidade: [c.cidade, c.uf].filter(Boolean).join(" – "),
    vendedor_id: c.vendedor_id,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Visitas"
        subtitulo={
          equipe
            ? "Agenda da equipe: o que foi planejado e o que foi feito na semana."
            : "Sua agenda de visitas da semana."
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button asChild size="lg" className="h-11">
          {/* link comum (não do Next) para a página de campo abrir mesmo sem internet */}
          <a href="/visitas/campo">
            <MapPin /> Registrar visita
          </a>
        </Button>
        <Button asChild variant="outline" size="lg" className="bg-card h-11">
          <Link href="/visitas/roteiro">
            <Navigation /> Roteiro do dia
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="bg-card h-11">
          <Link href="/visitas/mapa">
            <MapaIcone /> Mapa
          </Link>
        </Button>
      </div>

      <FormPlanejar
        clientes={opcoesClientes}
        vendedores={equipe ? vendedores.map((v) => ({ id: v.id, nome: v.nome })) : undefined}
        hoje={hoje}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm" aria-label="Semana anterior">
          <Link href={link({ semana: deslocamento - 1 })}>
            <ChevronLeft />
          </Link>
        </Button>
        <span className="min-w-44 text-center font-medium">
          {deslocamento === 0 ? "Esta semana" : deslocamento === -1 ? "Semana passada" : "Semana"} ·{" "}
          {formatarData(dias[0]).slice(0, 5)} a {formatarData(dias[6]).slice(0, 5)}
        </span>
        <Button asChild variant="ghost" size="sm" aria-label="Próxima semana">
          <Link href={link({ semana: deslocamento + 1 })}>
            <ChevronRight />
          </Link>
        </Button>
        {deslocamento !== 0 && (
          <Link href={link({ semana: null })} className="text-primary text-sm">
            voltar para esta semana
          </Link>
        )}
        {equipe && (
          <form action="/visitas" className="ml-auto flex flex-wrap gap-2">
            {deslocamento !== 0 && <input type="hidden" name="semana" value={deslocamento} />}
            {usuario.perfil === "gerencia" && (
              <NativeSelect name="regiao" defaultValue={filtroRegiao ?? ""} className="h-9 w-48" aria-label="Região">
                <option value="">Todas as regiões</option>
                {(regioes ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nome}
                  </option>
                ))}
              </NativeSelect>
            )}
            <NativeSelect
              name="vendedor"
              defaultValue={filtroVendedor ?? ""}
              className="h-9 w-48"
              aria-label="Representante"
            >
              <option value="">Toda a equipe</option>
              {vendedores.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nome}
                </option>
              ))}
            </NativeSelect>
            <Button type="submit" variant="outline" size="sm" className="h-9">
              Filtrar
            </Button>
          </form>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard rotulo="Planejadas" valor={resumo.planejadas} />
        <KpiCard
          rotulo="Feitas"
          valor={resumo.feitas}
          tom="sucesso"
          rodape={resumo.pct !== null ? `${resumo.pct}% do planejado` : undefined}
        />
        <KpiCard rotulo="Atrasadas" valor={resumo.atrasadas} tom={resumo.atrasadas ? "alerta" : "neutro"} />
        <KpiCard rotulo="Técnicas feitas" valor={tecnicas} icone={<Sprout className="size-4" />} />
      </div>

      {equipe && (
        <section className="bg-card overflow-x-auto rounded-xl border">
          <h2 className="border-b px-4 py-3 font-semibold md:px-5">Planejado × feito por representante</h2>
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr className="border-b">
                <th className="px-4 py-2 font-medium md:px-5">Representante</th>
                <th className="px-2 py-2 text-right font-medium">Planejadas</th>
                <th className="px-2 py-2 text-right font-medium">Feitas</th>
                <th className="px-2 py-2 text-right font-medium">Atrasadas</th>
                <th className="w-40 px-4 py-2 font-medium md:px-5">Cumprido</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {linhasEquipe.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 md:px-5">
                    <Link href={link({ vendedor: l.id })} className="hover:underline">
                      {l.nome}
                    </Link>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{l.planejadas}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{l.feitas}</td>
                  <td className={cn("px-2 py-2 text-right tabular-nums", l.atrasadas && "text-alerta font-medium")}>
                    {l.atrasadas}
                  </td>
                  <td className="px-4 py-2 md:px-5">
                    {l.pct === null ? (
                      <span className="text-muted-foreground text-xs">nada planejado</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              l.pct >= 80 ? "bg-sucesso" : l.pct >= 50 ? "bg-alerta" : "bg-perigo",
                            )}
                            style={{ width: `${l.pct}%` }}
                          />
                        </div>
                        <span className="w-9 text-right text-xs tabular-nums">{l.pct}%</span>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section
        className={cn("grid gap-3", fimDeSemana ? "md:grid-cols-7" : "md:grid-cols-5")}
        aria-label="Agenda da semana"
      >
        {colunas.map((dia, i) => {
          const doDia = visitas.filter((v) => v.planejada_para === dia);
          return (
            <div
              key={dia}
              className={cn("bg-card rounded-xl border", dia === hoje && "border-primary ring-primary/20 ring-2")}
            >
              <div className="flex items-baseline justify-between border-b px-3 py-2">
                <span className="font-semibold">{DIAS_SEMANA[i]}</span>
                <span className="text-muted-foreground text-xs">
                  {formatarData(dia).slice(0, 5)}
                  {dia === hoje && " · hoje"}
                </span>
              </div>
              {doDia.length === 0 ? (
                <p className="text-muted-foreground px-3 py-3 text-xs">Nada planejado</p>
              ) : (
                <ul className="divide-y">
                  {doDia.map((v) => {
                    const c = cliente.get(v.cliente_id);
                    return (
                      <li key={v.id} className="space-y-1 px-3 py-2">
                        <Link
                          href={`/clientes/${v.cliente_id}`}
                          className="block truncate text-sm font-medium hover:underline"
                        >
                          {c?.nome ?? "Cliente"}
                        </Link>
                        <div className="text-muted-foreground truncate text-xs">
                          {[c?.cidade, equipe && !filtroVendedor ? nomePessoa.get(v.usuario_id) : null]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[0.7rem] font-medium",
                              v.status === "planejada" && v.planejada_para < hoje
                                ? "bg-alerta-suave text-alerta"
                                : COR_STATUS[v.status],
                            )}
                          >
                            {v.status === "planejada" && v.planejada_para < hoje
                              ? "Não feita"
                              : ROTULO_STATUS_VISITA[v.status]}
                          </span>
                          {v.tipo === "tecnica" && (
                            <span className="bg-muted rounded-full px-2 py-0.5 text-[0.7rem]">Técnica</span>
                          )}
                          {v.checkin_em && (
                            <span className="text-muted-foreground text-[0.7rem] tabular-nums">
                              {hora(v.checkin_em)}
                              {v.checkout_em && ` · ${duracao(v.checkin_em, v.checkout_em)}`}
                            </span>
                          )}
                        </div>
                        {v.tipo === "tecnica" && v.status === "realizada" && !v.oportunidade_id && (
                          <Link
                            href={`/oportunidades/nova?visita=${v.id}`}
                            className="text-primary block text-xs font-medium"
                          >
                            Criar oportunidade
                          </Link>
                        )}
                        {v.status === "planejada" && v.planejada_para >= hoje && (
                          <div className="flex gap-3">
                            {dia === hoje && v.usuario_id === usuario.id && (
                              <a href="/visitas/campo" className="text-primary text-xs font-medium">
                                fazer check-in
                              </a>
                            )}
                            <BotaoCancelarVisita id={v.id} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
