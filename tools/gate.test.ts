import { describe, expect, test } from "bun:test";
import { getAttr, idsInHtml, parseRefs, parseSizes, pngSize, resolveRef, srcsetUrls } from "./gate";

describe("parseRefs", () => {
  test("kuotasi ganda, tunggal, dan tanpa kuotasi", () => {
    const html = `<a href="/musang/docs/">a</a><a href='#hilang'>b</a><img src=/musang/brand/logo.svg>`;
    expect(parseRefs(html)).toEqual([
      { attr: "href", value: "/musang/docs/" },
      { attr: "href", value: "#hilang" },
      { attr: "src", value: "/musang/brand/logo.svg" },
    ]);
  });

  test("srcset kuotasi tunggal + kandidat data: berkomma utuh", () => {
    const html = `<img srcset='/musang/a.png 1x, data:image/png;base64,iVBORw0KGgo= 2x, /musang/b.png 640w'>`;
    expect(parseRefs(html).map((ref) => ref.value)).toEqual([
      "/musang/a.png",
      "data:image/png;base64,iVBORw0KGgo=",
      "/musang/b.png",
    ]);
    expect(srcsetUrls("/musang/a.png, /musang/b.png")).toEqual(["/musang/a.png", "/musang/b.png"]);
  });

  test("data-href dan isi script/style/komentar bukan tautan", () => {
    const html = [
      `<div data-href="#bukan"></div>`,
      `<script>const x = '<a href="#di-script">';</script>`,
      `<!-- <a href="#di-komentar"> -->`,
      `<a href="#nyata">x</a>`,
    ].join("");
    expect(parseRefs(html)).toEqual([{ attr: "href", value: "#nyata" }]);
  });

  test("entitas &amp; di-decode", () => {
    expect(parseRefs(`<a href="/musang/docs/?a=1&amp;b=2">x</a>`)[0]?.value).toBe(
      "/musang/docs/?a=1&b=2",
    );
  });
});

describe("idsInHtml + getAttr", () => {
  test("id kuotasi tunggal/ganda dan <a name>", () => {
    expect(
      idsInHtml(`<section id='fitur'></section><h2 id="faq"></h2><a name="lama"></a>`),
    ).toEqual(["fitur", "faq", "lama"]);
  });

  test("getAttr kuotasi tunggal", () => {
    expect(
      getAttr(`<link rel='apple-touch-icon' sizes='192x192' href='/musang/i.png'>`, "sizes"),
    ).toBe("192x192");
    expect(getAttr(`<img src="/musang/a.png">`, "alt")).toBeNull();
  });
});

describe("resolveRef", () => {
  test("same-page #anchor resolve ke halaman itu sendiri", () => {
    expect(resolveRef("index.html", "#hilang")).toEqual({
      kind: "internal",
      pathname: "/musang/",
      candidates: ["index.html"],
      fragment: "hilang",
    });
    expect(resolveRef("docs/index.html", "#quickstart")).toMatchObject({
      kind: "internal",
      candidates: ["docs/index.html"],
      fragment: "quickstart",
    });
  });

  test("href relatif terhadap direktori halaman", () => {
    expect(resolveRef("index.html", "docs/#quickstart")).toMatchObject({
      kind: "internal",
      candidates: ["docs/index.html"],
      fragment: "quickstart",
    });
    expect(resolveRef("docs/index.html", "../komunitas/#crypto")).toMatchObject({
      kind: "internal",
      candidates: ["komunitas/index.html"],
      fragment: "crypto",
    });
    expect(resolveRef("docs/index.html", "hilang.png")).toMatchObject({
      kind: "internal",
      candidates: ["docs/hilang.png", "docs/hilang.png/index.html"],
    });
  });

  test("relatif/absolut keluar base = leak; URL penuh keluar base = external", () => {
    expect(resolveRef("docs/index.html", "../../etc/passwd").kind).toBe("leak");
    expect(resolveRef("index.html", "/lain/").kind).toBe("leak");
    expect(resolveRef("index.html", "https://sandikodev.github.io/").kind).toBe("external");
    expect(resolveRef("index.html", "https://github.com/sandikodev/musang").kind).toBe("external");
    expect(resolveRef("index.html", "mailto:halo@example.com").kind).toBe("external");
    expect(resolveRef("index.html", "data:image/png;base64,AAAA").kind).toBe("external");
  });

  test("URL kanonik same-origin di bawah base dicek internal", () => {
    expect(
      resolveRef("docs/index.html", "https://sandikodev.github.io/musang/docs/"),
    ).toMatchObject({
      kind: "internal",
      candidates: ["docs/index.html"],
      fragment: "",
    });
  });

  test("query saja tetap halaman sendiri; persen ter-decode", () => {
    expect(resolveRef("docs/index.html", "?q=docker")).toMatchObject({
      kind: "internal",
      candidates: ["docs/index.html"],
    });
    expect(resolveRef("index.html", "/musang/brand/logo%2Esvg")).toMatchObject({
      kind: "internal",
      candidates: ["brand/logo.svg", "brand/logo.svg/index.html"],
    });
  });
});

function fakePng(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

describe("pngSize + parseSizes", () => {
  test("baca width/height IHDR", () => {
    expect(pngSize(fakePng(512, 512))).toEqual({ width: 512, height: 512 });
    expect(pngSize(fakePng(192, 128))).toEqual({ width: 192, height: 128 });
  });

  test("bukan PNG / terpotong = null", () => {
    expect(pngSize(new TextEncoder().encode("<svg xmlns='x'></svg>"))).toBeNull();
    expect(pngSize(fakePng(512, 512).slice(0, 10))).toBeNull();
    expect(pngSize(fakePng(0, 512))).toBeNull();
  });

  test("parseSizes", () => {
    expect(parseSizes("512x512")).toEqual({ any: false, dims: [{ width: 512, height: 512 }] });
    expect(parseSizes("any")).toEqual({ any: true, dims: [] });
    expect(parseSizes("192x192 512x512").dims).toHaveLength(2);
  });
});
