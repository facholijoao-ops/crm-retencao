import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle, Phone } from "lucide-react";

import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  diasDesde,
  formatarData,
  formatarDataHora,
  formatarMoeda,
  formatarTelefone,
  linkLigar,
  linkWhatsApp,
  ROTULO_CONTATO,
} from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

import { ReatribuirVendedor } from "./reatribuir-vendedor";

export const metadata: Metadata = { title: "Ficha do cliente" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function somarDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export default async function FichaCliente({ params }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const usuario = await usuarioAtual();
  const supabase = await criarClienteServidor();

  // A RLS devolve null para cliente que o usuário não pode ver: vira "não encontrado".
  const { data: cliente } = await supabase.from("clientes").select("*").eq("id", id).maybeSingle();
  if (!cliente) notFound();

  const podeReatribuir = usuario.perfil === "chefe" || usuario.perfil === "gerencia";

  const [{ data: compras }, { data: contatos }, { data: regiao }, { data: pessoas }] = await Promise.all([
    supabase.from("compras").select("id, data, valor").eq("cliente_id", id).order("data", { ascending: false }),
    supabase.from("contatos").select("*").eq("cliente_id", id).order("data", { ascending: false }).limit(50),
    supabase.from("regioes").select("id, nome").eq("id", cliente.regiao_id).maybeSingle(),
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
  ]);

  const nomePessoa = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));
  const vendedoresDaRegiao = (pessoas ?? []).filter(
    (p) => p.perfil === "vendedor" && p.ativo && p.regiao_id === cliente.regiao_id,
  );

  const porAno = new Map<string, { total: number; qtd: number }>();
  for (const c of compras ?? []) {
    const ano = c.data.slice(0, 4);
    const atual = porAno.get(ano) ?? { total: 0, qtd: 0 };
    atual.total += Number(c.valor);
    atual.qtd += 1;
    porAno.set(ano, atual);
  }

  const ligar = linkLigar(cliente.telefone);
  const whats = linkWhatsApp(cliente.telefone);
  const dias = diasDesde(cliente.ultima_compra);
  const proxima = cliente.ultima_compra ? somarDias(cliente.ultima_compra, cliente.ciclo_dias) : null;

  return (
    <div className="space-y-4">
      <Link href="/clientes" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" /> Clientes
      </Link>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold">{cliente.nome}</h1>
          <StatusBadge status={cliente.status} />
        </div>
        <p className="text-muted-foreground text-sm">
          Código {cliente.codigo_erp}
          {cliente.cidade && ` · ${[cliente.cidade, cliente.uf].filter(Boolean).join("/")}`}
          {cliente.cultura && ` · ${cliente.cultura}`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {ligar ? (
          <Button asChild size="lg">
            <a href={ligar}>
              <Phone /> Ligar
            </a>
          </Button>
        ) : (
          <Button size="lg" disabled>
            <Phone /> Sem telefone
          </Button>
        )}
        {whats ? (
          <Button asChild size="lg" variant="outline">
            <a href={whats} target="_blank" rel="noopener noreferrer">
              <MessageCircle /> WhatsApp
            </a>
          </Button>
        ) : (
          <Button size="lg" variant="outline" disabled>
            <MessageCircle /> WhatsApp
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dados</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
            <Dado rotulo="Última compra">
              {formatarData(cliente.ultima_compra)}
              {dias !== null && <span className="text-muted-foreground"> · há {dias} dias</span>}
            </Dado>
            <Dado rotulo="Ritmo de compra">a cada {cliente.ciclo_dias} dias</Dado>
            <Dado rotulo="Próxima compra esperada">{formatarData(proxima)}</Dado>
            <Dado rotulo="Telefone">{formatarTelefone(cliente.telefone)}</Dado>
            <Dado rotulo="Região">{regiao?.nome ?? "—"}</Dado>
            <Dado rotulo="Vendedor">
              {cliente.vendedor_id ? (nomePessoa.get(cliente.vendedor_id) ?? "—") : "Sem vendedor"}
            </Dado>
          </dl>
          {podeReatribuir && (
            <div className="mt-4 border-t pt-4">
              <ReatribuirVendedor
                clienteId={cliente.id}
                vendedorAtual={cliente.vendedor_id}
                vendedores={vendedoresDaRegiao.map((v) => ({ id: v.id, nome: v.nome }))}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Histórico de contatos</CardTitle>
        </CardHeader>
        <CardContent>
          {(contatos ?? []).length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhum contato registrado ainda.</p>
          ) : (
            <ul className="divide-y text-sm">
              {(contatos ?? []).map((c) => (
                <li key={c.id} className="py-2">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">
                      {ROTULO_CONTATO[c.tipo]}
                      {c.resultado && ` · ${c.resultado}`}
                    </span>
                    <span className="text-muted-foreground whitespace-nowrap">{formatarDataHora(c.data)}</span>
                  </div>
                  <div className="text-muted-foreground">
                    {nomePessoa.get(c.usuario_id) ?? "—"}
                    {c.observacao && ` · ${c.observacao}`}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Compras</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {(compras ?? []).length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma compra importada.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {[...porAno.entries()].map(([ano, v]) => (
                  <div key={ano} className="bg-muted rounded-lg px-3 py-2 text-sm">
                    <div className="text-muted-foreground text-xs">
                      {ano} · {v.qtd} {v.qtd === 1 ? "compra" : "compras"}
                    </div>
                    <div className="font-semibold">{formatarMoeda(v.total)}</div>
                  </div>
                ))}
              </div>
              <ul className="divide-y text-sm">
                {(compras ?? []).map((c) => (
                  <li key={c.id} className="flex justify-between py-2">
                    <span>{formatarData(c.data)}</span>
                    <span className="tabular-nums">{formatarMoeda(c.valor)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
