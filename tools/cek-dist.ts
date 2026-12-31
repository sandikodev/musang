/**
 * Gate statis situs: memeriksa hasil build di dist/ tanpa dependensi baru.
 * Dijalankan `bun run verify` sesudah build. Gagal (exit 1) bila ada
 * temuan; ukuran HTML/CSS/JS/gambar per halaman selalu dilaporkan.
 * Logika parsing/resolusi murni ada di tools/gate.ts (+ gate.test.ts):
 * href/src/srcset kuotasi ganda/tunggal/tanpa kuotasi, anchor same-page
 * dan href relatif di-resolve terhadap halaman asal, dimensi ikon PNG
 * dibaca dari header IHDR berkas aktual.
 */
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  getAttr,
  idsInHtml,
  parseRefs,
  parseSizes,
  parseSrcsetGroups,
  pngSize,
  resolveRef,
  stripNonMarkup,
} from "./gate";

const dist = new URL("../dist/", import.meta.url).pathname;
const failures: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) failures.push(message);
};

async function read(rel: string): Promise<string> {
  const file = Bun.file(join(dist, rel));
  if (!(await file.exists())) {
    failures.push(`dist/${rel} tidak ada`);
    return "";
  }
  return file.text();
}

async function sizeOf(rel: string): Promise<number> {
  try {
    return (await stat(join(dist, rel))).size;
  } catch {
    return 0;
  }
}

async function distFileExists(rel: string): Promise<boolean> {
  try {
    return (await stat(join(dist, rel))).isFile();
  } catch {
    return false;
  }
}

/** Dimensi PNG aktual dist/<rel> dari header IHDR; null bila bukan PNG. */
async function pngSizeOf(rel: string): Promise<{ width: number; height: number } | null> {
  try {
    const head = await Bun.file(join(dist, rel)).slice(0, 24).arrayBuffer();
    return pngSize(new Uint8Array(head));
  } catch {
    return null;
  }
}

/**
 * Ikon yang mengklaim sizes WxH wajib berdimensi aktual persis itu.
 * sizes="any" hanya sah untuk SVG; PNG tanpa sizes eksplisit ditolak
 * agar klaim dimensi tidak bisa lolos tanpa diperiksa.
 */
async function checkIconDims(
  label: string,
  rel: string,
  sizes: string | null,
  type: string | null,
): Promise<void> {
  const isPng = rel.toLowerCase().endsWith(".png") || type === "image/png";
  if (!isPng) return;
  const actual = await pngSizeOf(rel);
  check(actual !== null, `${label}: ${rel} diklaim PNG tetapi header IHDR tidak valid`);
  if (!actual) return;
  const parsed = parseSizes(sizes ?? "");
  check(
    !parsed.any && parsed.dims.length > 0,
    `${label}: ikon PNG ${rel} wajib sizes eksplisit WxH (bukan "any"/kosong)`,
  );
  for (const dim of parsed.dims) {
    check(
      dim.width === actual.width && dim.height === actual.height,
      `${label}: sizes ${dim.width}x${dim.height} != dimensi PNG aktual ${actual.width}x${actual.height} (${rel})`,
    );
  }
}

const pages = [
  {
    rel: "index.html",
    name: "beranda",
    canonical: "https://sandikodev.github.io/musang/",
    anchors: ["fitur", "unduh", "komunitas", "dokumentasi", "faq", "persona"],
  },
  {
    rel: "docs/index.html",
    name: "docs",
    canonical: "https://sandikodev.github.io/musang/docs/",
    anchors: ["quickstart", "native-builds", "arsitektur", "keamanan"],
  },
  {
    rel: "komunitas/index.html",
    name: "komunitas",
    canonical: "https://sandikodev.github.io/musang/komunitas/",
    anchors: ["kreator", "karier", "keamanan", "crypto", "jualan-riset", "musang-app"],
  },
  // 404 sengaja tanpa canonical/og:url: bukan halaman yang diindeks.
  { rel: "404.html", name: "404", canonical: null, anchors: [] },
];

const htmlByPage = new Map<string, string>();
const titles = new Set<string>();

for (const page of pages) {
  const html = await read(page.rel);
  htmlByPage.set(page.rel, html);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
  check(title.length > 0, `${page.name}: title kosong`);
  check(!titles.has(title), `${page.name}: title tidak unik (${title})`);
  titles.add(title);
  check(/<html lang="id">/.test(html), `${page.name}: lang=id hilang`);
  check((html.match(/<h1[\s>]/g) ?? []).length === 1, `${page.name}: harus tepat satu h1`);
  if (page.canonical === null) {
    check(!html.includes('rel="canonical"'), `${page.name}: canonical harus absen di 404`);
    check(!html.includes('property="og:url"'), `${page.name}: og:url harus absen di 404`);
  } else {
    check(
      html.includes(`<link rel="canonical" href="${page.canonical}">`),
      `${page.name}: canonical harus persis ${page.canonical}`,
    );
    check(
      html.includes(`<meta property="og:url" content="${page.canonical}">`),
      `${page.name}: og:url harus persis ${page.canonical}`,
    );
  }
  check(
    html.includes('<link rel="sitemap" type="application/xml" href="/musang/sitemap-index.xml">'),
    `${page.name}: <link rel="sitemap"> hilang (pengumuman sitemap yang efektif di subpath)`,
  );
  check(html.includes('rel="manifest"'), `${page.name}: manifest tidak tertaut`);
  check(html.includes('property="og:image"'), `${page.name}: og:image hilang`);
  check(html.includes('name="twitter:card"'), `${page.name}: twitter:card hilang`);
  const ids = idsInHtml(html);
  check(
    new Set(ids).size === ids.length,
    `${page.name}: id duplikat (${ids.filter((id, i) => ids.indexOf(id) !== i).join(", ")})`,
  );
  for (const anchor of page.anchors) {
    check(ids.includes(anchor), `${page.name}: anchor lama #${anchor} hilang`);
  }
  for (const img of stripNonMarkup(html).match(/<img[^>]*>/g) ?? []) {
    check(getAttr(img, "alt") !== null, `${page.name}: img tanpa alt: ${img.slice(0, 80)}`);
    check(
      /^\d+$/.test(getAttr(img, "width") ?? "") && /^\d+$/.test(getAttr(img, "height") ?? ""),
      `${page.name}: img tanpa width/height numerik: ${img.slice(0, 80)}`,
    );
  }
  // Ikon <link> (apple-touch-icon dll.): sizes wajib cocok dimensi PNG aktual.
  for (const link of stripNonMarkup(html).match(/<link[^>]*>/g) ?? []) {
    const relAttr = (getAttr(link, "rel") ?? "").toLowerCase();
    if (!relAttr.split(/\s+/).some((token) => token === "icon" || token === "apple-touch-icon")) {
      continue;
    }
    const href = getAttr(link, "href") ?? "";
    const resolved = resolveRef(page.rel, href);
    if (resolved.kind !== "internal") continue;
    const target = resolved.candidates[0] ?? "";
    await checkIconDims(
      `${page.name} <link rel="${relAttr}">`,
      target,
      getAttr(link, "sizes"),
      getAttr(link, "type"),
    );
  }
  // JSON-LD harus parse.
  for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(block[1]);
    } catch {
      failures.push(`${page.name}: JSON-LD tidak valid`);
    }
  }
}

const home = htmlByPage.get("index.html") ?? "";
check(
  /<title>[^<]*pantau kuota Muse/.test(home),
  "beranda: title harus memuat 'pantau kuota Muse'",
);
for (const type of ["WebSite", "Person", "SoftwareApplication", "FAQPage"]) {
  check(home.includes(`"@type":"${type}"`), `beranda: JSON-LD ${type} hilang`);
}
for (const rel of ["docs/index.html", "komunitas/index.html"]) {
  check(
    (htmlByPage.get(rel) ?? "").includes('"@type":"BreadcrumbList"'),
    `${rel}: BreadcrumbList hilang`,
  );
}
check(home.includes("data contoh"), "beranda: label data contoh ilustrasi hilang");
check(!home.includes("demo.gif"), "beranda: hero tidak boleh merujuk demo.gif berat");
check(
  !home.includes("screenshot-dashboard.png"),
  "beranda: hero tidak boleh merujuk screenshot-dashboard.png",
);
check(home.includes("tidak berafiliasi dengan Meta"), "beranda: disclaimer unofficial hilang");
check(home.includes("Self-host"), "beranda: CTA self-host hilang");

// Berkas publik SEO/AIO.
const robots = await read("robots.txt");
for (const bot of [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-User",
  "PerplexityBot",
  "Google-Extended",
  "CCBot",
]) {
  check(robots.includes(`User-agent: ${bot}`), `robots.txt: ${bot} tidak eksplisit`);
}
check(
  robots.includes("Sitemap: https://sandikodev.github.io/musang/sitemap-index.xml"),
  "robots.txt (dokumentasi niat): Sitemap hilang",
);
// robots.txt di subpath /musang tidak dibaca crawler (RFC 9309: root
// origin saja). Gate hanya memastikan niat + peringatannya terdokumentasi,
// BUKAN mengklaim robots ini efektif mengendalikan crawler.
check(
  robots.includes("RFC 9309") && robots.includes("repo root sandikodev.github.io"),
  "robots.txt: catatan ketidak-efektifan subpath + kebutuhan repo root hilang",
);

const llms = await read("llms.txt");
const llmsFull = await read("llms-full.txt");
for (const [name, text] of [
  ["llms.txt", llms],
  ["llms-full.txt", llmsFull],
] as const) {
  check(text.includes("Musang Online") && text.includes("sandikodev"), `${name}: entitas hilang`);
  check(text.includes("https://sandikodev.github.io/musang/"), `${name}: tautan kanonik hilang`);
  check(text.includes("31 Desember 2026"), `${name}: tanggal update hilang`);
  check(text.includes("tidak berafiliasi dengan Meta"), `${name}: disclaimer hilang`);
}

try {
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  check(manifest.name?.includes("Musang Online"), "manifest: name salah");
  check(
    manifest.start_url === "/musang/" && manifest.scope === "/musang/",
    "manifest: start_url/scope harus /musang/",
  );
  check(Array.isArray(manifest.icons) && manifest.icons.length > 0, "manifest: icons kosong");
  check(manifest.lang === "id", "manifest: lang harus id");
  const icons: { src?: string; sizes?: string; type?: string; purpose?: string }[] =
    manifest.icons ?? [];
  const iconSrcs = icons.map((icon) => icon.src);
  check(iconSrcs.includes("/musang/icon-512.png"), "manifest: ikon PNG 512 hilang");
  check(iconSrcs.includes("/musang/icon-maskable-512.png"), "manifest: ikon maskable 512 hilang");
  for (const icon of icons) {
    const src = icon.src ?? "";
    const resolved = resolveRef("index.html", src);
    check(
      resolved.kind === "internal",
      `manifest: src ikon harus internal di bawah /musang/: ${src}`,
    );
    if (resolved.kind !== "internal") continue;
    const rel = resolved.candidates[0] ?? "";
    check(await distFileExists(rel), `manifest: berkas ikon tidak ada di dist: ${src}`);
    // Dimensi aktual (IHDR) wajib persis sizes yang diklaim manifest.
    await checkIconDims("manifest", rel, icon.sizes ?? null, icon.type ?? null);
  }
} catch {
  failures.push("manifest.webmanifest: JSON tidak valid");
}

const sitemapIndex = await read("sitemap-index.xml");
check(sitemapIndex.includes("sitemap-0.xml"), "sitemap-index.xml: tidak menunjuk sitemap-0.xml");
const sitemap = await read("sitemap-0.xml");
for (const url of [
  "https://sandikodev.github.io/musang/",
  "https://sandikodev.github.io/musang/docs/",
  "https://sandikodev.github.io/musang/komunitas/",
]) {
  check(sitemap.includes(`<loc>${url}</loc>`), `sitemap: ${url} hilang`);
}

// Tautan/aset internal: tiap href/src/kandidat srcset (kuotasi ganda,
// tunggal, atau tanpa kuotasi) di-resolve terhadap halaman asalnya —
// termasuk anchor same-page (#hilang) dan href relatif (docs/, ../).
// Internal wajib menunjuk berkas dist yang ada dan fragment-nya wajib
// ada sebagai id halaman tujuan. Path yang resolve keluar base
// /musang adalah kebocoran base; URL penuh ke host/path lain eksternal.
const targetHtmlCache = new Map<string, string>(htmlByPage);
async function targetIds(rel: string): Promise<Set<string> | null> {
  let html = targetHtmlCache.get(rel);
  if (html === undefined) {
    if (!(await distFileExists(rel))) return null;
    html = await Bun.file(join(dist, rel)).text();
    targetHtmlCache.set(rel, html);
  }
  return new Set(idsInHtml(html));
}

for (const page of pages) {
  const html = htmlByPage.get(page.rel) ?? "";
  for (const { attr, value } of parseRefs(html)) {
    const resolved = resolveRef(page.rel, value);
    if (resolved.kind === "external") continue;
    if (resolved.kind === "invalid") {
      failures.push(`${page.name}: ${attr} ${resolved.reason}`);
      continue;
    }
    if (resolved.kind === "leak") {
      failures.push(
        `${page.name}: ${attr} resolve keluar base /musang: ${value} -> ${resolved.pathname}`,
      );
      continue;
    }
    let found: string | null = null;
    for (const candidate of resolved.candidates) {
      if (await distFileExists(candidate)) {
        found = candidate;
        break;
      }
    }
    check(
      found !== null,
      `${page.name}: ${attr} internal rusak ${value} (tidak ada di dist: ${resolved.candidates.join(" | ")})`,
    );
    if (found && resolved.fragment) {
      // Fragment hanya bermakna di dokumen HTML; aset lain (svg#id dsb.)
      // tidak diperiksa id-nya di sini.
      if (found.endsWith(".html")) {
        const ids = await targetIds(found);
        check(
          ids?.has(resolved.fragment) ?? false,
          `${page.name}: anchor tujuan hilang ${value} (id="${resolved.fragment}" tidak ada di dist/${found})`,
        );
      }
    }
  }
}

// Kata terlarang di seluruh dist teks.
async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else out.push(path);
  }
  return out;
}
const forbidden = ["akses", "sekolah"].join("");
for (const path of await walk(dist)) {
  if (/\.(html|txt|xml|json|webmanifest|css|js|svg)$/.test(path)) {
    const text = await Bun.file(path).text();
    check(!text.toLowerCase().includes(forbidden), `${path}: mengandung kata terlarang`);
  }
}

// Laporan ukuran per halaman (HTML + aset yang dirujuk halaman itu).
// <picture> dihitung SATU pilihan (img fallback-nya), bukan source+img
// sekaligus; srcset dihitung satu kandidat pertamanya.
function referencedAssets(pageRel: string, html: string): Set<string> {
  const refs = new Set<string>();
  const pictureValues = new Set<string>();
  const toRel = (value: string): string | null => {
    const resolved = resolveRef(pageRel, value);
    return resolved.kind === "internal" ? (resolved.candidates[0] ?? null) : null;
  };
  for (const picture of stripNonMarkup(html).matchAll(/<picture[\s\S]*?<\/picture>/g)) {
    const block = picture[0];
    const values = parseRefs(block).map(({ value }) => value);
    for (const value of values) pictureValues.add(value);
    const imgTag = block.match(/<img[^>]*>/)?.[0] ?? "";
    const chosen = getAttr(imgTag, "src") ?? values[0];
    const rel = chosen ? toRel(chosen) : null;
    if (rel) refs.add(rel);
  }
  // srcset di luar <picture>: satu kandidat (pertama) per atribut.
  for (const group of parseSrcsetGroups(html)) {
    const first = group.find((value) => !pictureValues.has(value));
    const rel = first ? toRel(first) : null;
    if (rel) refs.add(rel);
  }
  const imgSrcWithSrcset = new Set<string>();
  for (const img of stripNonMarkup(html).matchAll(/<img[^>]*>/g)) {
    if (getAttr(img[0], "srcset") !== null) {
      const src = getAttr(img[0], "src");
      if (src) imgSrcWithSrcset.add(src);
    }
  }
  for (const { attr, value } of parseRefs(html)) {
    if (attr === "srcset") continue; // sudah dihitung satu per atribut di atas
    if (pictureValues.has(value)) continue;
    if (attr === "src" && imgSrcWithSrcset.has(value)) {
      // img dengan srcset: browser memilih satu kandidat, src fallback
      // tidak ikut terunduh bersama pilihan srcset itu.
      continue;
    }
    const rel = toRel(value);
    if (rel) refs.add(rel);
  }
  return refs;
}

console.log("Ukuran output per halaman (byte):");
for (const page of pages) {
  const html = htmlByPage.get(page.rel) ?? "";
  let css = 0;
  let js = 0;
  let img = 0;
  for (const ref of referencedAssets(page.rel, html)) {
    const size = await sizeOf(ref);
    if (ref.endsWith(".css")) css += size;
    else if (ref.endsWith(".js")) js += size;
    else if (/\.(png|gif|svg|jpg|jpeg|webp|avif)$/.test(ref)) img += size;
  }
  for (const inline of html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)) {
    js += new TextEncoder().encode(inline[1]).length;
  }
  const htmlSize = await sizeOf(page.rel);
  console.log(
    `  ${page.name.padEnd(10)} HTML ${String(htmlSize).padStart(7)}  CSS ${String(css).padStart(7)}  JS ${String(js).padStart(7)}  gambar dirujuk ${String(img).padStart(7)}`,
  );
  check(htmlSize < 150_000, `${page.name}: HTML melebihi budget 150 KB`);
  check(css < 60_000, `${page.name}: CSS melebihi budget 60 KB (${css})`);
  check(js < 40_000, `${page.name}: JS melebihi budget 40 KB`);
  if (page.name === "beranda") {
    check(img < 200_000, `beranda: total gambar dirujuk melebihi budget 200 KB (${img})`);
  }
}

if (failures.length > 0) {
  console.error(`\nGate dist GAGAL (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(
  "\nGate dist lolos: llms, manifest+dimensi ikon PNG aktual, robots (dokumentasi niat subpath), sitemap, JSON-LD, canonical persis, anchor same-page/relatif, href/src/srcset internal (semua kuotasi), budget CSS/gambar.",
);
