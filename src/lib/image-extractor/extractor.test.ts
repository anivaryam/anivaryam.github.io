import { describe, it, expect, vi } from "vitest";
import { formatImageName, extractImages } from "./extractor";

describe("formatImageName", () => {
  it("uses alt text when available with extension appended", () => {
    expect(formatImageName("data:image/png;base64,AAA", "my-photo", 0)).toBe(
      "my-photo.png",
    );
  });

  it("sanitizes alt text to be filename-safe with extension appended", () => {
    expect(formatImageName("x", "my photo /test 1", 5)).toBe("my photo test 1.png");
  });

  it("preserves spaces in the alt text when forming the filename", () => {
    expect(formatImageName("x", "A red circle", 0)).toBe("A red circle.png");
    expect(formatImageName("x", "Hero banner footer", 0)).toBe("Hero banner footer.png");
  });

  it.each([
    ["curly punctuation", "plant’ product somthing — delicious"],
    ["accented letters", "crème délicieux"],
    ["non-Latin text", "植物 продукты مرحبا"],
    ["emoji joiners and variation selectors", "👩‍🌾 plants ☀️"],
    ["script non-joiners", "می\u200cخواهم"],
    ["intentional underscores", "_plant__product_"],
    ["ordinary punctuation", "plants (fresh), 100% + delicious!"],
    ["non-reserved CON prefix", "CON photo"],
    ["non-reserved COM number", "COM10"],
    ["non-reserved LPT number", "LPT0"],
    ["non-reserved AUX prefix", "AUXiliary"],
  ])("preserves %s", (_label, alt) => {
    expect(formatImageName("x", alt, 0)).toBe(`${alt}.png`);
  });

  it("normalizes decomposed accents without replacing letters", () => {
    expect(formatImageName("x", "cre\u0300me de\u0301licieux", 0)).toBe("crème délicieux.png");
  });

  it.each(["\u00ad", "\u200b", "\u2060", "\ufeff"])(
    "removes copied invisible formatting %j without adding underscores",
    (formatting) => {
      expect(formatImageName("x", `plant${formatting} product somthing ${formatting} delicious`, 0)).toBe(
        "plant product somthing delicious.png",
      );
    },
  );

  it("removes invisible bidirectional formatting without changing the text", () => {
    const alt = "\u200e\u202aplant\u202c \u2066product\u2069\u200f";
    expect(formatImageName("x", alt, 0)).toBe("plant product.png");
  });

  it.each(Array.from('<>:"/\\|?*'))("replaces forbidden filename character %j with a space", (character) => {
    expect(formatImageName("x", `plant${character}product`, 0)).toBe("plant product.png");
  });

  it("replaces every C0 and C1 control character without adding underscores", () => {
    for (let code = 0; code <= 0x9f; code++) {
      if (code > 0x1f && code < 0x7f) continue;
      expect(formatImageName("x", `plant${String.fromCharCode(code)}product`, 0)).toBe("plant product.png");
    }
  });

  it.each([
    ["  plant \t product\n delicious  ", "plant product delicious.png"],
    ["plant\u00a0\u202fproduct\u2028delicious", "plant product delicious.png"],
    [" plant product . .  ", "plant product.png"],
    [".plant product", ".plant product.png"],
    ["plant.v2", "plant.v2.png"],
  ])("normalizes whitespace and unsafe endings in %j", (alt, expected) => {
    expect(formatImageName("x", alt, 0)).toBe(expected);
  });

  it.each([" ", "\u200b\u2060\ufeff", '<>:"/\\|?*', ".", "..", " . . "])(
    "uses the fallback when %j has no usable filename",
    (alt) => {
      expect(formatImageName("x", alt, 3)).toBe("image-4.png");
    },
  );

  it.each([
    "CON", "con.photo", "CON .photo", "CON.._", "C\u200bON .photo",
    "PRN", "AUX", "NUL", "COM1", "LPT9", "COM¹", "LPT²", "CONIN$", "CONOUT$",
  ])(
    "uses the fallback for Windows-reserved filename %j",
    (alt) => {
      expect(formatImageName("x", alt, 3)).toBe("image-4.png");
    },
  );

  it("falls back to image-N with extension when alt is empty", () => {
    expect(formatImageName("x", "", 3)).toBe("image-4.png");
  });

  it("returns extension inferred from src mime", () => {
    const name = formatImageName("data:image/jpeg;base64,X", "", 0);
    expect(name).toMatch(/\.jpg$/);
  });

  it("returns .png for URLs ending in .png", () => {
    const name = formatImageName("https://example.com/x.png", "", 0);
    expect(name).toMatch(/\.png$/);
  });

  it.each([
    ["data:image/jpeg;base64,X", "jpg"],
    ["https://example.com/photo.webp?download=1", "webp"],
    ["https://example.com/photo.jpeg", "jpg"],
    ["blob:https://example.com/photo", "png"],
  ])("preserves extension inference while cleaning names for %s", (src, extension) => {
    expect(formatImageName(src, "crème\u200b / photo", 0)).toBe(`crème photo.${extension}`);
  });
});

describe("extractImages", () => {
  it("returns empty array for HTML with no images", async () => {
    const result = await extractImages("<p>hello world</p>");
    expect(result).toEqual([]);
  });

  it("extracts a single img tag with src attribute", async () => {
    const html =
      '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAGUlEQVR4nGNkYGD4z8DAwMDw//9JD4MAAAAASUVORK5CYII=" alt="red-dot" />';
    const result = await extractImages(html);
    expect(result.length).toBe(1);
    expect(result[0]!.alt).toBe("red-dot");
    expect(result[0]!.blob).toBeInstanceOf(Blob);
    expect(result[0]!.blob!.size).toBeGreaterThan(0);
  });

  it.each([
    '<img src="data:image/png;base64,AA==" alt="plant&#8203; product &mdash; délicieux">',
    '<p>Alt text: plant&shy; product &mdash; délicieux<img src="data:image/png;base64,AA=="></p>',
  ])("cleans filenames from HTML attributes and surrounding alt text: %s", async (html) => {
    const result = await extractImages(html);
    expect(result).toHaveLength(1);
    expect(result[0]!.alt).toContain("product — délicieux");
    expect(result[0]!.filename).toBe("plant product — délicieux.png");
    expect(result[0]!.blob).toBeInstanceOf(Blob);
  });

  it("sets fetchError for malformed src", async () => {
    const result = await extractImages('<img src="not-a-valid-url-or-data-uri" />');
    expect(result.length).toBe(1);
    expect(result[0]!.blob).toBeNull();
    expect(result[0]!.fetchError).toBeDefined();
  });

  it("extracts a blob: URL by fetching it (used by the zip loader rewrite)", async () => {
    // Node's Response cannot read jsdom's Blob (no stream()), so use a buffer body.
    const fakeFetch = vi.fn(async () => new Response(new ArrayBuffer(0)));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fakeFetch as typeof fetch;
    try {
      const result = await extractImages(
        '<img src="blob:https://example.com/abc-12345" alt="blob-img" />',
      );
      expect(result.length).toBe(1);
      expect(result[0]!.alt).toBe("blob-img");
      expect(result[0]!.fetchError).toBeUndefined();
      expect(fakeFetch).toHaveBeenCalledTimes(1);
      expect(fakeFetch).toHaveBeenCalledWith(
        "blob:https://example.com/abc-12345",
        expect.objectContaining({ mode: "cors" }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("uses 'alt text:' prefix in the surrounding paragraph as the alt", async () => {
    const html = `<p>alt text: A red circle
      <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" alt="" />
    </p>`;
    const result = await extractImages(html);
    expect(result.length).toBe(1);
    expect(result[0]!.alt).toBe("A red circle");
    expect(result[0]!.filename).toBe("A red circle.png");
  });

  it("uses 'alt image text:' prefix in the surrounding paragraph as the alt", async () => {
    const html = `<p>alt image text: Hero banner footer
      <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" alt="" />
    </p>`;
    const result = await extractImages(html);
    expect(result.length).toBe(1);
    expect(result[0]!.alt).toBe("Hero banner footer");
  });

  it("uses 'link:' prefix from inside an anchor as the alt", async () => {
    const html = `<p><a href="https://example.com/x.png">link: Important logo</a>
      <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" alt="" />
    </p>`;
    const result = await extractImages(html);
    expect(result.length).toBe(1);
    expect(result[0]!.alt).toBe("Important logo");
  });

  it("stops the alt text at the next prefix in the same paragraph", async () => {
    const html = `<p>alt text: First image link: backup.png
      <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" alt="" />
    </p>`;
    const result = await extractImages(html);
    expect(result.length).toBe(1);
    expect(result[0]!.alt).toBe("First image");
  });

  it("prefers an existing alt attribute over the surrounding context", async () => {
    const html = `<p>alt text: From context
      <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" alt="From attribute" />
    </p>`;
    const result = await extractImages(html);
    expect(result.length).toBe(1);
    expect(result[0]!.alt).toBe("From attribute");
  });

  it("uses 'alt text:' from the previous sibling paragraph when image is alone", async () => {
    const html = `<p>alt text: First image</p>
      <p><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" alt="" /></p>
      <p>alt text: Second image</p>
      <p><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" alt="" /></p>`;
    const result = await extractImages(html);
    expect(result.length).toBe(2);
    expect(result[0]!.alt).toBe("First image");
    expect(result[1]!.alt).toBe("Second image");
  });
});
