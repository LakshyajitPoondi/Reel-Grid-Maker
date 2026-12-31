// Self-hosted title faces, shared by the preview and the export worker so both
// draw the same glyphs. Each file loads the first time a project uses it.
const files: Record<string, URL> = {
  Geist: new URL("../fonts/geist-latin-wght-normal.woff2", import.meta.url),
  Inter: new URL("../fonts/inter-latin-wght-normal.woff2", import.meta.url),
  Montserrat: new URL(
    "../fonts/montserrat-latin-wght-normal.woff2",
    import.meta.url,
  ),
  Outfit: new URL("../fonts/outfit-latin-wght-normal.woff2", import.meta.url),
  "Space Grotesk": new URL(
    "../fonts/space-grotesk-latin-wght-normal.woff2",
    import.meta.url,
  ),
  Syne: new URL("../fonts/syne-latin-wght-normal.woff2", import.meta.url),
  Unbounded: new URL(
    "../fonts/unbounded-latin-wght-normal.woff2",
    import.meta.url,
  ),
  "Archivo Black": new URL(
    "../fonts/archivo-black-latin-400-normal.woff2",
    import.meta.url,
  ),
  Anton: new URL("../fonts/anton-latin-400-normal.woff2", import.meta.url),
  "Bebas Neue": new URL(
    "../fonts/bebas-neue-latin-400-normal.woff2",
    import.meta.url,
  ),
  Oswald: new URL("../fonts/oswald-latin-wght-normal.woff2", import.meta.url),
  "Playfair Display": new URL(
    "../fonts/playfair-display-latin-wght-normal.woff2",
    import.meta.url,
  ),
  "DM Serif Display": new URL(
    "../fonts/dm-serif-display-latin-400-normal.woff2",
    import.meta.url,
  ),
  "Instrument Serif": new URL(
    "../fonts/instrument-serif-latin-400-normal.woff2",
    import.meta.url,
  ),
  "Cormorant Garamond": new URL(
    "../fonts/cormorant-garamond-latin-wght-normal.woff2",
    import.meta.url,
  ),
  "Bodoni Moda": new URL(
    "../fonts/bodoni-moda-latin-wght-normal.woff2",
    import.meta.url,
  ),
  Caveat: new URL("../fonts/caveat-latin-wght-normal.woff2", import.meta.url),
  Pacifico: new URL(
    "../fonts/pacifico-latin-400-normal.woff2",
    import.meta.url,
  ),
  "Space Mono": new URL(
    "../fonts/space-mono-latin-700-normal.woff2",
    import.meta.url,
  ),
};
export const fonts = [...Object.keys(files), "Georgia", "monospace"];
const loaded = new Map<string, Promise<void>>();
export function loadFont(name: string) {
  const url = files[name];
  if (!url) return Promise.resolve();
  let job = loaded.get(name);
  if (!job) {
    // One range for every face keeps the browser from smearing a fake bold
    // over the single-weight display cuts.
    const face = new FontFace(name, "url(" + url.href + ")", {
      weight: "100 900",
    });
    const set =
      typeof document === "undefined"
        ? (self as unknown as { fonts: FontFaceSet }).fonts
        : document.fonts;
    job = face.load().then((f) => void set.add(f));
    job.catch(() => loaded.delete(name));
    loaded.set(name, job);
  }
  return job;
}
