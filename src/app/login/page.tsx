import type { Metadata } from "next";

import { Logo } from "@/components/logo";

import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Entrar" };

export default function PaginaLogin() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo className="size-14" />
          <div>
            <h1 className="text-2xl font-bold">CRM Retenção</h1>
            <p className="text-muted-foreground text-sm">Nenhum cliente sem recontato.</p>
          </div>
        </div>
        <FormLogin />
      </div>
    </main>
  );
}
