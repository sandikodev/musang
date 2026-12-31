export const base = import.meta.env.BASE_URL.replace(/\/$/, "");
export const site = "https://sandikodev.github.io";
export const siteUrl = `${site}${base}/`;
export const updatedAt = "31 Desember 2026";
export const updatedAtIso = "2026-12-31";

export const links = {
  repo: "https://github.com/sandikodev/musang",
  wiki: "https://github.com/sandikodev/musang/wiki",
  discussions: "https://github.com/sandikodev/musang/discussions",
  trialBuild: "https://github.com/sandikodev/musang/actions/workflows/trial-build.yml",
  codeOfConduct: "https://github.com/sandikodev/musang/blob/main/CODE_OF_CONDUCT.md",
  contributing: "https://github.com/sandikodev/musang/blob/main/CONTRIBUTING.md",
  license: "https://github.com/sandikodev/musang/blob/main/LICENSE",
  sandikodev: "https://sandikodev.github.io/",
  muse: "https://muse.ai",
} as const;

/**
 * Tautan Discussions per topik. Kategori Discussions repo tidak diasumsikan
 * ada; pencarian Discussions GitHub (`discussions_q`) adalah jalur jujur
 * yang selalu valid dan menyaring diskusi bertopik terkait.
 */
export function discussionsFor(topic: string): string {
  return `${links.discussions}?discussions_q=${encodeURIComponent(topic)}`;
}

export const faq = [
  {
    q: "Apa itu Musang Online?",
    a: "Musang Online adalah aplikasi open source oleh sandikodev untuk memantau kuota banyak akun Meta Muse (muse.ai) sekaligus dalam satu dashboard, lengkap dengan peringatan saat kuota menipis, kritis, atau datanya basi. Project ini tidak resmi dan tidak berafiliasi dengan Meta.",
  },
  {
    q: "Apakah Musang Online menyimpan password atau cookie akun Muse?",
    a: "Tidak. Musang Online tidak pernah meminta atau menyimpan password dan cookie akun Muse. Tiap profil akun melakukan check-in kuota dengan token pairing scope tunggal yang disimpan hanya sebagai hash.",
  },
  {
    q: "Bagaimana cara mulai memakai Musang Online?",
    a: "Self-host servernya sendiri: clone repo sandikodev/musang, jalankan Docker quickstart atau lokal dengan Bun, buat admin pertama dengan setup token, lalu undang pengguna dan pairing akun Muse satu per satu. Registrasi bersifat invite-only dengan passkey dan TOTP.",
  },
  {
    q: "Platform apa saja yang didukung?",
    a: "Enam platform: Windows, macOS, Linux (AppImage), Android, iOS, dan Web self-hosted. Aplikasi native memakai Tauri sebagai shell pemilih instance; trial build percobaan tersedia di GitHub Actions dengan batas signing yang dijelaskan apa adanya.",
  },
  {
    q: "Apakah switch akun dan agent bridge sudah bisa dipakai?",
    a: "Belum. Switch konteks antar-profil dan agent bridge mailbox antar-profil masih desain roadmap di dokumen arsitektur repo, bukan fitur yang bisa dipakai hari ini.",
  },
  {
    q: "Lisensinya apa dan siapa pembuatnya?",
    a: "Musang Online berlisensi MIT dan dibuat oleh sandikodev (identifier aplikasi dev.sandiko.musang). Kamu boleh memakai, mengubah, dan men-deploy sendiri, termasuk lokal dan Docker self-hosted; profil Cloudflare Workers dan Vercel masih template dokumentasi migrasi, belum diimplementasikan.",
  },
] as const;

const person = {
  "@type": "Person",
  "@id": `${links.sandikodev}#sandikodev`,
  name: "sandikodev",
  url: links.sandikodev,
};

export function homeJsonLd(description: string) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${siteUrl}#website`,
      name: "Musang Online",
      alternateName: "Muse you musti liat, Muse watcher",
      url: siteUrl,
      inLanguage: "id",
      description,
      author: person,
      publisher: person,
      dateModified: updatedAtIso,
    },
    {
      "@context": "https://schema.org",
      ...person,
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "@id": `${siteUrl}#app`,
      name: "Musang Online",
      alternateName: "Muse you musti liat, Muse watcher",
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Windows, macOS, Linux, Android, iOS, Web",
      url: siteUrl,
      image: `${siteUrl}brand/social-preview.png`,
      description,
      inLanguage: "id",
      author: person,
      codeRepository: links.repo,
      license: links.license,
      isAccessibleForFree: true,
      dateModified: updatedAtIso,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "@id": `${siteUrl}#faq`,
      inLanguage: "id",
      mainEntity: faq.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ];
}

export function breadcrumbJsonLd(name: string, path: string) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Musang Online", item: siteUrl },
        { "@type": "ListItem", position: 2, name, item: `${siteUrl}${path}` },
      ],
    },
  ];
}
