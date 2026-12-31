/**
 * Pencarian ringan dokumentasi: logika murni tanpa dependensi.
 * Indeks di-render server (frontmatter + cuplikan) ke halaman docs,
 * lalu difilter di klien oleh skrip kecil progresif. Tanpa JavaScript,
 * seluruh dokumentasi tetap tampil utuh.
 */
export interface SearchEntry {
  id: string;
  title: string;
  keywords: string;
  excerpt: string;
  body?: string;
}

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function filterDocs(entries: SearchEntry[], query: string): SearchEntry[] {
  const words = normalizeText(query).split(" ").filter(Boolean);
  if (words.length === 0) return entries;
  return entries.filter((entry) => {
    const haystack = normalizeText(
      `${entry.title} ${entry.keywords} ${entry.excerpt} ${entry.body ?? ""}`,
    );
    return words.every((word) => haystack.includes(word));
  });
}
