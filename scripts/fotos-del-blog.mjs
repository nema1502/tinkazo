#!/usr/bin/env node
/**
 * Las fotos de cada guía del blog, en `public/blog/`: la que se ve al compartirla, con las letras de cada idioma, y la de su tarjeta en la
 * lista, sin letras, también en WebP y en chico. Son la primera pantalla de la guía, así llevan siempre la misma gente y la misma llama. Se corre con el sitio armado:
 *
 *   VITE_SITIO_NUEVO=1 pnpm build && node scripts/fotos-del-blog.mjs [luma] [--out carpeta]
 *
 * Sin nombre van todas las guías. Con `index` hace las de la lista: `blog.jpg`, `blog-en.jpg` y `blog-portada.jpg`. No hace falta placa de video.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enLaPagina, launch } from "./lib/browser.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), ".."), args = process.argv.slice(2), i = args.indexOf("--out");
const salida = resolve(raiz, i < 0 ? "public/blog" : (args[i + 1] ?? "public/blog")), pedidas = args.filter((_, j) => i < 0 || (j !== i && j !== i + 1));
const todas = readdirSync(join(raiz, "blog")).map((f) => basename(f, ".html")), van = pedidas.length ? pedidas : todas.filter((r) => r !== "index");
for (const r of van) if (!todas.includes(r)) throw new Error(`No hay una guía ${r}. Hay: ${todas.join(", ")}`);
/** Cómo se llama una guía en inglés: con el nombre de su archivo, o con el que dice en `en.ruta`. */
const enIngles = (ruta) => {
  const guia = readFileSync(join(raiz, "blog", `${ruta}.html`), "utf8"), datos = guia.slice(guia.indexOf(">") + 1, guia.indexOf("</script>"));
  return JSON.parse(datos).en.ruta ?? ruta;
};
const direccion = (ruta, idioma) => `${idioma}/blog${ruta === "index" ? "" : `/${idioma ? enIngles(ruta) : ruta}`}`;

/**
 * Una guía con mucha gente achica la suya con `--en-la-foto` y `--en-la-portada` en su `bl-gente`, y saca a alguien de la foto sin letras con la
 * clase `sin-foto`.
 */
/** La primera pantalla sola, a 1200 por 630: el título, la gente y la dirección en la tecla. Sin letras, la gente sola. */
const HOJA = `
  body > :not(main), .blog > :not(.bl-mundo), .bl-mundo ~ *, .bl-mundo > :is(p, .bl-boton) { display: none !important; }
  .blog { max-width: none !important; padding: 0 !important; }
  .blog > .bl-mundo:not(.bajo) { position: fixed; inset: 0; margin: 0; min-height: 0; padding: 48px 0 34px; border-radius: 0; }
  .bl-mundo h1 { max-width: 18ch; font-size: 84px; }
  body:not(.s-blog) .bl-mundo::after { content: "" !important; right: 72px; top: 68px; width: 84px; }
  .bl-gente { --ancho: var(--en-la-foto, 136px) !important; }
  .s-blog .bl-mundo > .s-fondo::after { background: linear-gradient(rgba(23, 17, 38, .5), transparent 45%); }
  .s-blog .bl-mundo > .s-fondo::before { background: none; }
  .bl-gente > * { display: block !important; }
  .bl-mundo .bl-tecla { width: 860px !important; max-width: none !important; min-height: 72px !important; padding: 0 !important; font-size: 36px !important; }
  .sin-letras h1, .sin-letras .bl-tecla { display: none !important; }
  .blog > .bl-mundo.sin-letras { padding-bottom: 0; }
  .sin-letras .bl-gente { --ancho: var(--en-la-portada, 178px) !important; }
  .sin-letras .sin-foto { display: none !important; }`;

mkdirSync(salida, { recursive: true });
const servidor = await servirComoVercel({ dist: join(raiz, "dist"), vercel: JSON.parse(readFileSync(join(raiz, "vercel.json"), "utf8")) });
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9358), width: 1200, height: 630, exige3D: false });
try {
  for (const ruta of van) for (const [idioma, fin, letras] of [["", "", true], ["/en", "-en", true], ["", "-portada", false]]) {
    const p = await chrome.open("about:blank");
    await p.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }, { name: "prefers-reduced-motion", value: "reduce" }] });
    const donde = direccion(ruta, idioma), nombre = ruta === "index" ? "blog" : ruta;
    await p.send("Page.navigate", { url: servidor.base + donde });
    if (!(await p.waitFor("document.readyState === 'complete' && document.querySelector('.bl-mundo')", 60_000)).ok) throw new Error(`${donde} no cargó`);
    // La lista no lleva tecla en su primera pantalla: para la foto se le pone una.
    if (ruta === "index") await enLaPagina(p, () => {
      const mundo = document.querySelector(".bl-mundo");
      mundo.classList.remove("bajo");
      mundo.append(Object.assign(document.createElement("a"), { className: "bl-tecla s-tecla" }));
    });
    const falta = await enLaPagina(p, () => ["h1", ".bl-gente", ".bl-tecla"].filter((que) => !document.querySelector(".bl-mundo")?.querySelector(que)));
    if (falta.length) throw new Error(`a la primera pantalla de blog/${ruta}.html le falta ${falta.join(" y ")}: con eso se arman las fotos (docs/blog.md)`);
    await enLaPagina(p, async (hoja, direccion, conLetras) => {
      document.head.append(Object.assign(document.createElement("style"), { textContent: hoja }));
      const mundo = document.querySelector(".bl-mundo");
      mundo.classList.toggle("sin-letras", !conLetras);
      mundo.querySelector(".bl-tecla").textContent = direccion;
      // Cada imagen adentro de un dibujo, ya bajada y lista para pintar.
      await Promise.all([...mundo.querySelectorAll("image")].map((x) => { const foto = new Image(); foto.src = x.href.baseVal; return foto.decode(); }));
      await Promise.all([...mundo.querySelectorAll("img")].map((x) => { x.loading = "eager"; return x.decode(); }));
      await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo)));
    }, HOJA, `tinkazo.app${donde}`, letras);
    const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 88 }), foto = Buffer.from(data, "base64");
    writeFileSync(join(salida, `${nombre}${fin}.jpg`), foto);
    console.log(`  ${nombre}${fin}.jpg: ${(foto.length / 1024).toFixed(0)} KB`);
    // Las de la tarjeta: a su tamaño y en chico, para un celular o una fila de tres.
    if (!letras && ruta !== "index") for (const [cual, escala, quality] of [["portada", 1, 80], ["chica", 640 / 1200, 78]]) {
      // La chica pesa menos de 25 KB: si un dibujo tiene mucho detalle, baja un poco la calidad.
      let webp, calidad = quality;
      do webp = Buffer.from((await p.send("Page.captureScreenshot", { format: "webp", quality: calidad, clip: { x: 0, y: 0, width: 1200, height: 630, scale: escala } })).data, "base64");
      while (cual === "chica" && webp.length >= 25 * 1024 && (calidad -= 4) > 40);
      writeFileSync(join(salida, `${ruta}-${cual}.webp`), webp);
      console.log(`  ${ruta}-${cual}.webp: ${(webp.length / 1024).toFixed(0)} KB`);
    }
  }
} finally {
  await chrome.close();
  await servidor.cerrar();
}
process.exit(0);
