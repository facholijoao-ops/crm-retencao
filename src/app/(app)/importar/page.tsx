import type { Metadata } from "next";

import { exigirPerfil } from "@/lib/sessao";

import { Importador } from "./importador";

export const metadata: Metadata = { title: "Importar ERP" };

export default async function PaginaImportar() {
  await exigirPerfil("gerencia");
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Importar ERP</h1>
        <p className="text-muted-foreground text-sm">
          Envie o .xlsx com as abas <b>clientes</b> e <b>compras</b> (ou os dois .csv). Nada é gravado antes de você
          conferir a prévia. Importar o mesmo arquivo de novo não duplica compras.
        </p>
      </div>
      <Importador />
    </div>
  );
}
