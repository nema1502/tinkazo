#!/usr/bin/env node
/**
 * Una foto de cada pantalla, en celular de 320 y de 390 y en compu, en los dos temas y las dos lenguas, y otra vuelta en 320 con la letra al doble.
 *
 * Mientras tanto mide lo que una foto no dice: que nada se salga de costado, que la tecla se vea sin bajar en un celular común y en la compu, que
 * todo lo que se toca tenga lugar para el dedo y que cada texto se distinga de su fondo.
 *
 *   node workers/salida/prueba-local/muestrario.mjs [--salida carpeta] [--solo hay,confirmar-casa]
 *
 * Sale con 1 si algo no da. No sale a la red.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enLaPagina, launch, sleep } from "../../../scripts/lib/browser.mjs";
import { armar } from "../armar.mjs";
import { servir } from "../servir.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const args = process.argv.slice(2), opcion = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const donde = opcion("--salida") ?? join(RAIZ, ".evidence", "salida-muestrario"), solo = opcion("--solo")?.split(",") ?? null;
/** `aLaVista`: la tecla se tiene que ver sin bajar. En el celular más chico, donde hay una dirección para comparar, primero se lee. */
const TAMANOS = [
  { nombre: "320", ancho: 320, alto: 640, aLaVista: false },
  { nombre: "390", ancho: 390, alto: 844, aLaVista: true },
  { nombre: "compu", ancho: 1366, alto: 768, aLaVista: true },
  { nombre: "320-letra-doble", ancho: 320, alto: 640, aLaVista: false, letra: 32 },
];

const armada = await armar({ red: "prueba", desplegador: `G${"A".repeat(55)}`, entrada: "entrada-del-muestrario.ts" });
const sitio = await servir(armada);
const navegador = await launch({ port: Number(process.env.CDP_PORT ?? 9733), width: 1366, height: 768, exige3D: false });
const mal = [];
let fotos = 0;

/** Lo que se mide adentro de la página, de la pantalla que está puesta. */
function medir() {
  const visible = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const luz = (c) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const color = (s) => (s.match(/[\d.]+/g) ?? []).map(Number);
  const fondoDe = (x) => { for (let n = x; n; n = n.parentElement) { const c = color(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0.98) return c; } return [255, 255, 255]; };
  const flojos = [], chicos = [], cortados = [], partidas = [];
  const caminante = document.createTreeWalker(document.getElementById("pagina"), NodeFilter.SHOW_TEXT);
  while (caminante.nextNode()) {
    const x = caminante.currentNode.parentElement, dice = caminante.currentNode.textContent.trim();
    if (!dice || !visible(x)) continue;
    const e = getComputedStyle(x), [a, b] = [luz(color(e.color)), luz(fondoDe(x))].sort((m, n) => n - m), da = (a + 0.05) / (b + 0.05);
    const grande = parseFloat(e.fontSize) >= 24 || (parseFloat(e.fontSize) >= 18.66 && Number(e.fontWeight) >= 700);
    if (da < (grande ? 3 : 4.5)) flojos.push(`${dice.slice(0, 30)} ${da.toFixed(2)}`);
    if (parseFloat(e.fontSize) < 16) chicos.push(`letra de ${e.fontSize}: ${dice.slice(0, 30)}`);
    // Una palabra en dos renglones. Las direcciones, también la de la página, sí se pueden cortar.
    if (x.closest(".direccion, pre, textarea")) continue;
    for (const p of caminante.currentNode.textContent.matchAll(/[^\s]+/g)) {
      if (/\w\.\w/.test(p[0])) continue;
      const r = document.createRange();
      r.setStart(caminante.currentNode, p.index);
      r.setEnd(caminante.currentNode, p.index + p[0].length);
      if (new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size > 1) partidas.push(p[0]);
    }
  }
  for (const b of document.querySelectorAll("button, textarea")) {
    if (!visible(b)) continue;
    const r = b.getBoundingClientRect();
    if (r.height < 44 || r.width < 44) chicos.push(`${Math.round(r.width)} por ${Math.round(r.height)}: ${b.textContent.slice(0, 30)}`);
    if (b.scrollWidth > b.clientWidth + 1) cortados.push(b.textContent.slice(0, 30));
  }
  const tecla = document.querySelector(".tecla")?.getBoundingClientRect() ?? null;
  return { ancho: document.documentElement.scrollWidth - innerWidth, fin: tecla ? Math.round(tecla.bottom) : null, alto: innerHeight, largo: document.documentElement.scrollHeight, flojos, chicos, cortados, partidas };
}

try {
  for (const t of TAMANOS) {
    const page = await navegador.open("about:blank");
    await page.send("Emulation.setDeviceMetricsOverride", { width: t.ancho, height: t.alto, deviceScaleFactor: 1, mobile: t.ancho < 600 });
    if (t.letra) await page.send("Page.setFontSizes", { fontSizes: { standard: t.letra, fixed: t.letra } });
    await page.send("Page.navigate", { url: sitio.direccion });
    const abrio = await page.waitFor("window.mostrar", 20_000);
    if (!abrio.ok) throw new Error("el muestrario no abrió");
    const pantallas = (await enLaPagina(page, () => window.pantallas)).filter((p) => !solo || solo.includes(p));
    for (const tema of ["light", "dark"]) {
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }, { name: "prefers-reduced-motion", value: "reduce" }] });
      for (const idioma of t.letra ? ["es"] : ["es", "en"]) {
        const carpeta = join(donde, `${t.nombre}-${tema === "light" ? "claro" : "oscuro"}-${idioma}`);
        mkdirSync(carpeta, { recursive: true });
        for (const p of pantallas) {
          await enLaPagina(page, (n, i) => { window.scrollTo(0, 0); window.mostrar(n, i, false); }, p, idioma);
          await sleep(40);
          const m = await enLaPagina(page, medir), quien = `${t.nombre} ${tema} ${idioma} ${p}`;
          if (m.ancho > 0) mal.push(`${quien}: se sale ${m.ancho} de costado`);
          if (t.aLaVista && m.fin !== null && m.fin > m.alto) mal.push(`${quien}: la tecla termina en ${m.fin} y la pantalla en ${m.alto}`);
          for (const [que, lista] of [["no se distingue", m.flojos], ["muy chico", m.chicos], ["cortado", m.cortados], ["palabra partida", m.partidas]]) for (const x of lista) mal.push(`${quien}: ${que}, ${x}`);
          // Entera, con lo que queda abajo.
          const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 82, captureBeyondViewport: true, clip: { x: 0, y: 0, width: t.ancho, height: Math.max(t.alto, m.largo), scale: 1 } });
          writeFileSync(join(carpeta, `${p}.jpg`), Buffer.from(data, "base64"));
          fotos++;
        }
      }
    }
    for (const e of [...page.exceptions, ...page.consoleErrors]) mal.push(`${t.nombre}: error de la página, ${e.slice(0, 160)}`);
  }
} finally {
  await navegador.close();
  await sitio.cerrar();
}
writeFileSync(join(donde, "medidas.json"), JSON.stringify({ fotos, mal }, null, 1));
for (const m of mal.slice(0, 60)) console.log(`MAL ${m}`);
console.log(`${fotos} fotos, ${mal.length} cosas que no dan.`);
process.exit(mal.length ? 1 : 0);
