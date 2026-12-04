// Service worker do CRM.
// - Tela amigável quando não há internet (offline.html).
// - "Registrar visita" (/visitas/campo) funciona sem sinal: a página e os arquivos do app ficam guardados
//   no celular; o que o vendedor registra vai para uma fila local (IndexedDB) e sobe quando a internet volta.
// - Ao sair do sistema, a página guardada é apagada (ela tem a lista de clientes do vendedor).
const CACHE = "crm-offline-v2";
const ESTATICOS = "crm-estaticos-v1";
const CAMPO = "crm-campo-v1";
const OFFLINE = "/offline.html";
const PAGINA_CAMPO = "/visitas/campo";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const manter = [CACHE, ESTATICOS, CAMPO];
  event.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((k) => !manter.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function comTempo(promessa, ms) {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error("tempo")), ms);
    promessa.then(
      (r) => {
        clearTimeout(t);
        ok(r);
      },
      (e) => {
        clearTimeout(t);
        falha(e);
      },
    );
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // sair: apaga a página de campo guardada
  if (req.method === "POST" && url.pathname === "/sair") {
    event.respondWith(caches.delete(CAMPO).then(() => fetch(req)));
    return;
  }
  if (req.method !== "GET") return;

  // arquivos do app (nome muda a cada versão): guardados na primeira vez, servidos do celular depois
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(ESTATICOS).then((c) =>
        c.match(req).then(
          (salvo) =>
            salvo ||
            fetch(req).then((r) => {
              if (r.ok) c.put(req, r.clone());
              return r;
            }),
        ),
      ),
    );
    return;
  }

  if (req.mode !== "navigate") return;

  // página de campo: tenta a rede (até 6 s), guarda a versão nova; sem sinal, usa a guardada
  if (url.pathname === PAGINA_CAMPO) {
    event.respondWith(
      comTempo(fetch(req), 6000)
        .then((r) => {
          if (r.ok && !r.redirected && new URL(r.url).pathname === PAGINA_CAMPO) {
            const copia = r.clone();
            caches.open(CAMPO).then((c) => c.put(PAGINA_CAMPO, copia));
          }
          return r;
        })
        .catch(() =>
          caches
            .open(CAMPO)
            .then((c) => c.match(PAGINA_CAMPO))
            .then((salvo) => salvo || caches.match(OFFLINE)),
        ),
    );
    return;
  }

  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
});
