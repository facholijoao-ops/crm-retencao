import type { Metadata } from "next";

import { Alert } from "@/components/ui/alert";
import { Logo } from "@/components/logo";

import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Entrar" };

export default async function PaginaLogin({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo className="size-14" />
          <div>
            <h1 className="text-2xl font-bold">CRM Retenção</h1>
            <p className="text-muted-foreground text-sm">
              Nenhum cliente sem recontato.
            </p>
          </div>
        </div>
        {erro === "link" && (
          <Alert variant="destructive">
            Esse link de acesso não vale mais (cada link entra uma vez só e
            vence em 1 hora). Peça um novo e toque no e-mail mais recente.
          </Alert>
        )}
        <FormLogin />
      </div>
    </main>
  );
}
