/**
 * Gate statis situs: memeriksa hasil build di dist/ tanpa dependensi baru.
 * Dijalankan `bun run verify` sesudah build. Gagal (exit 1) bila ada
 * temuan; ukuran HTML/CSS/JS/gambar per halaman selalu dilaporkan.
 */
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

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
  for (const anchor of page.anchors) {
    check(html.includes(`id="${anchor}"`), `${page.name}: anchor lama #${anchor} hilang`);
  }
  for (const img of html.match(/<img[^>]*>/g) ?? []) {
    check(/\balt="/.test(img), `${page.name}: img tanpa alt: ${img.slice(0, 80)}`);
    check(
      /\bwidth="\d+"/.test(img) && /\bheight="\d+"/.test(img),
      `${page.name}: img tanpa width/height: ${img.slice(0, 80)}`,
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
  const iconSrcs = (manifest.icons ?? []).map((icon: { src?: string }) => icon.src);
  check(iconSrcs.includes("/musang/icon-512.png"), "manifest: ikon PNG 512 hilang");
  check(iconSrcs.includes("/musang/icon-maskable-512.png"), "manifest: ikon maskable 512 hilang");
  for (const src of iconSrcs) {
    if (typeof src === "string" && src.startsWith("/musang/")) {
      check(
        await distFileExists(src.replace("/musang/", "")),
        `manifest: berkas ikon tidak ada di dist: ${src}`,
      );
    }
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

// Tautan/aset internal: href, src, dan tiap kandidat srcset di bawah
// /musang/ harus menunjuk berkas yang ada di dist; anchor tujuan harus
// ada. Tautan absolut di luar /musang/ adalah kebocoran base.
const fileForPath = (path: string) =>
  path === "" || path === "/"
    ? "index.html"
    : path.endsWith("/")
      ? `${path.slice(1)}index.html`
      : path.slice(1);

async function distFileExists(rel: string): Promise<boolean> {
  try {
    return (await stat(join(dist, rel))).isFile();
  } catch {
    return false;
  }
}

function internalRefs(html: string): { attr: string; value: string }[] {
  const refs: { attr: string; value: string }[] = [];
  for (const match of html.matchAll(/\b(href|src)="([^"]*)"/g)) {
    refs.push({ attr: match[1], value: match[2] });
  }
  for (const match of html.matchAll(/\bsrcset="([^"]*)"/g)) {
    for (const candidate of match[1].split(",")) {
      const value = candidate.trim().split(/\s+/)[0];
      if (value) refs.push({ attr: "srcset", value });
    }
  }
  return refs;
}

for (const page of pages) {
  const html = htmlByPage.get(page.rel) ?? "";
  for (const { attr, value } of internalRefs(html)) {
    if (!value.startsWith("/")) continue; // eksternal, #anchor, mailto:, data:
    check(
      value === "/musang" || value.startsWith("/musang/"),
      `${page.name}: ${attr} absolut di luar base /musang/: ${value}`,
    );
    if (!value.startsWith("/musang/") && value !== "/musang") continue;
    const [pathPart, anchor] = value.split("#", 2);
    const cleanPath = (pathPart ?? "").split("?")[0] ?? "";
    let decoded = cleanPath;
    try {
      decoded = decodeURIComponent(cleanPath);
    } catch {
      failures.push(`${page.name}: ${attr} tidak dapat di-decode: ${value}`);
      continue;
    }
    const rel = fileForPath(decoded.replace("/musang", ""));
    check(
      await distFileExists(rel),
      `${page.name}: ${attr} internal rusak ${value} (dist/${rel} tidak ada)`,
    );
    if (anchor) {
      const target = htmlByPage.get(rel) ?? "";
      if (target) {
        check(target.includes(`id="${anchor}"`), `${page.name}: anchor tujuan hilang ${value}`);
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
function referencedAssets(html: string): Set<string> {
  const refs = new Set<string>();
  const pictureRefs = new Set<string>();
  for (const picture of html.matchAll(/<picture[\s\S]*?<\/picture>/g)) {
    const block = picture[0];
    const candidates = internalRefs(block)
      .map(({ value }) => value)
      .filter((value) => value.startsWith("/musang/"));
    for (const candidate of candidates) pictureRefs.add(candidate);
    const imgSrc = block.match(/<img[^>]*\bsrc="([^"]*)"/)?.[1];
    const chosen = imgSrc?.startsWith("/musang/") ? imgSrc : candidates[0];
    if (chosen) refs.add(chosen.replace("/musang/", "").split(/[?#]/)[0] ?? "");
  }
  // srcset di luar <picture>: satu kandidat (pertama) per atribut.
  for (const match of html.matchAll(/\bsrcset="([^"]*)"/g)) {
    const candidates = match[1]
      .split(",")
      .map((candidate) => candidate.trim().split(/\s+/)[0] ?? "")
      .filter((value) => value.startsWith("/musang/") && !pictureRefs.has(value));
    const first = candidates[0];
    if (first) refs.add(first.replace("/musang/", "").split(/[?#]/)[0] ?? "");
  }
  const imgSrcWithSrcset = new Set<string>();
  for (const img of html.matchAll(/<img[^>]*>/g)) {
    if (/\bsrcset="/.test(img[0])) {
      const src = img[0].match(/\bsrc="([^"]*)"/)?.[1];
      if (src) imgSrcWithSrcset.add(src);
    }
  }
  for (const { attr, value } of internalRefs(html)) {
    if (attr === "srcset") continue; // sudah dihitung satu per atribut di atas
    if (!value.startsWith("/musang/") || pictureRefs.has(value)) continue;
    if (attr === "src" && imgSrcWithSrcset.has(value)) {
      // img dengan srcset: browser memilih satu kandidat, src fallback
      // tidak ikut terunduh bersama pilihan srcset itu.
      continue;
    }
    refs.add(value.replace("/musang/", "").split(/[?#]/)[0] ?? "");
  }
  return refs;
}

console.log("Ukuran output per halaman (byte):");
for (const page of pages) {
  const html = htmlByPage.get(page.rel) ?? "";
  let css = 0;
  let js = 0;
  let img = 0;
  for (const ref of referencedAssets(html)) {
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
  "\nGate dist lolos: llms, manifest, robots (dokumentasi niat subpath), sitemap, JSON-LD, canonical persis, anchor, href/src/srcset internal, budget CSS/gambar.",
);
