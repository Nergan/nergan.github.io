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

function canonical(url) {
  return url.pathname + url.search;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;
  event.respondWith(proxy(event.request, url));
});

function outgoingHeaders(request) {
  const headers = new Headers();
  for (const name of ["accept", "accept-language", "content-type"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

async function upstreamFetch(request, target) {
  const headers = outgoingHeaders(request);
  const body = request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer();
  const attempts = [
    { headers: headers, credentials: "include" },
    { headers: headers, credentials: "omit" },
  ];
  let lastError = null;
  for (const attempt of attempts) {
    try {
      const init = {
        method: request.method,
        redirect: "follow",
        credentials: attempt.credentials,
        headers: attempt.headers,
      };
      if (body) init.body = body;
      return await fetch(target, init);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function proxy(request, url) {
  const target = UPSTREAM + url.pathname + url.search;
  let upstream;
  try {
    upstream = await upstreamFetch(request, target);
  } catch (error) {
    const last = url.pathname.split("/").pop() || "";
    if ((request.mode === "navigate" || request.destination === "document") && !url.pathname.endsWith("/") && !last.includes(".")) {
      return Response.redirect(self.location.origin + url.pathname + "/" + url.search, 307);
    }
    return new Response(`<!doctype html><meta charset="utf-8"><title>nargan</title><p>Открываю зеркало…</p><script>if(!sessionStorage.getItem("nargan-net")){sessionStorage.setItem("nargan-net","1");location.reload()}else{sessionStorage.removeItem("nargan-net");document.body.textContent="Зеркало не смогло связаться с сайтом."}</script>`, {
      status: 502,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  }
  let finalUrl = null;
  try {
    finalUrl = new URL(upstream.url);
  } catch (error) {
    finalUrl = null;
  }
  const navigation = request.mode === "navigate" || request.destination === "document";
  if (navigation && finalUrl && finalUrl.origin === new URL(UPSTREAM).origin && canonical(finalUrl) !== canonical(url)) {
    if (upstream.body) await upstream.body.cancel().catch(() => {});
    return Response.redirect(self.location.origin + canonical(finalUrl), 307);
  }
  const out = new Headers(upstream.headers);
  ["content-security-policy", "x-frame-options", "content-length", "content-encoding", "transfer-encoding", "connection", "keep-alive"].forEach((name) => {
    out.delete(name);
  });
  out.set("x-nargan-mirror", "static");
  const type = out.get("content-type") || "";
  if (type.includes("text/html") || type.includes("javascript") || type.includes("application/json") || type.includes("text/css")) {
    const text = rewrite(await upstream.text());
    return new Response(text, { status: upstream.status, statusText: upstream.statusText, headers: out });
  }
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
}
