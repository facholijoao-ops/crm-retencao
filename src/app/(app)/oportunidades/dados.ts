import "server-only";

import type { EtapaFunil, MotivoPerda, Usuario } from "@/lib/database.types";
import { hojeBr } from "@/lib/formato";
import { safraDe, safrasProximas } from "@/lib/funil";
import { criarClienteServidor } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CartaoOportunidade = {
  id: string;
  numero: number;
  titulo: string | null;
  etapa_id: string;
  valor_previsto: number;
  data_prevista: string | null;
  motivo_perda: MotivoPerda | null;
  compra_id: string | null;
  vendedor_id: string;
  vendedor: string;
  cliente_id: string;
  cliente: string;
  cidade: string | null;
  regiao_id: string;
};

type Busca = Record<string, string | string[] | undefined>;

/** Lê filtros e oportunidades do funil (a RLS já limita ao que a pessoa pode ver). */
export async function carregarFunil(usuario: Usuario, sp: Busca) {
  const supabase = await criarClienteServidor();
  const hoje = hojeBr();
  const [{ data: regras }, { data: etapas }, { data: regioes }, { data: pessoas }] = await Promise.all([
    supabase.from("regras_regua").select("inicio_safra_mes").maybeSingle(),
    supabase.from("etapas_funil").select("*").order("ordem"),
    supabase.from("regioes").select("id, nome, piloto").order("nome"),
    supabase.from("usuarios").select("id, nome, perfil, regiao_id, ativo").order("nome"),
  ]);
  const inicio = regras?.inicio_safra_mes ?? 7;
  const safras = safrasProximas(hoje, inicio);
  const pedida = typeof sp.safra === "string" && /^\d{4}(\/\d{2})?$/.test(sp.safra) ? sp.safra : null;
  const safra = pedida ?? safraDe(hoje, inicio);
  if (!safras.includes(safra)) safras.push(safra);

  const regiao =
    usuario.perfil === "gerencia" && typeof sp.regiao === "string" && UUID.test(sp.regiao)
      ? sp.regiao
      : usuario.perfil === "chefe"
        ? usuario.regiao_id
        : null;
  const vendedor =
    usuario.perfil !== "vendedor" && typeof sp.vendedor === "string" && UUID.test(sp.vendedor) ? sp.vendedor : null;

  let q = supabase
    .from("oportunidades")
    .select(
      "id, numero, titulo, etapa_id, valor_previsto, data_prevista, motivo_perda, compra_id, vendedor_id, cliente_id, cliente:clientes!inner(nome, cidade, regiao_id)",
    )
    .eq("safra", safra)
    .order("data_prevista", { ascending: true, nullsFirst: false })
    .limit(3000);
  if (regiao) q = q.eq("clientes.regiao_id", regiao);
  if (vendedor) q = q.eq("vendedor_id", vendedor);
  const { data } = await q;

  type Linha = Omit<CartaoOportunidade, "cliente" | "cidade" | "regiao_id" | "vendedor"> & {
    cliente: { nome: string; cidade: string | null; regiao_id: string };
  };
  const nome = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));
  const cartoes: CartaoOportunidade[] = ((data ?? []) as unknown as Linha[]).map((o) => ({
    ...o,
    valor_previsto: Number(o.valor_previsto),
    vendedor: nome.get(o.vendedor_id) ?? "—",
    cliente: o.cliente.nome,
    cidade: o.cliente.cidade,
    regiao_id: o.cliente.regiao_id,
  }));

  const vendedores = (pessoas ?? [])
    .filter((p) => p.perfil === "vendedor" && p.ativo && (!regiao || p.regiao_id === regiao))
    .map((p) => ({ id: p.id, nome: p.nome }));

  return {
    hoje,
    safra,
    safras,
    regiao,
    vendedor,
    etapas: (etapas ?? []) as EtapaFunil[],
    regioes: regioes ?? [],
    vendedores,
    cartoes,
  };
}

/** Clientes, catálogo, etapas e vendedores para o formulário. */
export async function carregarOpcoesForm(usuario: Usuario) {
  const supabase = await criarClienteServidor();
  const [{ data: clientes }, { data: produtos }, { data: etapas }, { data: pessoas }] = await Promise.all([
    supabase.from("clientes").select("id, nome, cidade, vendedor_id, regiao_id").order("nome").limit(5000),
    supabase
      .from("produtos")
      .select("id, codigo_erp, nome, categoria, unidade, preco_tabela")
      .eq("ativo", true)
      .order("nome")
      .limit(5000),
    supabase.from("etapas_funil").select("*").order("ordem"),
    usuario.perfil === "vendedor"
      ? Promise.resolve({ data: [] as { id: string; nome: string; perfil: string; ativo: boolean }[] })
      : supabase
          .from("usuarios")
          .select("id, nome, perfil, ativo")
          .eq("perfil", "vendedor")
          .eq("ativo", true)
          .order("nome"),
  ]);
  return {
    hoje: hojeBr(),
    clientes: (clientes ?? []).map((c) => ({ id: c.id, nome: c.nome, cidade: c.cidade, vendedor_id: c.vendedor_id })),
    produtos: (produtos ?? []).map((p) => ({ ...p, preco_tabela: Number(p.preco_tabela) })),
    etapas: (etapas ?? []) as EtapaFunil[],
    vendedores: usuario.perfil === "vendedor" ? undefined : (pessoas ?? []).map((p) => ({ id: p.id, nome: p.nome })),
  };
}
