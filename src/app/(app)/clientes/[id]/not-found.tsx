import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function ClienteNaoEncontrado() {
  return (
    <div className="space-y-4 py-10 text-center">
      <h1 className="text-xl font-semibold">Cliente não encontrado</h1>
      <p className="text-muted-foreground text-sm">Ele não existe ou não está na sua carteira.</p>
      <Button asChild variant="outline">
        <Link href="/clientes">Voltar para os clientes</Link>
      </Button>
    </div>
  );
}
