import type { Metadata } from "next";

import { EntrarComLink } from "./entrar-com-link";

export const metadata: Metadata = { title: "Entrando…" };

export default function PaginaEntrar() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <EntrarComLink />
    </main>
  );
}
