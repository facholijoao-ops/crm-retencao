import { Badge } from "@/components/ui/badge";
import type { StatusCliente } from "@/lib/database.types";
import { ROTULO_STATUS } from "@/lib/formato";

const VARIANTE = { ativo: "secondary", em_risco: "warning", inativo: "destructive" } as const;

export function StatusBadge({ status }: { status: StatusCliente }) {
  return <Badge variant={VARIANTE[status]}>{ROTULO_STATUS[status]}</Badge>;
}
