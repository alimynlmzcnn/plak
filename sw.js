/* Plak: internetsiz çalışma (service worker)
   İlk açılışta uygulamayı, şarkıları, kapakları, sözleri ve 3D kütüphanesini telefona/bilgisayara kaydeder.
   Sonra internet olmadan açılır. Şarkı dosyasını AYNI ADLA değiştirirsen aşağıdaki sürümü artır (plak-v2 ...). */
const VER = "plak-v1";
const CORE = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
const J = "https://cdn.jsdelivr.net/npm/three@0.160.0/";
const CDN = [J + "build/three.module.js",
  ...["EffectComposer", "RenderPass", "UnrealBloomPass", "OutputPass", "ShaderPass", "MaskPass", "Pass"].map(n => J + "examples/jsm/postprocessing/" + n + ".js"),
  ...["CopyShader", "LuminosityHighPassShader", "OutputShader"].map(n => J + "examples/jsm/shaders/" + n + ".js")];
const S = p => new URL(p, self.registration.scope).href;
let stat = { ok: 0, total: 0 };

self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(precache()); });

async function precache() {
  const c = await caches.open(VER);
  const add = async url => {
    stat.total++;
    try { const r = await fetch(url, { cache: "reload" }); if (r.ok) { await c.put(url, r); stat.ok++; } } catch {}
  };
  for (const f of CORE) await add(S(f));
  try {
    const r = await fetch(S("songs/manifest.json"), { cache: "reload" });
    if (r.ok) {
      await c.put(S("songs/manifest.json"), r.clone());
      for (const it of await r.json()) for (const k of ["file", "lrc", "cover"]) if (it && it[k]) await add(S("songs/" + encodeURIComponent(it[k])));
    }
  } catch {}
  await Promise.allSettled(CDN.map(u => fetch(u).then(r => r.ok && c.put(u, r))));   // 3D kütüphane: elinden geleni
}

self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VER) await caches.delete(k);
  await self.clients.claim();
  for (const cl of await self.clients.matchAll({ includeUncontrolled: true })) cl.postMessage({ type: "offline-ready", ok: stat.ok, total: stat.total });
})()));

const cacheFirst = async req => {
  const c = await caches.open(VER), hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) c.put(req, res.clone());
  return res;
};
const networkFirst = async req => {
  const c = await caches.open(VER);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error("zaman aşımı")), 3500))]);
    if (res && res.ok) c.put(req, res.clone());
    return res;
  } catch {
    return (await c.match(req, { ignoreSearch: true }))
      || (req.mode === "navigate" ? (await c.match(S("index.html"))) || (await c.match(S("./"))) : null)
      || Response.error();
  }
};

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const u = new URL(req.url), same = u.origin === location.origin;
  const cdn = u.hostname === "cdn.jsdelivr.net", wiki = /(^|\.)wikimedia\.org$/.test(u.hostname);
  if (!(same || cdn || wiki)) return;
  const audio = same && /\.(m4a|mp3|aac|wav|ogg|flac)$/i.test(u.pathname);
  const img = wiki && /\.(jpe?g|png|webp)$/i.test(u.pathname);
  e.respondWith(audio || cdn || img ? cacheFirst(req) : networkFirst(req));
});
