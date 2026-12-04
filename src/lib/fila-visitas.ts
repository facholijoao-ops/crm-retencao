"use client";

/**
 * Fila de visitas no próprio celular (IndexedDB). Tudo o que o vendedor registra no campo vai primeiro
 * para cá e sobe para o banco quando há sinal. O id da visita e das fotos nasce aqui, então reenviar
 * não duplica nada (upsert pelo id).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, TipoVisita } from "@/lib/database.types";

export type FotoLocal = { id: string; imagem: string };
export type VisitaLocal = {
  id: string;
  cliente_id: string;
  cliente_nome: string;
  usuario_id: string;
  planejada_para?: string;
  tipo: TipoVisita;
  checkin_em: string | null;
  checkin_lat: number | null;
  checkin_lng: number | null;
  checkin_precisao_m: number | null;
  checkout_em: string | null;
  checkout_lat: number | null;
  checkout_lng: number | null;
  anotacao: string | null;
  praga: string | null;
  recomendacao: string | null;
  produto_texto: string | null;
  fotos: FotoLocal[];
  /** fotos que já subiram */
  fotos_enviadas: string[];
  atualizada_local: string;
  erro?: string | null;
};

const BANCO = "crm-campo";
const LOJA = "visitas";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(LOJA)) r.result.createObjectStore(LOJA, { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
}

async function loja<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const t = db.transaction(LOJA, modo);
    const req = fn(t.objectStore(LOJA));
    t.oncomplete = () => {
      db.close();
      ok(req.result);
    };
    t.onerror = () => {
      db.close();
      falha(t.error);
    };
  });
}

export function listarFila(): Promise<VisitaLocal[]> {
  return loja("readonly", (s) => s.getAll() as IDBRequest<VisitaLocal[]>);
}

export async function guardarNaFila(v: VisitaLocal): Promise<void> {
  await loja("readwrite", (s) => s.put({ ...v, atualizada_local: new Date().toISOString() }));
}

export async function tirarDaFila(id: string): Promise<void> {
  await loja("readwrite", (s) => s.delete(id));
}

function mensagem(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? "erro desconhecido";
  if (/row-level security|42501/i.test(m)) return "Sem permissão para este cliente.";
  if (/fetch|network|Failed to fetch|Load failed/i.test(m)) return "Sem conexão.";
  return m;
}

/**
 * Sobe a fila para o banco. A visita fica no celular até subir inteira (visita e fotos);
 * visita ainda em andamento sobe também, para o chefe ver, mas continua na fila até o check-out.
 */
export async function sincronizar(
  supabase: SupabaseClient<Database>,
): Promise<{ enviadas: number; pendentes: number; erro: string | null }> {
  const fila = await listarFila();
  let enviadas = 0;
  let erro: string | null = null;
  for (const v of fila) {
    const linha = {
      id: v.id,
      cliente_id: v.cliente_id,
      usuario_id: v.usuario_id,
      planejada_para: v.planejada_para,
      tipo: v.tipo,
      checkin_em: v.checkin_em,
      checkin_lat: v.checkin_lat,
      checkin_lng: v.checkin_lng,
      checkin_precisao_m: v.checkin_precisao_m,
      checkout_em: v.checkout_em,
      checkout_lat: v.checkout_lat,
      checkout_lng: v.checkout_lng,
      anotacao: v.anotacao,
      praga: v.tipo === "tecnica" ? v.praga : null,
      recomendacao: v.tipo === "tecnica" ? v.recomendacao : null,
      produto_texto: v.tipo === "tecnica" ? v.produto_texto : null,
    };
    const { error } = await supabase.from("visitas").upsert(linha, { onConflict: "id" });
    if (error) {
      erro = mensagem(error);
      await guardarNaFila({ ...v, erro });
      if (erro === "Sem conexão.") break;
      continue;
    }
    const novas = v.fotos.filter((f) => !v.fotos_enviadas.includes(f.id));
    let fotosOk = true;
    for (const f of novas) {
      const r = await supabase
        .from("visita_fotos")
        .upsert({ id: f.id, visita_id: v.id, imagem: f.imagem }, { onConflict: "id", ignoreDuplicates: true });
      if (r.error) {
        fotosOk = false;
        erro = mensagem(r.error);
        break;
      }
      v.fotos_enviadas.push(f.id);
    }
    if (fotosOk && v.checkout_em) {
      await tirarDaFila(v.id);
      enviadas++;
    } else {
      await guardarNaFila({ ...v, erro: fotosOk ? null : erro });
      if (fotosOk) enviadas++;
    }
  }
  const pendentes = (await listarFila()).filter((v) => v.checkout_em || v.erro).length;
  return { enviadas, pendentes, erro };
}

/** Reduz a foto no próprio celular (lado maior ~1024 px, JPEG) para caber no banco e subir com sinal fraco. */
export async function reduzirFoto(arquivo: File, lado = 1024, qualidade = 0.72): Promise<string> {
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let q = qualidade;
  let url = canvas.toDataURL("image/jpeg", q);
  while (url.length > 650_000 && q > 0.3) {
    q -= 0.1;
    url = canvas.toDataURL("image/jpeg", q);
  }
  return url;
}

/** Posição atual do celular (alta precisão, até 15 s). */
export function pegarPosicao(): Promise<{ lat: number; lng: number; precisao: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((ok) =>
    navigator.geolocation.getCurrentPosition(
      (p) =>
        ok({
          lat: Number(p.coords.latitude.toFixed(6)),
          lng: Number(p.coords.longitude.toFixed(6)),
          precisao: Math.round(p.coords.accuracy),
        }),
      () => ok(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    ),
  );
}
