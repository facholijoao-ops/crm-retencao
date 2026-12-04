"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

import { reatribuirVendedor } from "./acoes";

export function ReatribuirVendedor({
  clienteId,
  vendedorAtual,
  vendedores,
}: {
  clienteId: string;
  vendedorAtual: string | null;
  vendedores: { id: string; nome: string }[];
}) {
  const [estado, acao, pendente] = useActionState(reatribuirVendedor, null);

  return (
    <form action={acao} className="space-y-2">
      <input type="hidden" name="cliente_id" value={clienteId} />
      <Label htmlFor="vendedor_id">Trocar representante</Label>
      <div className="flex gap-2">
        <NativeSelect id="vendedor_id" name="vendedor_id" defaultValue={vendedorAtual ?? ""}>
          <option value="">Sem representante (tarefas vão para o gerente regional)</option>
          {vendedores.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nome}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="secondary" disabled={pendente}>
          {pendente ? "Salvando…" : "Salvar"}
        </Button>
      </div>
      {estado && (
        <p className={estado.ok ? "text-primary text-sm" : "text-destructive text-sm"} role="status">
          {estado.mensagem}
        </p>
      )}
    </form>
  );
}
