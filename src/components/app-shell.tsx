"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Handshake,
  KeyRound,
  ListChecks,
  LogOut,
  MapPin,
  MessagesSquare,
  Settings,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";

import { BuscaRapida, SinoTarefas } from "@/components/atalhos-topo";
import { Avatar } from "@/components/avatar";
import { Logo } from "@/components/logo";
import { InstalarApp } from "@/components/pwa";
import type { Perfil } from "@/lib/database.types";
import { cn } from "@/lib/utils";

type Item = {
  href: string;
  rotulo: string;
  curto: string;
  Icone: LucideIcon;
  contador?: number;
  /** fica fora da barra inferior do celular */
  soComputador?: boolean;
};

function itensDo(perfil: Perfil, pendentes: number): Item[] {
  const tarefas: Item = {
    href: "/tarefas",
    rotulo: "Tarefas",
    curto: "Tarefas",
    Icone: ListChecks,
    contador: pendentes,
  };
  const clientes: Item = {
    href: "/clientes",
    rotulo: perfil === "vendedor" ? "Minha carteira" : "Clientes",
    curto: perfil === "vendedor" ? "Carteira" : "Clientes",
    Icone: Users,
  };
  const funil: Item = {
    href: "/oportunidades",
    rotulo: "Oportunidades",
    curto: "Funil",
    Icone: Handshake,
  };
  const visitas: Item = {
    href: "/visitas",
    rotulo: "Visitas",
    curto: "Visitas",
    Icone: MapPin,
  };
  const zap: Item = {
    href: "/conversas",
    rotulo: "WhatsApp",
    curto: "WhatsApp",
    Icone: MessagesSquare,
  };
  if (perfil === "vendedor") return [tarefas, visitas, zap, funil, clientes];
  const painel: Item = {
    href: "/painel",
    rotulo: "Painel",
    curto: "Painel",
    Icone: BarChart3,
  };
  if (perfil === "chefe")
    return [painel, tarefas, visitas, zap, funil, clientes];
  return [
    painel,
    tarefas,
    visitas,
    zap,
    funil,
    clientes,
    {
      href: "/importar",
      rotulo: "Importar ERP",
      curto: "Importar",
      Icone: Upload,
      soComputador: true,
    },
    {
      href: "/configuracoes",
      rotulo: "Configurações",
      curto: "Ajustes",
      Icone: Settings,
      soComputador: true,
    },
  ];
}

function ativo(caminho: string, href: string) {
  return caminho === href || caminho.startsWith(`${href}/`);
}

export function AppShell({
  perfil,
  nome,
  descricao,
  pendentes,
  children,
}: {
  perfil: Perfil;
  nome: string;
  descricao: string;
  /** tarefas abertas que vencem hoje ou já venceram */
  pendentes: number;
  children: React.ReactNode;
}) {
  const caminho = usePathname();
  const itens = itensDo(perfil, pendentes);

  return (
    <div className="flex min-h-dvh flex-1">
      {/* menu lateral (computador) */}
      <aside className="bg-card sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r md:flex">
        <Link href="/" className="flex items-center gap-2 px-5 pt-6 pb-8">
          <Logo className="size-9" />
          <span className="font-semibold">CRM Retenção</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {itens.map(({ href, rotulo, Icone, contador }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[0.95rem] transition-colors",
                ativo(caminho, href)
                  ? "bg-accent text-accent-foreground border-primary -ml-px border-l-[3px] font-semibold"
                  : "text-foreground/80 hover:bg-muted",
              )}
            >
              <Icone className="size-5" />
              <span className="flex-1">{rotulo}</span>
              {!!contador && (
                <span className="bg-sucesso-suave text-sucesso rounded-full px-2 text-xs font-semibold tabular-nums">
                  {contador}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <InstalarApp className="px-3 pb-2" />
        <div className="flex items-center gap-3 border-t px-4 py-4">
          <Avatar
            nome={nome}
            className="bg-accent text-accent-foreground size-9"
          />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-semibold">{nome}</div>
            <div className="text-muted-foreground truncate text-xs">
              {descricao}
            </div>
          </div>
          <Link
            href="/senha"
            className="hover:bg-muted rounded-md p-1.5"
            aria-label="Minha senha"
            title="Minha senha"
          >
            <KeyRound className="text-muted-foreground size-4" />
          </Link>
          <form action="/sair" method="post">
            <button
              type="submit"
              className="hover:bg-muted rounded-md p-1.5"
              aria-label="Sair"
              title="Sair"
            >
              <LogOut className="text-muted-foreground size-4" />
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* topo (celular) */}
        <header className="bg-card/95 sticky top-0 z-20 flex items-center gap-2 border-b px-4 py-2 backdrop-blur md:hidden">
          <Logo className="size-7" />
          <span className="flex-1 font-semibold">CRM Retenção</span>
          <InstalarApp compacto />
          <BuscaRapida className="border-0 shadow-none" />
          <Avatar nome={nome} className="bg-accent text-accent-foreground" />
          <Link
            href="/senha"
            className="hover:bg-muted rounded-md p-2"
            aria-label="Minha senha"
            title="Minha senha"
          >
            <KeyRound className="text-muted-foreground size-4" />
          </Link>
          <form action="/sair" method="post">
            <button
              type="submit"
              className="hover:bg-muted rounded-md p-2"
              aria-label="Sair"
              title="Sair"
            >
              <LogOut className="text-muted-foreground size-4" />
            </button>
          </form>
        </header>

        <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 md:px-8 md:pt-8 md:pb-10">
          {/* lupa e sino (computador), como nos mockups */}
          <div className="absolute top-8 right-8 z-10 hidden items-center gap-2 md:flex">
            <BuscaRapida />
            <SinoTarefas pendentes={pendentes} />
          </div>
          {children}
        </main>

        {/* barra inferior (celular) */}
        <nav className="bg-card/95 fixed inset-x-0 bottom-0 z-20 flex border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          {itens
            .filter((i) => !i.soComputador)
            .map(({ href, curto, Icone, contador }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex flex-1 flex-col items-center gap-0.5 py-2 text-xs",
                  ativo(caminho, href)
                    ? "text-primary font-semibold"
                    : "text-muted-foreground",
                )}
              >
                <span className="relative">
                  <Icone className="size-5.5" />
                  {!!contador && (
                    <span className="bg-perigo absolute -top-1.5 -right-2.5 min-w-4 rounded-full px-1 text-center text-[0.65rem] leading-4 font-semibold text-white tabular-nums">
                      {contador > 99 ? "99+" : contador}
                    </span>
                  )}
                </span>
                {curto}
              </Link>
            ))}
        </nav>
      </div>
    </div>
  );
}
