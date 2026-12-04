import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";

import { FormSenha } from "./form-senha";

export const metadata: Metadata = { title: "Minha senha" };

export default function PaginaSenha() {
  return (
    <div className="max-w-md space-y-6">
      <PageHeader
        titulo="Minha senha"
        subtitulo="Com senha você entra sem esperar e-mail."
      />
      <FormSenha />
    </div>
  );
}
