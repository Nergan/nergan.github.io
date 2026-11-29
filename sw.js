const UPSTREAM = "https://nargan-projects.hf.space";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function rewrite(text) {
  const escaped = UPSTREAM.replaceAll("/", "\\/");
  return text.replaceAll(UPSTREAM, self.location.origin).replaceAll(escaped, self.location.origin.replaceAll("/", "\\/"));
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;
  const target = UPSTREAM + url.pathname + url.search;
  event.respondWith((async () => {
    const headers = new Headers(event.request.headers);
    headers.delete("host");
    const init = {
      method: event.request.method,
      headers,
      redirect: "manual",
      credentials: "omit",
    };
    if (event.request.method !== "GET" && event.request.method !== "HEAD") {
      init.body = await event.request.arrayBuffer();
    }
    const upstream = await fetch(target, init);
    const out = new Headers(upstream.headers);
    const location = out.get("location");
    if (location) out.set("location", location.replaceAll(UPSTREAM, self.location.origin));
    out.delete("content-security-policy");
    out.delete("x-frame-options");
    out.set("x-nargan-mirror", "static");
    const type = out.get("content-type") || "";
    if (type.includes("text/html") || type.includes("javascript") || type.includes("application/json") || type.includes("text/css")) {
      const text = rewrite(await upstream.text());
      out.delete("content-length");
      out.delete("content-encoding");
      return new Response(text, { status: upstream.status, statusText: upstream.statusText, headers: out });
    }
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
  })());
});
