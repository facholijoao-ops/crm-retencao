"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Package, Plus, Search, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { CategoriaProduto, EtapaFunil } from "@/lib/database.types";
import { alertaProposta } from "@/lib/credito";
import { formatarMoeda } from "@/lib/formato";
import { ROTULO_CATEGORIA, valorItem } from "@/lib/funil";
import { lerValorBr } from "@/lib/importacao/validacao";
import { cn } from "@/lib/utils";

import { salvarOportunidade } from "./acoes";
import { CreditoProposta, useCreditoCliente } from "./credito-proposta";

export type ClienteOpcao = { id: string; nome: string; cidade: string | null; vendedor_id: string | null };
export type ProdutoOpcao = {
  id: string;
  codigo_erp: string;
  nome: string;
  categoria: CategoriaProduto;
  unidade: string;
  preco_tabela: number;
};
type ItemForm = {
  chave: string;
  produto_id: string | null;
  descricao: string;
  unidade: string;
  quantidade: string;
  preco: string;
  desconto: string;
};
export type InicialOportunidade = {
  id: string | null;
  /** visita técnica que originou a oportunidade (só na criação) */
  visita_id?: string | null;
  cliente_id: string | null;
  vendedor_id: string | null;
  etapa_id: string | null;
  titulo: string;
  data_prevista: string;
  observacao: string;
  valor_previsto: number;
  itens: {
    produto_id: string | null;
    descricao: string;
    unidade: string;
    quantidade: number;
    preco_unitario: number;
    desconto_pct: number;
  }[];
};

const num = (s: string) => lerValorBr(s.trim() || "0");
const br = (n: number) => String(n).replace(".", ",");
let seq = 0;
const novaChave = () => `i${++seq}`;

function BuscaCliente({
  clientes,
  valor,
  aoEscolher,
}: {
  clientes: ClienteOpcao[];
  valor: ClienteOpcao | null;
  aoEscolher: (c: ClienteOpcao | null) => void;
}) {
  const [texto, setTexto] = useState("");
  const achados = useMemo(() => {
    const t = texto.trim().toLowerCase();
    if (!t) return clientes.slice(0, 6);
    return clientes.filter((c) => `${c.nome} ${c.cidade ?? ""}`.toLowerCase().includes(t)).slice(0, 8);
  }, [texto, clientes]);

  if (valor)
    return (
      <div className="bg-accent flex items-center gap-2 rounded-lg border px-3 py-2.5">
        <Check className="text-primary size-4" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{valor.nome}</div>
          {valor.cidade && <div className="text-muted-foreground text-xs">{valor.cidade}</div>}
        </div>
        <button type="button" onClick={() => aoEscolher(null)} className="text-primary text-sm font-medium">
          Trocar
        </button>
      </div>
    );
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Buscar cliente pelo nome ou município"
          className="h-11 pl-9"
        />
      </div>
      <ul className="divide-y rounded-lg border">
        {achados.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => aoEscolher(c)} className="hover:bg-muted w-full px-3 py-2.5 text-left">
              <div className="font-medium">{c.nome}</div>
              {c.cidade && <div className="text-muted-foreground text-xs">{c.cidade}</div>}
            </button>
          </li>
        ))}
        {achados.length === 0 && (
          <li className="text-muted-foreground px-3 py-3 text-sm">Nenhum cliente encontrado.</li>
        )}
      </ul>
    </div>
  );
}

function BuscaProduto({
  produtos,
  aoEscolher,
  aoFechar,
}: {
  produtos: ProdutoOpcao[];
  aoEscolher: (p: ProdutoOpcao | null) => void;
  aoFechar: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [cat, setCat] = useState<CategoriaProduto | "">("");
  const achados = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return produtos
      .filter((p) => (!cat || p.categoria === cat) && (!t || `${p.nome} ${p.codigo_erp}`.toLowerCase().includes(t)))
      .slice(0, 30);
  }, [texto, cat, produtos]);
  const cats = [...new Set(produtos.map((p) => p.categoria))];
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar produto ou código"
            className="h-11 pl-9"
          />
        </div>
        <button type="button" onClick={aoFechar} className="hover:bg-muted rounded-md p-2" aria-label="Fechar busca">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(["", ...cats] as const).map((c) => (
          <button
            key={c || "todas"}
            type="button"
            onClick={() => setCat(c)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs",
              cat === c ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted",
            )}
          >
            {c ? ROTULO_CATEGORIA[c] : "Todas"}
          </button>
        ))}
      </div>
      <ul className="max-h-72 divide-y overflow-y-auto">
        {achados.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => aoEscolher(p)}
              className="hover:bg-muted flex w-full items-center gap-2 px-1 py-2.5 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{p.nome}</div>
                <div className="text-muted-foreground text-xs">
                  {p.codigo_erp} · {ROTULO_CATEGORIA[p.categoria]}
                </div>
              </div>
              <span className="text-sm tabular-nums">
                {formatarMoeda(p.preco_tabela)}
                <span className="text-muted-foreground text-xs">/{p.unidade}</span>
              </span>
            </button>
          </li>
        ))}
        {achados.length === 0 && (
          <li className="text-muted-foreground py-3 text-sm">
            Nada no catálogo com esse nome.{" "}
            <button type="button" className="text-primary font-medium" onClick={() => aoEscolher(null)}>
              Incluir item avulso
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

export function FormOportunidade({
  inicial,
  clientes,
  produtos,
  etapas,
  vendedores,
  hoje,
}: {
  inicial: InicialOportunidade;
  clientes: ClienteOpcao[];
  produtos: ProdutoOpcao[];
  etapas: EtapaFunil[];
  /** chefe e gerência escolhem o vendedor */
  vendedores?: { id: string; nome: string }[];
  hoje: string;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [cliente, setCliente] = useState<ClienteOpcao | null>(
    clientes.find((c) => c.id === inicial.cliente_id) ?? null,
  );
  const abertas = etapas.filter((e) => e.tipo === "aberta" && (e.ativa || e.id === inicial.etapa_id));
  const [etapaId, setEtapaId] = useState(inicial.etapa_id ?? abertas[1]?.id ?? abertas[0]?.id ?? "");
  const [vendedorId, setVendedorId] = useState(inicial.vendedor_id ?? "");
  const [titulo, setTitulo] = useState(inicial.titulo);
  const [data, setData] = useState(inicial.data_prevista);
  const [obs, setObs] = useState(inicial.observacao);
  const [valorManual, setValorManual] = useState(inicial.valor_previsto ? br(inicial.valor_previsto) : "");
  const [itens, setItens] = useState<ItemForm[]>(
    inicial.itens.map((i) => ({
      chave: novaChave(),
      produto_id: i.produto_id,
      descricao: i.descricao,
      unidade: i.unidade,
      quantidade: br(i.quantidade),
      preco: br(i.preco_unitario),
      desconto: br(i.desconto_pct),
    })),
  );
  const [buscando, setBuscando] = useState(false);
  const [conferido, setConferido] = useState(false);

  const total = itens.reduce(
    (s, i) => s + valorItem(num(i.quantidade) ?? 0, num(i.preco) ?? 0, num(i.desconto) ?? 0),
    0,
  );
  // crédito do cliente: o vendedor vê antes de salvar; situação ruim pede confirmação
  const credito = useCreditoCliente(cliente?.id ?? null);
  const alerta = alertaProposta(credito.credito, itens.length ? total : (num(valorManual) ?? 0));
  const mudar = (chave: string, campo: keyof ItemForm, valor: string) =>
    setItens((xs) => xs.map((x) => (x.chave === chave ? { ...x, [campo]: valor } : x)));

  function adicionar(p: ProdutoOpcao | null) {
    setBuscando(false);
    setItens((xs) => [
      ...xs,
      p
        ? {
            chave: novaChave(),
            produto_id: p.id,
            descricao: p.nome,
            unidade: p.unidade,
            quantidade: "1",
            preco: br(p.preco_tabela),
            desconto: "0",
          }
        : {
            chave: novaChave(),
            produto_id: null,
            descricao: "",
            unidade: "un",
            quantidade: "1",
            preco: "",
            desconto: "0",
          },
    ]);
  }

  function salvar() {
    setErro(null);
    if (!cliente) return setErro("Escolha o cliente.");
    if (credito.carregando) return setErro("Aguarde a consulta do crédito do cliente.");
    if (alerta.nivel === "bloqueio" && !conferido)
      return setErro("Confira a situação de crédito do cliente e marque que viu antes de salvar.");
    const lidos = itens.map((i) => ({
      produto_id: i.produto_id,
      descricao: i.descricao.trim(),
      unidade: i.unidade.trim() || "un",
      quantidade: num(i.quantidade),
      preco_unitario: num(i.preco),
      desconto_pct: num(i.desconto) ?? 0,
    }));
    const ruim = lidos.find((i) => !i.descricao || i.quantidade === null || i.preco_unitario === null);
    if (ruim) return setErro("Confira os itens: descrição, quantidade e preço precisam estar preenchidos.");
    const manual = valorManual.trim() ? num(valorManual) : null;
    if (valorManual.trim() && manual === null) return setErro("Valor previsto não é um número.");
    iniciar(async () => {
      const r = await salvarOportunidade({
        id: inicial.id,
        cliente_id: cliente.id,
        vendedor_id: vendedorId || null,
        etapa_id: etapaId,
        titulo: titulo.trim() || null,
        data_prevista: data || null,
        observacao: obs.trim() || null,
        valor_manual: manual,
        visita_id: inicial.visita_id ?? null,
        credito_conferido: !!credito.credito && (alerta.nivel !== "bloqueio" || conferido),
        itens: lidos as {
          produto_id: string | null;
          descricao: string;
          unidade: string;
          quantidade: number;
          preco_unitario: number;
          desconto_pct: number;
        }[],
      });
      if (!r?.ok) return setErro(r?.mensagem ?? "Não foi possível salvar.");
      if (!inicial.id && r.id) router.push(`/oportunidades/${r.id}?nova=1`);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-5 pb-20 md:pb-0">
      <section className="space-y-2">
        <Label className="text-sm font-semibold">Cliente</Label>
        {inicial.id && cliente ? (
          <div className="bg-muted/50 rounded-lg border px-3 py-2.5 font-semibold">{cliente.nome}</div>
        ) : (
          <BuscaCliente
            clientes={clientes}
            valor={cliente}
            aoEscolher={(c) => {
              setCliente(c);
              setConferido(false);
              if (c && vendedores && !vendedorId && c.vendedor_id) setVendedorId(c.vendedor_id);
            }}
          />
        )}
        {cliente && (
          <CreditoProposta
            clienteId={cliente.id}
            credito={credito.credito}
            carregando={credito.carregando}
            erro={credito.erro}
            alerta={alerta}
            conferido={conferido}
            aoConferir={setConferido}
          />
        )}
      </section>

      {/* na oportunidade já criada, a etapa muda pelos botões do topo */}
      <section className={cn("space-y-2", inicial.id && "hidden")}>
        <Label className="text-sm font-semibold">Etapa</Label>
        <div className="flex flex-wrap gap-2">
          {abertas.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setEtapaId(e.id)}
              aria-pressed={etapaId === e.id}
              className={cn(
                "h-10 rounded-full border px-4 text-sm font-medium",
                etapaId === e.id ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted",
              )}
            >
              {e.nome}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <Label className="text-sm font-semibold">Itens da proposta</Label>
          <span className="text-sm">
            Total <b className="tabular-nums">{formatarMoeda(itens.length ? total : (num(valorManual) ?? 0))}</b>
          </span>
        </div>
        {itens.length > 0 && (
          <ul className="space-y-2">
            {itens.map((i) => (
              <li key={i.chave} className="bg-card rounded-lg border p-3">
                <div className="flex items-start gap-2">
                  {i.produto_id ? (
                    <div className="min-w-0 flex-1 text-sm font-medium">
                      <Package className="text-muted-foreground mr-1 inline size-3.5" />
                      {i.descricao}
                    </div>
                  ) : (
                    <Input
                      value={i.descricao}
                      onChange={(e) => mudar(i.chave, "descricao", e.target.value)}
                      placeholder="Descrição do item"
                      className="flex-1"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setItens((xs) => xs.filter((x) => x.chave !== i.chave))}
                    className="text-muted-foreground hover:text-perigo rounded p-1"
                    aria-label={`Remover ${i.descricao || "item"}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-[1fr_1.3fr_0.8fr] gap-2">
                  <label className="text-xs">
                    <span className="text-muted-foreground">Qtd ({i.unidade})</span>
                    <Input
                      inputMode="decimal"
                      value={i.quantidade}
                      onChange={(e) => mudar(i.chave, "quantidade", e.target.value)}
                      className="tabular-nums"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="text-muted-foreground">Preço unit. (R$)</span>
                    <Input
                      inputMode="decimal"
                      value={i.preco}
                      onChange={(e) => mudar(i.chave, "preco", e.target.value)}
                      className="tabular-nums"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="text-muted-foreground">Desc. %</span>
                    <Input
                      inputMode="decimal"
                      value={i.desconto}
                      onChange={(e) => mudar(i.chave, "desconto", e.target.value)}
                      className="tabular-nums"
                    />
                  </label>
                </div>
                <div className="mt-1.5 text-right text-sm font-semibold tabular-nums">
                  {formatarMoeda(valorItem(num(i.quantidade) ?? 0, num(i.preco) ?? 0, num(i.desconto) ?? 0))}
                </div>
              </li>
            ))}
          </ul>
        )}
        {buscando ? (
          <BuscaProduto produtos={produtos} aoEscolher={adicionar} aoFechar={() => setBuscando(false)} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBuscando(true)}
              className="h-11 flex-1 sm:flex-none"
            >
              <Plus /> Adicionar produto
            </Button>
            <Button type="button" variant="ghost" onClick={() => adicionar(null)} className="h-11">
              Item avulso
            </Button>
          </div>
        )}
        {itens.length === 0 && (
          <label className="block text-sm">
            <span className="text-muted-foreground">Sem itens ainda? Informe o valor previsto (R$)</span>
            <Input
              inputMode="decimal"
              value={valorManual}
              onChange={(e) => setValorManual(e.target.value)}
              placeholder="0,00"
              className="mt-1 h-11 tabular-nums"
            />
          </label>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold">Fechamento previsto</span>
          <Input
            type="date"
            value={data}
            min={inicial.id ? undefined : hoje}
            onChange={(e) => setData(e.target.value)}
            className="mt-1 h-11"
          />
        </label>
        {vendedores && (
          <label className="block text-sm">
            <span className="font-semibold">Representante</span>
            <NativeSelect value={vendedorId} onChange={(e) => setVendedorId(e.target.value)} className="mt-1 h-11">
              <option value="">Representante do cliente</option>
              {vendedores.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nome}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
        <label className="block text-sm sm:col-span-2">
          <span className="font-semibold">Título</span> <span className="text-muted-foreground">(opcional)</span>
          <Input
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Pacote plantio soja"
            maxLength={120}
            className="mt-1 h-11"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="font-semibold">Observação</span>{" "}
          <span className="text-muted-foreground">(sai na proposta)</span>
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Condição de pagamento, frete, prazo de entrega…"
            className="border-input mt-1 w-full rounded-md border bg-transparent px-3 py-2 text-base outline-none md:text-sm"
          />
        </label>
      </section>

      {erro && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-lg px-4 py-2 text-sm">
          {erro}
        </p>
      )}
      <div className="bg-card/95 fixed inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-10 border-t p-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
        <Button onClick={salvar} disabled={pendente} className="h-12 w-full text-base md:w-auto md:px-8">
          {pendente ? "Salvando…" : inicial.id ? "Salvar alterações" : "Salvar oportunidade"}
        </Button>
      </div>
    </div>
  );
}
