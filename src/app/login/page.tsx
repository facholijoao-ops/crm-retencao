import type { Metadata } from "next";

import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Entrar" };

export default function PaginaLogin() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">CRM Retenção</h1>
          <p className="text-muted-foreground text-sm">Entre com o seu e-mail da empresa.</p>
        </div>
        <FormLogin />
      </div>
    </main>
  );
}
