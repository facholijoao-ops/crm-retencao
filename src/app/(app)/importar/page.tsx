import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { exigirPerfil } from "@/lib/sessao";

import { Importador } from "./importador";

export const metadata: Metadata = { title: "Importar ERP" };

export default async function PaginaImportar() {
  await exigirPerfil("gerencia");
  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Importação de planilha"
        subtitulo="Envie a planilha do ERP e veja o que vai entrar e o que precisa corrigir antes de gravar."
      />
      <Importador />
    </div>
  );
}
