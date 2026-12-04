import { describe, expect, it } from "vitest";

import {
  diasDaSemana,
  distanciaKm,
  distanciaRota,
  duracao,
  linkGoogleMaps,
  linkWaze,
  otimizarRota,
  resumoVisitas,
} from "./visitas";

describe("distanciaKm", () => {
  it("Rio Verde → Jataí dá uns 85 km em linha reta", () => {
    const d = distanciaKm({ lat: -17.79, lng: -50.92 }, { lat: -17.88, lng: -51.72 });
    expect(d).toBeGreaterThan(80);
    expect(d).toBeLessThan(90);
  });
  it("mesmo ponto = 0", () => {
    expect(distanciaKm({ lat: -12, lng: -45 }, { lat: -12, lng: -45 })).toBe(0);
  });
});

describe("otimizarRota", () => {
  const linha = [0, 3, 1, 4, 2].map((i) => ({ id: i, lat: -17, lng: -50 + i * 0.1 }));

  it("pontos numa reta saem em ordem a partir da origem", () => {
    const r = otimizarRota(linha, { lat: -17, lng: -50.05 });
    expect(r.map((p) => p.id)).toEqual([0, 1, 2, 3, 4]);
  });

  it("sem origem começa numa ponta", () => {
    const ids = otimizarRota(linha).map((p) => p.id);
    expect([ids, [...ids].reverse()]).toContainEqual([0, 1, 2, 3, 4]);
  });

  it("nunca fica pior que a ordem original", () => {
    const pts = Array.from({ length: 10 }, (_, i) => ({
      lat: -17 + Math.sin(i * 7) * 0.3,
      lng: -50 + Math.cos(i * 3) * 0.3,
    }));
    const o = { lat: -17, lng: -50 };
    expect(distanciaRota(o, otimizarRota(pts, o))).toBeLessThanOrEqual(distanciaRota(o, pts));
  });

  it("lista vazia ou com um ponto", () => {
    expect(otimizarRota([])).toEqual([]);
    expect(otimizarRota([{ lat: 1, lng: 2 }])).toEqual([{ lat: 1, lng: 2 }]);
  });
});

describe("links de navegação", () => {
  it("Google Maps com paradas intermediárias e destino", () => {
    const url = new URL(
      linkGoogleMaps([
        { lat: -17.1, lng: -50.1 },
        { lat: -17.2, lng: -50.2 },
      ])!,
    );
    expect(url.searchParams.get("destination")).toBe("-17.200000,-50.200000");
    expect(url.searchParams.get("waypoints")).toBe("-17.100000,-50.100000");
    expect(url.searchParams.get("origin")).toBeNull();
  });
  it("Waze navega até o ponto", () => {
    expect(linkWaze({ lat: -17.5, lng: -50.25 })).toBe("https://waze.com/ul?ll=-17.500000,-50.250000&navigate=yes");
  });
  it("sem paradas não tem link", () => {
    expect(linkGoogleMaps([])).toBeNull();
  });
});

describe("semana e resumo", () => {
  it("segunda a domingo", () => {
    const d = diasDaSemana("2026-12-03"); // quinta
    expect(d[0]).toBe("2026-11-30");
    expect(d[6]).toBe("2026-12-06");
    expect(diasDaSemana("2026-12-03", -1)[0]).toBe("2026-11-23");
    expect(diasDaSemana("2026-11-30")[0]).toBe("2026-11-30");
    expect(diasDaSemana("2026-12-06")[0]).toBe("2026-11-30");
  });
  it("planejado × feito", () => {
    const r = resumoVisitas(
      [
        { status: "realizada", planejada_para: "2026-12-01" },
        { status: "planejada", planejada_para: "2026-12-01" },
        { status: "planejada", planejada_para: "2026-12-05" },
        { status: "cancelada", planejada_para: "2026-12-02" },
      ],
      "2026-12-03",
    );
    expect(r).toEqual({ planejadas: 3, feitas: 1, atrasadas: 1, pct: 33 });
  });
  it("duração", () => {
    expect(duracao("2026-12-01T10:00:00Z", "2026-12-01T10:45:00Z")).toBe("45 min");
    expect(duracao("2026-12-01T10:00:00Z", "2026-12-01T11:05:00Z")).toBe("1h05");
    expect(duracao(null, null)).toBeNull();
  });
});
