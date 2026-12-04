"use client";

import { useActionState, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { Perfil, Regiao, RegrasRegua, Usuario } from "@/lib/database.types";
import { ROTULO_PERFIL } from "@/lib/formato";

import { atualizarUsuario, criarUsuario, rodarReguaAgora, salvarRegiao, salvarRegras, type EstadoAcao } from "./acoes";

type Opcao = { id: string; nome: string };
export type OpcaoSupervisor = Opcao & { regiao_id: string | null };

function Mensagem({ estado }: { estado: EstadoAcao }) {
  if (!estado) return null;
  return (
    <p role="status" className={estado.ok ? "text-primary text-sm" : "text-destructive text-sm"}>
      {estado.mensagem}
    </p>
  );
}

function CamposPerfilRegiao({
  perfilInicial,
  regiaoInicial,
  regioes,
  supervisores,
  supervisorInicial,
  prefixo,
}: {
  perfilInicial: Perfil;
  regiaoInicial: string | null;
  regioes: Opcao[];
  supervisores: OpcaoSupervisor[];
  supervisorInicial: string | null;
  prefixo: string;
}) {
  const [perfil, setPerfil] = useState<Perfil>(perfilInicial);
  const [regiao, setRegiao] = useState<string>(regiaoInicial ?? "");
  const daRegiao = supervisores.filter((s) => s.regiao_id === regiao && s.id !== prefixo);
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor={`${prefixo}-perfil`} className="text-xs">
          Perfil
        </Label>
        <NativeSelect
          id={`${prefixo}-perfil`}
          name="perfil"
          value={perfil}
          onChange={(e) => setPerfil(e.target.value as Perfil)}
        >
          {(Object.keys(ROTULO_PERFIL) as Perfil[]).map((p) => (
            <option key={p} value={p}>
              {ROTULO_PERFIL[p]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${prefixo}-regiao`} className="text-xs">
          Região
        </Label>
        <NativeSelect
          id={`${prefixo}-regiao`}
          name="regiao_id"
          value={regiao}
          onChange={(e) => setRegiao(e.target.value)}
          disabled={perfil === "gerencia"}
        >
          <option value="">{perfil === "gerencia" ? "Todas (gerência)" : "Escolha…"}</option>
          {regioes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${prefixo}-supervisor`} className="text-xs">
          Supervisor
        </Label>
        <NativeSelect
          id={`${prefixo}-supervisor`}
          name="supervisor_id"
          key={`${regiao}-${perfil}`}
          defaultValue={daRegiao.some((s) => s.id === supervisorInicial) ? (supervisorInicial ?? "") : ""}
          disabled={perfil !== "vendedor" || !daRegiao.length}
        >
          <option value="">
            {perfil !== "vendedor" ? "Só para representante" : daRegiao.length ? "Sem supervisor" : "Região sem supervisor"}
          </option>
          {daRegiao.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nome}
            </option>
          ))}
        </NativeSelect>
      </div>
    </>
  );
}

export function FormNovoUsuario({ regioes, supervisores }: { regioes: Opcao[]; supervisores: OpcaoSupervisor[] }) {
  const [estado, acao, pendente] = useActionState(criarUsuario, null);
  return (
    <form action={acao} className="bg-muted/50 space-y-3 rounded-lg border p-3">
      <div className="text-sm font-medium">Novo usuário</div>
      <div className="grid gap-2 sm:grid-cols-5">
        <div className="space-y-1">
          <Label htmlFor="novo-nome" className="text-xs">
            Nome
          </Label>
          <Input id="novo-nome" name="nome" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="novo-email" className="text-xs">
            E-mail
          </Label>
          <Input id="novo-email" name="email" type="email" required />
        </div>
        <CamposPerfilRegiao
          perfilInicial="vendedor"
          regiaoInicial={null}
          regioes={regioes}
          supervisores={supervisores}
          supervisorInicial={null}
          prefixo="novo"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pendente}>
          {pendente ? "Cadastrando…" : "Cadastrar"}
        </Button>
        <Mensagem estado={estado} />
      </div>
    </form>
  );
}

export function LinhaUsuario({
  usuario,
  regioes,
  supervisores,
  souEu,
}: {
  usuario: Usuario;
  regioes: Opcao[];
  supervisores: OpcaoSupervisor[];
  souEu: boolean;
}) {
  const [estado, acao, pendente] = useActionState(atualizarUsuario, null);
  return (
    <form action={acao} className="space-y-2 p-3">
      <input type="hidden" name="id" value={usuario.id} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{usuario.email}</span>
        {!usuario.ativo && <Badge variant="outline">Desativado</Badge>}
        {souEu && <Badge variant="secondary">Você</Badge>}
      </div>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto_auto]">
        <div className="space-y-1">
          <Label htmlFor={`${usuario.id}-nome`} className="text-xs">
            Nome
          </Label>
          <Input id={`${usuario.id}-nome`} name="nome" defaultValue={usuario.nome} required />
        </div>
        <CamposPerfilRegiao
          perfilInicial={usuario.perfil}
          regiaoInicial={usuario.regiao_id}
          regioes={regioes}
          supervisores={supervisores}
          supervisorInicial={usuario.supervisor_id}
          prefixo={usuario.id}
        />
        <label className="flex h-10 items-center gap-2 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={usuario.ativo} className="size-4" /> Ativo
        </label>
        <Button type="submit" variant="secondary" disabled={pendente}>
          {pendente ? "Salvando…" : "Salvar"}
        </Button>
      </div>
      <Mensagem estado={estado} />
    </form>
  );
}

export function FormRegiao({
  regiao,
  chefes,
  gerentes,
}: {
  regiao: Regiao | null;
  chefes: Opcao[];
  gerentes: Opcao[];
}) {
  const [estado, acao, pendente] = useActionState(salvarRegiao, null);
  const prefixo = regiao?.id ?? "nova-regiao";
  return (
    <form action={acao} className={regiao ? "space-y-2 border-b pb-3" : "bg-muted/50 space-y-2 rounded-lg border p-3"}>
      {!regiao && <div className="text-sm font-medium">Nova região</div>}
      <input type="hidden" name="id" value={regiao?.id ?? ""} />
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <div className="space-y-1">
          <Label htmlFor={`${prefixo}-nome`} className="text-xs">
            Nome
          </Label>
          <Input id={`${prefixo}-nome`} name="nome" defaultValue={regiao?.nome ?? ""} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${prefixo}-chefe`} className="text-xs">
            Gerente regional
          </Label>
          <NativeSelect
            id={`${prefixo}-chefe`}
            name="chefe_id"
            defaultValue={regiao?.chefe_id ?? ""}
            disabled={!regiao}
          >
            <option value="">{regiao ? "Sem gerente regional" : "Cadastre o gerente regional depois"}</option>
            {chefes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${prefixo}-gerente`} className="text-xs">
            Gerente responsável
          </Label>
          <NativeSelect id={`${prefixo}-gerente`} name="gerente_id" defaultValue={regiao?.gerente_id ?? ""}>
            <option value="">Toda a gerência</option>
            {gerentes.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nome}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="secondary" disabled={pendente}>
          {pendente ? "Salvando…" : regiao ? "Salvar" : "Criar"}
        </Button>
      </div>
      <label className="flex w-fit items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="piloto"
          defaultChecked={regiao?.piloto ?? false}
          className="accent-primary size-4"
        />
        Região do piloto
      </label>
      <Mensagem estado={estado} />
    </form>
  );
}

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function FormRegua({ regras }: { regras: RegrasRegua }) {
  const [estado, salvar, salvando] = useActionState(salvarRegras, null);
  const [estadoRodar, rodar, rodando] = useActionState(rodarReguaAgora, null);
  return (
    <div className="space-y-4">
      <form action={salvar} className="grid items-end gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="prazo-vendedor" className="text-xs">
            Prazo do representante (dias)
          </Label>
          <Input
            id="prazo-vendedor"
            name="prazo_vendedor_dias"
            type="number"
            min={1}
            max={60}
            defaultValue={regras.prazo_vendedor_dias}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="prazo-chefe" className="text-xs">
            Prazo de cada escalada (dias)
          </Label>
          <Input
            id="prazo-chefe"
            name="prazo_chefe_dias"
            type="number"
            min={1}
            max={60}
            defaultValue={regras.prazo_chefe_dias}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="multiplicador" className="text-xs">
            Inativo após (× ritmo)
          </Label>
          <Input
            id="multiplicador"
            name="multiplicador_inativo"
            inputMode="decimal"
            defaultValue={String(regras.multiplicador_inativo).replace(".", ",")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="inicio-safra" className="text-xs">
            Safra começa em
          </Label>
          <NativeSelect id="inicio-safra" name="inicio_safra_mes" defaultValue={regras.inicio_safra_mes}>
            {MESES.map((m, i) => (
              <option key={m} value={i + 1}>
                01/{String(i + 1).padStart(2, "0")} ({m})
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="periodo" className="text-xs">
            Período da retenção
          </Label>
          <NativeSelect id="periodo" name="periodo_meses" defaultValue={regras.periodo_meses}>
            <option value={12}>12 meses (safra)</option>
            <option value={6}>6 meses</option>
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="antecedencia" className="text-xs">
            Aviso antes da janela de compra (dias)
          </Label>
          <Input
            id="antecedencia"
            name="antecedencia_janela_dias"
            type="number"
            min={0}
            max={120}
            defaultValue={regras.antecedencia_janela_dias}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tolerancia" className="text-xs">
            Inadimplente após (dias de atraso)
          </Label>
          <Input
            id="tolerancia"
            name="credito_tolerancia_dias"
            type="number"
            min={0}
            max={60}
            defaultValue={regras.credito_tolerancia_dias}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="alerta-limite" className="text-xs">
            Avisar com limite usado em (%)
          </Label>
          <Input
            id="alerta-limite"
            name="credito_alerta_pct"
            type="number"
            min={50}
            max={100}
            defaultValue={regras.credito_alerta_pct}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bom-pagador" className="text-xs">
            Bom pagador: títulos pagos em dia (%)
          </Label>
          <Input
            id="bom-pagador"
            name="bom_pagador_pct"
            type="number"
            min={50}
            max={100}
            defaultValue={regras.bom_pagador_pct}
          />
        </div>
        <p className="text-muted-foreground text-xs sm:col-span-2">
          Bom pagador = pelo menos 3 títulos pagos em 24 meses, nessa porcentagem em dia, e nada vencido além da
          tolerância. Bom pagador que parou de comprar vira prioridade máxima da régua.
        </p>
        <Button type="submit" disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar regras"}
        </Button>
      </form>
      <Mensagem estado={estado} />
      <form action={rodar} className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button type="submit" variant="outline" disabled={rodando}>
          {rodando ? "Rodando…" : "Rodar a régua agora"}
        </Button>
        <span className="text-muted-foreground text-sm">
          Roda sozinha todo dia às 6h. Rodar de novo no mesmo dia não duplica tarefas.
        </span>
      </form>
      <Mensagem estado={estadoRodar} />
    </div>
  );
}
