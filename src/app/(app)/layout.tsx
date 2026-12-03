import Link from "next/link";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ROTULO_PERFIL } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { NavLink } from "@/components/nav-link";

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const usuario = await usuarioAtual();

  const links =
    usuario.perfil === "gerencia"
      ? [
          { href: "/clientes", rotulo: "Clientes" },
          { href: "/importar", rotulo: "Importar ERP" },
          { href: "/configuracoes", rotulo: "Configurações" },
        ]
      : usuario.perfil === "chefe"
        ? [{ href: "/clientes", rotulo: "Clientes da região" }]
        : [{ href: "/clientes", rotulo: "Minha carteira" }];

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="bg-card sticky top-0 z-10 border-b">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2">
          <Link href="/" className="font-semibold whitespace-nowrap">
            CRM Retenção
          </Link>
          <nav className="flex flex-1 gap-1 overflow-x-auto">
            {links.map((l) => (
              <NavLink key={l.href} href={l.href}>
                {l.rotulo}
              </NavLink>
            ))}
          </nav>
          <div className="hidden text-right text-xs leading-tight sm:block">
            <div className="font-medium">{usuario.nome}</div>
            <div className="text-muted-foreground">{ROTULO_PERFIL[usuario.perfil]}</div>
          </div>
          <form action="/sair" method="post">
            <Button variant="ghost" size="icon" type="submit" aria-label="Sair" title="Sair">
              <LogOut />
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-4">{children}</main>
    </div>
  );
}
