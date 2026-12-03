import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function PageHeader({
  titulo,
  subtitulo,
  voltar,
  acoes,
}: {
  titulo: string;
  subtitulo?: React.ReactNode;
  voltar?: string;
  acoes?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      {voltar && (
        <Link
          href={voltar}
          className="hover:bg-muted -ml-2 mt-0.5 rounded-md p-1.5"
          aria-label="Voltar"
          title="Voltar"
        >
          <ArrowLeft className="size-5" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold tracking-tight md:text-[1.75rem]">{titulo}</h1>
        {subtitulo && <p className="text-muted-foreground mt-0.5 text-sm md:text-base">{subtitulo}</p>}
      </div>
      {acoes}
    </div>
  );
}
