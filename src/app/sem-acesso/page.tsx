import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

export default function SemAcesso() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="flex max-w-sm flex-col items-center space-y-4 text-center">
        <Logo className="size-12" />
        <h1 className="text-xl font-semibold">Seu acesso não está liberado</h1>
        <p className="text-muted-foreground text-sm">
          Seu e-mail entrou, mas não há cadastro ativo no CRM. Peça para a gerência liberar o seu usuário.
        </p>
        <form action="/sair" method="post">
          <Button variant="outline" type="submit">
            Sair
          </Button>
        </form>
      </div>
    </main>
  );
}
