"use client";

import { useActionState, useState } from "react";
import { ImageUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Empresa, EtapaFunil } from "@/lib/database.types";

import type { EstadoAcao } from "./acoes";
import { salvarEmpresa, salvarEtapa } from "./acoes-funil";

function Mensagem({ estado }: { estado: EstadoAcao }) {
  if (!estado) return null;
  return (
    <p role="status" className={estado.ok ? "text-primary text-sm" : "text-destructive text-sm"}>
      {estado.mensagem}
    </p>
  );
}

const ROTULO_TIPO = { aberta: "Em andamento", ganho: "Ganho (vira pedido)", perdido: "Perdido (pede motivo)" } as const;

export function FormEtapa({ etapa, proximaOrdem }: { etapa: EtapaFunil | null; proximaOrdem: number }) {
  const [estado, acao, pendente] = useActionState(salvarEtapa, null);
  const fechada = etapa && etapa.tipo !== "aberta";
  return (
    <form action={acao} className="grid items-end gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_5rem_auto_auto]">
      <input type="hidden" name="id" value={etapa?.id ?? ""} />
      <div className="space-y-1">
        <Label className="text-xs">{etapa ? ROTULO_TIPO[etapa.tipo] : "Nova etapa em andamento"}</Label>
        <Input name="nome" defaultValue={etapa?.nome ?? ""} placeholder="Ex.: Visita técnica" required />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Ordem</Label>
        <Input
          name="ordem"
          type="number"
          min={1}
          max={999}
          defaultValue={etapa?.ordem ?? proximaOrdem}
          disabled={!!fechada}
          className="tabular-nums"
        />
        {fechada && <input type="hidden" name="ordem" value={etapa.ordem} />}
      </div>
      {etapa && !fechada ? (
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="ativa" defaultChecked={etapa.ativa} className="size-4" /> Ativa
        </label>
      ) : (
        <span className="hidden sm:block" />
      )}
      <Button type="submit" variant={etapa ? "outline" : "default"} disabled={pendente}>
        {etapa ? "Salvar" : "Criar"}
      </Button>
      <div className="sm:col-span-4">
        <Mensagem estado={estado} />
      </div>
    </form>
  );
}

/** Lê a imagem, reduz para no máximo 480 px e devolve data URL (PNG mantém transparência). */
async function reduzirImagem(arquivo: File): Promise<string> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = erro;
      i.src = url;
    });
    const escala = Math.min(1, 480 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = arquivo.type === "image/png";
    return canvas.toDataURL(png ? "image/png" : "image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function FormEmpresa({ empresa }: { empresa: Empresa }) {
  const [estado, acao, pendente] = useActionState(salvarEmpresa, null);
  const [logo, setLogo] = useState<string>("");
  const [previa, setPrevia] = useState<string | null>(empresa.logo);
  const [erroLogo, setErroLogo] = useState<string | null>(null);

  return (
    <form action={acao} className="space-y-4">
      <input type="hidden" name="logo" value={logo} />
      <div className="flex flex-wrap items-center gap-4">
        <div className="bg-muted/40 flex h-20 w-40 items-center justify-center rounded-lg border">
          {previa ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previa} alt="Logo da empresa" className="max-h-16 max-w-36 object-contain" />
          ) : (
            <span className="text-muted-foreground text-xs">Sem logo</span>
          )}
        </div>
        <div className="space-y-1.5">
          <label className="border-input hover:bg-muted inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium">
            <ImageUp className="size-4" /> Escolher logo (PNG ou JPG)
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              onChange={async (e) => {
                setErroLogo(null);
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const dado = await reduzirImagem(f);
                  if (dado.length > 400_000) throw new Error();
                  setLogo(dado);
                  setPrevia(dado);
                } catch {
                  setErroLogo("Não consegui usar esta imagem. Tente um PNG ou JPG menor.");
                }
              }}
            />
          </label>
          {previa && (
            <button
              type="button"
              className="text-muted-foreground block text-xs underline"
              onClick={() => {
                setLogo("remover");
                setPrevia(null);
              }}
            >
              Remover logo
            </button>
          )}
          {erroLogo && <p className="text-destructive text-xs">{erroLogo}</p>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Nome da empresa</Label>
          <Input name="nome" defaultValue={empresa.nome} required />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">CNPJ</Label>
          <Input name="cnpj" defaultValue={empresa.cnpj ?? ""} placeholder="00.000.000/0001-00" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Telefone</Label>
          <Input name="telefone" defaultValue={empresa.telefone ?? ""} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Validade da proposta (dias)</Label>
          <Input
            name="validade_proposta_dias"
            type="number"
            min={1}
            max={180}
            defaultValue={empresa.validade_proposta_dias}
          />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Endereço</Label>
          <Input name="endereco" defaultValue={empresa.endereco ?? ""} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Condições gerais (saem no fim de toda proposta)</Label>
          <textarea
            name="condicoes"
            defaultValue={empresa.condicoes ?? ""}
            rows={3}
            maxLength={2000}
            placeholder="Preços sujeitos a alteração sem aviso. Frete FOB. Pagamento conforme análise de crédito."
            className="border-input w-full rounded-md border bg-transparent px-3 py-2 text-base outline-none md:text-sm"
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pendente}>
          Salvar dados da proposta
        </Button>
        <Mensagem estado={estado} />
      </div>
    </form>
  );
}
