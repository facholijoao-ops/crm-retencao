import { cn } from "@/lib/utils";

/** Folha verde, a marca do app. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("text-primary size-8", className)} aria-hidden>
      <path
        fill="currentColor"
        d="M5 27c-1-9 3-17 13-21 3-1 7-1 9-1-1 3-1 7-3 10-4 8-11 11-19 12Z"
        opacity=".85"
      />
      <path fill="currentColor" d="M13 28c1-6 4-11 9-15-3 5-5 9-6 15h-3Z" />
    </svg>
  );
}
