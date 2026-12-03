import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { StatusCliente } from "@/lib/database.types";
import { ROTULO_STATUS } from "@/lib/formato";

const ESTILO = {
  ativo: { variante: "sucesso", Icone: CheckCircle2 },
  em_risco: { variante: "alerta", Icone: AlertTriangle },
  inativo: { variante: "perigo", Icone: XCircle },
} as const;

export function StatusBadge({ status }: { status: StatusCliente }) {
  const { variante, Icone } = ESTILO[status];
  return (
    <Badge variant={variante} className="py-1">
      <Icone className="size-3.5" />
      {ROTULO_STATUS[status]}
    </Badge>
  );
}

/** Ponto colorido do status (cartões de KPI e listas compactas). */
export function PontoStatus({ status }: { status: StatusCliente }) {
  const cor = { ativo: "bg-sucesso", em_risco: "bg-alerta", inativo: "bg-perigo" }[status];
  return <span className={`inline-block size-2.5 rounded-full ${cor}`} aria-hidden />;
}
