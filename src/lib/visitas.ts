import type { StatusVisita, TipoVisita } from "@/lib/database.types";

export type Ponto = { lat: number; lng: number };

export const ROTULO_STATUS_VISITA: Record<StatusVisita, string> = {
  planejada: "Planejada",
  em_andamento: "Em andamento",
  realizada: "Feita",
  cancelada: "Cancelada",
};

export const ROTULO_TIPO_VISITA: Record<TipoVisita, string> = {
  comercial: "Comercial",
  tecnica: "Técnica",
};

export const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

/** Distância em km entre dois pontos (fórmula de haversine). */
export function distanciaKm(a: Ponto, b: Ponto): number {
  const R = 6371;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function custo(origem: Ponto | null, ordem: Ponto[]): number {
  let total = 0;
  let atual = origem;
  for (const p of ordem) {
    if (atual) total += distanciaKm(atual, p);
    atual = p;
  }
  return total;
}

/**
 * Ordem das paradas com o menor caminho (sem voltar ao início): vizinho mais próximo a partir da origem
 * e depois 2-opt até não melhorar mais. Para os 5 a 15 clientes de um dia, fica no ótimo ou muito perto.
 * Sem origem, começa pela parada que dá o menor total.
 */
export function otimizarRota<T extends Ponto>(paradas: T[], origem: Ponto | null = null): T[] {
  if (paradas.length <= 1) return [...paradas];
  const vizinho = (inicio: Ponto | null, resto: T[]) => {
    const ordem: T[] = [];
    const livres = [...resto];
    let atual = inicio;
    while (livres.length) {
      let melhor = 0;
      if (atual) {
        let menor = Infinity;
        livres.forEach((p, i) => {
          const d = distanciaKm(atual!, p);
          if (d < menor) {
            menor = d;
            melhor = i;
          }
        });
      }
      atual = livres[melhor];
      ordem.push(livres.splice(melhor, 1)[0]);
    }
    return ordem;
  };
  const candidatas = origem
    ? [vizinho(origem, paradas)]
    : paradas.map((p, i) => [
        p,
        ...vizinho(
          p,
          paradas.filter((_, j) => j !== i),
        ),
      ]);

  let melhor = candidatas[0];
  let melhorCusto = Infinity;
  for (let ordem of candidatas) {
    // 2-opt: inverte trechos enquanto encurtar o caminho
    let melhorou = true;
    let c = custo(origem, ordem);
    while (melhorou) {
      melhorou = false;
      for (let i = 0; i < ordem.length - 1; i++) {
        for (let k = i + 1; k < ordem.length; k++) {
          const nova = [...ordem.slice(0, i), ...ordem.slice(i, k + 1).reverse(), ...ordem.slice(k + 1)];
          const nc = custo(origem, nova);
          if (nc < c - 1e-9) {
            ordem = nova;
            c = nc;
            melhorou = true;
          }
        }
      }
    }
    if (c < melhorCusto) {
      melhorCusto = c;
      melhor = ordem;
    }
  }
  return melhor;
}

/** Soma das distâncias em linha reta do caminho (a estrada costuma ser 20% a 40% maior). */
export function distanciaRota(origem: Ponto | null, ordem: Ponto[]): number {
  return custo(origem, ordem);
}

const coord = (p: Ponto) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/**
 * Link do Google Maps com o roteiro inteiro. Sem origem, parte de onde o celular estiver.
 * O Google aceita até 9 paradas intermediárias pelo link; as demais ficam para um segundo link.
 */
export function linkGoogleMaps(paradas: Ponto[], origem: Ponto | null = null): string | null {
  if (!paradas.length) return null;
  const destino = paradas[paradas.length - 1];
  const meio = paradas.slice(0, -1).slice(0, 9);
  const q = new URLSearchParams({ api: "1", destination: coord(destino), travelmode: "driving" });
  if (origem) q.set("origin", coord(origem));
  if (meio.length) q.set("waypoints", meio.map(coord).join("|"));
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

/** Link do Waze para navegar até uma parada (o Waze não faz roteiro com várias paradas pelo link). */
export function linkWaze(p: Ponto): string {
  return `https://waze.com/ul?ll=${coord(p)}&navigate=yes`;
}

/** Segunda a domingo da semana da data (aaaa-mm-dd), com deslocamento em semanas. */
export function diasDaSemana(dataISO: string, deslocamento = 0): string[] {
  const d = new Date(`${dataISO}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = segunda
  d.setUTCDate(d.getUTCDate() - dow + 7 * deslocamento);
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setUTCDate(d.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

/** Planejado × feito: visita feita conta mesmo sem planejamento; cancelada não conta como planejada. */
export function resumoVisitas(visitas: { status: StatusVisita; planejada_para: string }[], hojeISO: string) {
  let planejadas = 0;
  let feitas = 0;
  let atrasadas = 0;
  for (const v of visitas) {
    if (v.status === "cancelada") continue;
    planejadas++;
    if (v.status === "realizada") feitas++;
    else if (v.planejada_para < hojeISO) atrasadas++;
  }
  return { planejadas, feitas, atrasadas, pct: planejadas ? Math.round((feitas / planejadas) * 100) : null };
}

/** Duração legível entre check-in e check-out. */
export function duracao(inicio: string | null, fim: string | null): string | null {
  if (!inicio || !fim) return null;
  const min = Math.max(0, Math.round((Date.parse(fim) - Date.parse(inicio)) / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}
