"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { ModeloWhatsApp } from "@/lib/database.types";
import { cn } from "@/lib/utils";
import { contarVariaveis, ROTULO_FINALIDADE, ROTULO_VARIAVEL, type VariavelModelo } from "@/lib/whatsapp";

import { salvarModelo } from "./acoes";

const VARIAVEIS = Object.keys(ROTULO_VARIAVEL) as VariavelModelo[];

export function FormModelo({ modelo }: { modelo: ModeloWhatsApp | null }) {
  const [estado, acao, pendente] = useActionState(salvarModelo, null);
  const [aberto, setAberto] = useState(false);
  const [corpo, setCorpo] = useState(modelo?.corpo ?? "");
  const [vars, setVars] = useState<string[]>(modelo?.variaveis ?? []);
  const n = contarVariaveis(corpo);

  if (!modelo && !aberto)
    return (
      <Button variant="outline" onClick={() => setAberto(true)}>
        Novo modelo
      </Button>
    );

  return (
    <form action={acao} className={cn("space-y-3 rounded-lg border p-3", !modelo && "border-dashed")}>
      <input type="hidden" name="id" value={modelo?.id ?? ""} />
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_8rem_9rem]">
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Nome para a equipe</span>
          <Input name="rotulo" defaultValue={modelo?.rotulo ?? ""} required maxLength={80} />
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Nome na Meta</span>
          <Input name="nome" defaultValue={modelo?.nome ?? ""} required placeholder="ex.: lembrete_recompra" />
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Categoria</span>
          <NativeSelect name="categoria" defaultValue={modelo?.categoria ?? "utility"} className="h-9">
            <option value="utility">Utilidade</option>
            <option value="marketing">Marketing</option>
          </NativeSelect>
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground text-xs">Finalidade</span>
          <NativeSelect name="finalidade" defaultValue={modelo?.finalidade ?? "outro"} className="h-9">
            {Object.entries(ROTULO_FINALIDADE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <input type="hidden" name="idioma" value={modelo?.idioma ?? "pt_BR"} />
      <label className="block space-y-1">
        <span className="text-muted-foreground text-xs">
          Texto (igual ao aprovado na Meta; variáveis como {"{{1}}"})
        </span>
        <textarea
          name="corpo"
          value={corpo}
          onChange={(e) => setCorpo(e.target.value)}
          rows={3}
          maxLength={1024}
          required
          className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
        />
      </label>
      {n > 0 && (
        <div className="grid gap-2 sm:grid-cols-3">
          {Array.from({ length: n }, (_, i) => (
            <label key={i} className="space-y-1">
              <span className="text-muted-foreground text-xs">{`{{${i + 1}}}`} é</span>
              <NativeSelect
                name="variaveis"
                value={vars[i] ?? ""}
                onChange={(e) => setVars((v) => Object.assign([...v], { [i]: e.target.value }))}
                className="h-9"
                required
              >
                <option value="">escolha…</option>
                {VARIAVEIS.map((v) => (
                  <option key={v} value={v}>
                    {ROTULO_VARIAVEL[v]}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={modelo?.ativo ?? false} className="size-4" />
          Aprovado na Meta e ligado
        </label>
        <Button type="submit" size="sm" variant={modelo ? "outline" : "default"} disabled={pendente}>
          {modelo ? "Salvar" : "Criar modelo"}
        </Button>
        {estado && (
          <p role="status" className={cn("text-sm", estado.ok ? "text-primary" : "text-destructive")}>
            {estado.mensagem}
          </p>
        )}
      </div>
    </form>
  );
}
