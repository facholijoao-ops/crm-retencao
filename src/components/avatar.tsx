import { cn } from "@/lib/utils";

export function iniciais(nome: string | null | undefined) {
  if (!nome) return "—";
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

export function Avatar({ nome, className }: { nome: string | null | undefined; className?: string }) {
  return (
    <span
      className={cn(
        "bg-muted text-muted-foreground inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        className,
      )}
      aria-hidden
    >
      {iniciais(nome)}
    </span>
  );
}
