"use client";

import { useRouter } from "next/navigation";
import { Download, MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Gerência troca de região (vazio = painel geral). */
export function SeletorRegiao({ valor, regioes }: { valor: string; regioes: { id: string; nome: string }[] }) {
  const router = useRouter();
  return (
    <label className="bg-card relative flex items-center rounded-lg border shadow-xs">
      <MapPin className="text-muted-foreground pointer-events-none absolute left-3 size-4" />
      <span className="sr-only">Região</span>
      <select
        value={valor}
        onChange={(e) => router.push(e.target.value ? `/painel?regiao=${e.target.value}` : "/painel")}
        className="h-9 w-full appearance-none rounded-lg bg-transparent pr-8 pl-9 text-sm outline-none"
      >
        <option value="">Todas as regiões</option>
        {regioes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Baixa a tabela em CSV (separador ; e BOM, para o Excel em pt-BR abrir certo). */
export function ExportarCsv({ nome, cabecalho, linhas }: { nome: string; cabecalho: string[]; linhas: string[][] }) {
  function baixar() {
    const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = [cabecalho, ...linhas].map((l) => l.map(esc).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Button variant="outline" size="sm" onClick={baixar}>
      <Download /> Exportar
    </Button>
  );
}
