"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Opcao = { id: string; nome: string };

/** Filtros do funil na URL: safra, região (gerência) e vendedor (chefe e gerência). */
export function FiltrosFunil({
  safra,
  safras,
  regiao,
  regioes,
  vendedor,
  vendedores,
}: {
  safra: string;
  safras: string[];
  regiao?: string;
  regioes?: Opcao[];
  vendedor?: string;
  vendedores?: Opcao[];
}) {
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  const trocar = (chave: string, valor: string) => {
    const p = new URLSearchParams(sp.toString());
    if (valor) p.set(chave, valor);
    else p.delete(chave);
    if (chave === "regiao") p.delete("vendedor");
    router.push(`${caminho}?${p.toString()}`);
  };
  const classe = "bg-card h-9 rounded-lg border px-2.5 text-sm shadow-xs outline-none";
  return (
    <div className="flex flex-wrap gap-2">
      <select aria-label="Safra" value={safra} onChange={(e) => trocar("safra", e.target.value)} className={classe}>
        {safras.map((s) => (
          <option key={s} value={s}>
            Safra {s}
          </option>
        ))}
      </select>
      {regioes && (
        <select
          aria-label="Região"
          value={regiao ?? ""}
          onChange={(e) => trocar("regiao", e.target.value)}
          className={classe}
        >
          <option value="">Todas as regiões</option>
          {regioes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
        </select>
      )}
      {vendedores && (
        <select
          aria-label="Representante"
          value={vendedor ?? ""}
          onChange={(e) => trocar("vendedor", e.target.value)}
          className={classe}
        >
          <option value="">Todos os representantes</option>
          {vendedores.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nome}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
