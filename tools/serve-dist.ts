/**
 * Server statis kecil untuk Lighthouse CI: menyajikan dist/ di bawah
 * base /musang persis seperti GitHub Pages, agar aset absolut
 * /musang/... ter-resolve. Hanya tooling CI/lokal, bukan runtime situs.
 * Terikat 127.0.0.1 saja; prefix /musang/ ketat (/musangXYZ bukan situs ini).
 */
import { join, normalize } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
const port = Number(process.env.PORT ?? 4321);

const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/musang") {
      return Response.redirect(`http://127.0.0.1:${port}/musang/`, 302);
    }
    if (!url.pathname.startsWith("/musang/")) {
      return new Response("Not found", { status: 404 });
    }
    let rel: string;
    try {
      rel = decodeURIComponent(url.pathname.slice("/musang".length)) || "/";
    } catch {
      return new Response("Bad request", { status: 400 });
    }
    if (rel.endsWith("/")) rel += "index.html";
    const path = normalize(join(dist, rel));
    if (!path.startsWith(normalize(dist))) return new Response("Forbidden", { status: 403 });
    const file = Bun.file(path);
    if (await file.exists()) return new Response(file);
    const notFound = Bun.file(join(dist, "404.html"));
    return new Response(notFound, { status: 404, headers: { "content-type": "text/html" } });
  },
});

console.log(`siap: http://127.0.0.1:${server.port}/musang/`);
