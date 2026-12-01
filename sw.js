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

function samePath(left, right) {
  return left.pathname.replace(/\/+$/, "") === right.pathname.replace(/\/+$/, "") && left.search === right.search;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;
  event.respondWith(proxy(event.request, url));
});

async function proxy(request, url) {
  const headers = new Headers(request.headers);
  headers.delete("host");
  const init = {
    method: request.method,
    headers,
    redirect: "follow",
    credentials: "omit",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }
  const target = UPSTREAM + url.pathname + url.search;
  let upstream;
  try {
    upstream = await fetch(target, init);
  } catch (error) {
    const last = url.pathname.split("/").pop() || "";
    if ((request.mode === "navigate" || request.destination === "document") && !url.pathname.endsWith("/") && !last.includes(".")) {
      return Response.redirect(self.location.origin + url.pathname + "/" + url.search, 307);
    }
    return new Response("The mirror could not reach the site.", { status: 502 });
  }
  let finalUrl = null;
  try {
    finalUrl = new URL(upstream.url);
  } catch (error) {
    finalUrl = null;
  }
  const navigation = request.mode === "navigate" || request.destination === "document";
  if (navigation && finalUrl && finalUrl.origin === new URL(UPSTREAM).origin && !samePath(finalUrl, url)) {
    return Response.redirect(self.location.origin + finalUrl.pathname + finalUrl.search, 307);
  }
  const out = new Headers(upstream.headers);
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
}
