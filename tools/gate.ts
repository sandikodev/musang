/**
 * Fungsi murni gate statis dist (dipakai tools/cek-dist.ts, diuji
 * tools/gate.test.ts dengan bun test). Tanpa I/O: parsing atribut
 * href/src/srcset, resolusi tautan relatif/same-page terhadap halaman,
 * dan pembacaan dimensi PNG dari header IHDR.
 */

export const BASE = "/musang";
export const ORIGIN = "https://sandikodev.github.io";

/** Buang komentar, <script>, dan <style>: isinya teks, bukan atribut/id. */
export function stripNonMarkup(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

// Atribut: kuotasi ganda, tunggal, atau tanpa kuotasi. Lookbehind
// menolak data-href / xlink:href / :href (bukan atribut tautan polos).
const ATTR_RE = /(?<![-\w:])(href|src|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+))/gi;

/** Kandidat URL satu atribut srcset (data: URI berkomma tetap utuh). */
export function srcsetUrls(srcset: string): string[] {
  const urls: string[] = [];
  let i = 0;
  while (i < srcset.length) {
    while (i < srcset.length && /[\s,]/.test(srcset[i] ?? "")) i++;
    if (i >= srcset.length) break;
    const start = i;
    while (i < srcset.length && !/\s/.test(srcset[i] ?? "")) i++;
    // Koma di ekor URL = pemisah kandidat tanpa deskriptor.
    const token = srcset.slice(start, i) ?? "";
    const url = token.replace(/,+$/, "");
    if (url) urls.push(decodeEntities(url));
    if (token.endsWith(",")) continue;
    // Lewati deskriptor (mis. 2x, 640w) sampai koma berikutnya.
    while (i < srcset.length && srcset[i] !== ",") i++;
  }
  return urls;
}

export interface Ref {
  attr: "href" | "src" | "srcset";
  value: string;
}

/** Semua href/src + tiap kandidat srcset di markup halaman. */
export function parseRefs(html: string): Ref[] {
  const refs: Ref[] = [];
  for (const match of stripNonMarkup(html).matchAll(ATTR_RE)) {
    const attr = (match[1] ?? "").toLowerCase() as Ref["attr"];
    const raw = match[2] ?? match[3] ?? match[4] ?? "";
    if (attr === "srcset") {
      for (const value of srcsetUrls(raw)) refs.push({ attr, value });
    } else {
      refs.push({ attr, value: decodeEntities(raw.trim()) });
    }
  }
  return refs;
}

/** Kandidat per atribut srcset (pengelompokan untuk hitung ukuran). */
export function parseSrcsetGroups(html: string): string[][] {
  const groups: string[][] = [];
  for (const match of stripNonMarkup(html).matchAll(
    /(?<![-\w:])srcset\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+))/gi,
  )) {
    groups.push(srcsetUrls(match[1] ?? match[2] ?? match[3] ?? ""));
  }
  return groups;
}

/** Nilai satu atribut di dalam satu tag, kuotasi apa pun; null bila absen. */
export function getAttr(tag: string, name: string): string | null {
  const re = new RegExp(
    `(?<![-\\w:])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'\\x60=<>]+))`,
    "i",
  );
  const match = tag.match(re);
  if (!match) return null;
  return decodeEntities(match[1] ?? match[2] ?? match[3] ?? "");
}

/** Semua id (dan <a name> warisan) yang dapat dituju anchor #fragment. */
export function idsInHtml(html: string): string[] {
  const markup = stripNonMarkup(html);
  const ids: string[] = [];
  for (const match of markup.matchAll(
    /(?<![-\w:])id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+))/gi,
  )) {
    ids.push(decodeEntities(match[1] ?? match[2] ?? match[3] ?? ""));
  }
  for (const match of markup.matchAll(/<a\b[^>]*>/gi)) {
    const name = getAttr(match[0], "name");
    if (name) ids.push(name);
  }
  return ids;
}

/** URL publik halaman dist: index.html -> /musang/, docs/index.html -> /musang/docs/. */
export function pageUrlPath(pageRel: string): string {
  if (pageRel === "index.html") return `${BASE}/`;
  if (pageRel.endsWith("/index.html")) {
    return `${BASE}/${pageRel.slice(0, -"index.html".length)}`;
  }
  return `${BASE}/${pageRel}`;
}

export type ResolvedRef =
  | { kind: "external" }
  | { kind: "invalid"; reason: string }
  | { kind: "leak"; pathname: string }
  | {
      kind: "internal";
      pathname: string;
      /** Kandidat berkas dist yang memenuhi URL ini (salah satu harus ada). */
      candidates: string[];
      /** Fragment ter-decode tanpa '#', "" bila tidak ada. */
      fragment: string;
    };

/**
 * Resolusi satu href/src/srcset terhadap halaman asalnya.
 * - Skema lain (mailto:, tel:, data:, https://host-lain) = external.
 * - URL absolut same-origin di bawah /musang/ dicek sebagai internal;
 *   di luar /musang/ itu tautan keluar yang sah (mis. root sandikodev).
 * - Path absolut (/...) dan tautan relatif yang resolve keluar base
 *   /musang adalah kebocoran base = leak.
 * - Same-page (#anchor, ?q=, kosong) resolve ke halaman itu sendiri,
 *   jadi anchor-nya wajib ada di id halaman tersebut.
 */
export function resolveRef(pageRel: string, value: string): ResolvedRef {
  const trimmed = value.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return { kind: "external" };
  }
  let url: URL;
  try {
    url = new URL(trimmed, `${ORIGIN}${pageUrlPath(pageRel)}`);
  } catch {
    return { kind: "invalid", reason: `URL tidak dapat di-parse: ${value}` };
  }
  if (url.origin !== ORIGIN) return { kind: "external" };

  const isAbsoluteUrl = /^https?:/i.test(trimmed) || trimmed.startsWith("//");
  const underBase = url.pathname === BASE || url.pathname.startsWith(`${BASE}/`);
  if (!underBase) {
    // URL absolut penuh ke bagian lain origin yang sama = tautan keluar;
    // path absolut/relatif yang keluar base = kebocoran base.
    return isAbsoluteUrl ? { kind: "external" } : { kind: "leak", pathname: url.pathname };
  }

  let decoded: string;
  let fragment: string;
  try {
    decoded = decodeURIComponent(url.pathname);
    fragment = url.hash ? decodeURIComponent(url.hash.slice(1)) : "";
  } catch {
    return { kind: "invalid", reason: `URL tidak dapat di-decode: ${value}` };
  }
  const rel = decoded.slice(BASE.length).replace(/^\//, "");
  const candidates =
    rel === ""
      ? ["index.html"]
      : rel.endsWith("/")
        ? [`${rel}index.html`]
        : // Tanpa slash akhir: berkas persis, atau direktori/index.html
          // (server mengalihkan /musang/docs -> /musang/docs/).
          [rel, `${rel}/index.html`];
  return { kind: "internal", pathname: url.pathname, candidates, fragment };
}

/** Dimensi PNG aktual dari signature + chunk IHDR; null bila bukan PNG valid. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24) return null;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[i] !== signature[i]) return null;
  }
  // Chunk pertama wajib IHDR: panjang(4) + "IHDR"(4) + width(4) + height(4).
  const ihdr = String.fromCharCode(bytes[12] ?? 0, bytes[13] ?? 0, bytes[14] ?? 0, bytes[15] ?? 0);
  if (ihdr !== "IHDR") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (width === 0 || height === 0) return null;
  return { width, height };
}

/** Parse atribut sizes manifest/link: "512x512", "192x192 512x512", "any". */
export function parseSizes(sizes: string): {
  any: boolean;
  dims: { width: number; height: number }[];
} {
  const dims: { width: number; height: number }[] = [];
  let any = false;
  for (const token of sizes.trim().split(/\s+/).filter(Boolean)) {
    if (token.toLowerCase() === "any") {
      any = true;
      continue;
    }
    const match = token.match(/^(\d+)x(\d+)$/i);
    if (match) dims.push({ width: Number(match[1]), height: Number(match[2]) });
  }
  return { any, dims };
}
