import { describe, expect, test } from "bun:test";
import { filterDocs, normalizeText, type SearchEntry } from "./search";

const entries: SearchEntry[] = [
  {
    id: "quickstart",
    title: "Quickstart self-host",
    keywords: "docker bun setup token pairing",
    excerpt: "Jalankan server sendiri.",
  },
  {
    id: "native-builds",
    title: "Native builds (Tauri)",
    keywords: "windows macos linux android ios signing",
    excerpt: "Build aplikasi native.",
  },
  {
    id: "keamanan",
    title: "Keamanan & privasi",
    keywords: "passkey totp undangan invite-only",
    excerpt: "Tanpa password atau cookie Muse.",
    body: "Jaga berkas .env dengan izin 600 dan uji restore backup.",
  },
];

describe("normalizeText", () => {
  test("lowercase, buang diakritik dan tanda baca", () => {
    expect(normalizeText("  Keamanan & Privasi! ")).toBe("keamanan privasi");
    expect(normalizeText("café")).toBe("cafe");
  });
});

describe("filterDocs", () => {
  test("query kosong mengembalikan semua entri", () => {
    expect(filterDocs(entries, "  ")).toHaveLength(3);
  });

  test("cocok di judul, kata kunci, dan cuplikan", () => {
    expect(filterDocs(entries, "docker").map((e) => e.id)).toEqual(["quickstart"]);
    expect(filterDocs(entries, "cookie").map((e) => e.id)).toEqual(["keamanan"]);
    expect(filterDocs(entries, "tauri").map((e) => e.id)).toEqual(["native-builds"]);
  });

  test("semua kata harus cocok (AND), urutan tidak penting", () => {
    expect(filterDocs(entries, "signing android").map((e) => e.id)).toEqual(["native-builds"]);
    expect(filterDocs(entries, "docker android")).toEqual([]);
  });

  test("cocok di isi body dokumentasi", () => {
    expect(filterDocs(entries, "restore backup").map((e) => e.id)).toEqual(["keamanan"]);
  });

  test("tidak peka huruf besar dan tanda baca", () => {
    expect(filterDocs(entries, "PASSKEY!").map((e) => e.id)).toEqual(["keamanan"]);
  });
});
