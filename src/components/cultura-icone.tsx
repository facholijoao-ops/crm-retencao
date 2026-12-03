import { Beef, Carrot, Coffee, Leaf, Milk, Sprout, Tractor, Wheat } from "lucide-react";

import { cn } from "@/lib/utils";

function Icone({ cultura }: { cultura: string | null }) {
  const c = (cultura ?? "").toLowerCase();
  const classe = "size-[55%]";
  if (c.includes("leite")) return <Milk className={classe} />;
  if (c.includes("gado") || c.includes("boi") || c.includes("pecu")) return <Beef className={classe} />;
  if (c.includes("milho") || c.includes("trigo") || c.includes("sorgo")) return <Wheat className={classe} />;
  if (c.includes("café") || c.includes("cafe")) return <Coffee className={classe} />;
  if (c.includes("horti") || c.includes("legum")) return <Carrot className={classe} />;
  if (c.includes("cana")) return <Leaf className={classe} />;
  if (c.includes("soja") || c.includes("algod") || c.includes("feij")) return <Sprout className={classe} />;
  return <Tractor className={classe} />;
}

/** Ícone da cultura do cliente num quadrado suave (lista e ficha). */
export function CulturaIcone({ cultura, className }: { cultura: string | null; className?: string }) {
  return (
    <span
      className={cn(
        "bg-muted text-foreground/70 inline-flex size-9 shrink-0 items-center justify-center rounded-lg",
        className,
      )}
      aria-hidden
    >
      <Icone cultura={cultura} />
    </span>
  );
}
