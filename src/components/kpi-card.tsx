import Link from "next/link";

import { cn } from "@/lib/utils";

export type Tom = "neutro" | "sucesso" | "alerta" | "perigo";

const TOM: Record<Tom, string> = {
  neutro: "bg-card",
  sucesso: "bg-sucesso-suave border-sucesso/20",
  alerta: "bg-alerta-suave border-alerta/25",
  perigo: "bg-perigo-suave border-perigo/20",
};

const COR_ICONE: Record<Tom, string> = {
  neutro: "text-muted-foreground",
  sucesso: "text-sucesso",
  alerta: "text-alerta",
  perigo: "text-perigo",
};

/** Cartão de número grande dos mockups. Com href vira um filtro clicável. */
export function KpiCard({
  rotulo,
  valor,
  tom = "neutro",
  icone,
  extra,
  rodape,
  href,
  ativo,
  className,
}: {
  rotulo: string;
  valor: React.ReactNode;
  tom?: Tom;
  icone?: React.ReactNode;
  extra?: React.ReactNode;
  /** linha pequena embaixo do número (comparação, meta) */
  rodape?: React.ReactNode;
  href?: string;
  ativo?: boolean;
  className?: string;
}) {
  const conteudo = (
    <>
      <div className="flex items-start gap-2 text-sm leading-tight font-medium">
        {icone && <span className={cn("[&_svg]:size-4.5", COR_ICONE[tom])}>{icone}</span>}
        <span className="min-w-0">{rotulo}</span>
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <span className="text-2xl font-bold tabular-nums md:text-3xl">{valor}</span>
        {extra && <span className="text-muted-foreground pb-1 text-sm tabular-nums">{extra}</span>}
      </div>
      {rodape && <div className="text-muted-foreground mt-0.5 text-xs leading-snug">{rodape}</div>}
    </>
  );
  const classe = cn(
    "rounded-xl border px-4 py-3 shadow-xs transition-shadow",
    TOM[tom],
    href && "hover:shadow-md",
    ativo && "ring-primary ring-2",
    className,
  );
  return href ? (
    <Link href={href} className={classe} aria-current={ativo ? "true" : undefined}>
      {conteudo}
    </Link>
  ) : (
    <div className={classe}>{conteudo}</div>
  );
}
