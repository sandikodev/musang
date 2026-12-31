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
    anchors: ["fitur", "unduh", "komunitas", "dokumentasi", "faq", "persona"],
  },
  {
    rel: "docs/index.html",
    name: "docs",
    anchors: ["quickstart", "native-builds", "arsitektur", "keamanan"],
  },
  {
    rel: "komunitas/index.html",
    name: "komunitas",
    anchors: ["kreator", "karier", "keamanan", "crypto", "jualan-riset", "musang-app"],
  },
  { rel: "404.html", name: "404", anchors: [] },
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
  check(html.includes('rel="canonical"'), `${page.name}: canonical hilang`);
  check(
    html.includes("https://sandikodev.github.io/musang/"),
    `${page.name}: canonical/base /musang salah`,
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
  "robots.txt: Sitemap hilang",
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

// Tautan internal: berkas tujuan dan anchor harus ada. Nol broken link.
const fileForPath = (path: string) =>
  path === "" || path === "/"
    ? "index.html"
    : path.endsWith("/")
      ? `${path.slice(1)}index.html`
      : path.slice(1);
for (const page of pages) {
  const html = htmlByPage.get(page.rel) ?? "";
  for (const match of html.matchAll(/href="(\/musang\/[^"#]*)(?:#([^"]*))?"/g)) {
    const [, fullPath, anchor] = match;
    const rel = fileForPath(fullPath.replace("/musang", ""));
    const target = htmlByPage.get(rel) ?? (await read(rel).catch(() => ""));
    check(target.length > 0, `${page.name}: tautan internal rusak ${fullPath}`);
    if (anchor && target) {
      check(
        target.includes(`id="${anchor}"`),
        `${page.name}: anchor tujuan hilang ${fullPath}#${anchor}`,
      );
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
console.log("Ukuran output per halaman (byte):");
for (const page of pages) {
  const html = htmlByPage.get(page.rel) ?? "";
  const refs = new Set<string>();
  for (const match of html.matchAll(/(?:href|src|srcset)="(\/musang\/[^"]+?)"/g)) {
    refs.add(match[1].replace("/musang/", ""));
  }
  let css = 0;
  let js = 0;
  let img = 0;
  for (const ref of refs) {
    const size = await sizeOf(ref);
    if (ref.endsWith(".css")) css += size;
    else if (ref.endsWith(".js")) js += size;
    else if (/\.(png|gif|svg|jpg|webp)$/.test(ref)) img += size;
  }
  for (const inline of html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)) {
    js += new TextEncoder().encode(inline[1]).length;
  }
  const htmlSize = await sizeOf(page.rel);
  console.log(
    `  ${page.name.padEnd(10)} HTML ${String(htmlSize).padStart(7)}  CSS ${String(css).padStart(7)}  JS ${String(js).padStart(7)}  gambar dirujuk ${String(img).padStart(7)}`,
  );
  check(htmlSize < 150_000, `${page.name}: HTML melebihi budget 150 KB`);
  check(js < 40_000, `${page.name}: JS melebihi budget 40 KB`);
}

if (failures.length > 0) {
  console.error(`\nGate dist GAGAL (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(
  "\nGate dist lolos: llms, manifest, robots, sitemap, JSON-LD, title, anchor, tautan internal.",
);
