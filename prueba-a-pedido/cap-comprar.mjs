// Las pantallas de comprar con Mis dolares, con las piezas de verdad y todo lo de afuera de mentira.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { build, preview } from "vite";
import { enLaPagina, launch, sleep } from "../scripts/lib/browser.mjs";
const fin = setTimeout(() => { console.log("tope de 12 minutos"); process.exit(2); }, 720_000);
const OUT = ".tmp-agente/cap";
mkdirSync(OUT, { recursive: true });
copyFileSync(".tmp-agente/cap-pagina/pagina-fuente.mjs", ".tmp-agente/cap-pagina/pagina.ts");
const V = { VITE_COMPRA_CON_DOLARES: "1", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_VOTO_POR_CONTENIDO: "1", VITE_RAMPA: "premios", VITE_PAGAR_CON_GOOGLE: "1", VITE_RETIRO_CUENTA: "GDALL7OBL7A44KEXQJPQPKUFMS4A56UXWLTHNB3VIARSEJ65ILAZCFIT", VITE_PATROCINIO_URL_MAINNET: "https://portero.example.org", VITE_STELLAR_NETWORK: "mainnet", VITE_INGRESO_PROPIO: "1", VITE_LLAVE: "1", VITE_MODOS: "1" };
Object.assign(process.env, V);
await build({ configFile: false, logLevel: "error", base: "./", worker: { format: "es" }, define: { __VERSION__: JSON.stringify("cap") }, build: { outDir: ".tmp-agente/dist-cap", emptyOutDir: true, rollupOptions: { input: ".tmp-agente/cap-pagina/index.html" } } });
const srv = await preview({ configFile: false, base: "/", build: { outDir: ".tmp-agente/dist-cap" }, preview: { port: 4419, strictPort: true } });
const base = "http://localhost:4419/.tmp-agente/cap-pagina/index.html";
if (!(await fetch(base)).ok) { console.log("la pagina de prueba no esta"); process.exit(3); }
const TODOS = ["sumar:leyendo", "sumar:alcanza", "sumar:falta", "sumar:siempre", "sumar:tarde", ...["google", "pagando", "en-camino", "llego", "listo", "cerrada", "bloqueada", "otra", "elegir", "no-alcanza", "vencio", "pausa", "sin-red", "cambio", "otro-pago", "no-entro", "parte", "sin-saber"].map((x) => `comprar:${x}`), "cuenta:tres", "cuenta:cero", "cuenta:plata"];
const CASOS = TODOS.filter((c) => c.startsWith("sumar:") || ["comprar:parte", "comprar:sin-saber", "comprar:listo"].includes(c));
const VISTAS = [["320", 320, 568, 1], ["390", 390, 844, 1], ["1366", 1366, 768, 1], ["390-al-200", 195, 422, 2], ["1366-al-200", 683, 384, 2]];
const b = await launch({ port: 9871, exige3D: false });
const malas = [];
try {
  const p = await b.open("about:blank");
  for (const [v, w, h, dsf] of VISTAS) {
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dsf, mobile: w < 600 });
    for (const tema of ["light", "dark"]) for (const lang of ["es", "en"]) for (const caso of CASOS) {
      await p.send("Page.navigate", { url: `${base}?que=${caso}&tema=${tema}&lang=${lang}` }, 60_000);
      const r = await p.waitFor("document.querySelector('.modal-card') && document.readyState === 'complete'", 20_000);
      if (!r.ok) { malas.push(`${v} ${tema} ${lang} ${caso}: no abrio ${p.exceptions.slice(-1)}`); if (malas.length > 4) throw new Error('nada abre'); continue; }
      await sleep(caso === 'sumar:tarde' ? 1700 : 420);
      const m = await enLaPagina(p, () => {
        const card = document.querySelector(".modal-card");
        const out = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`se corre de costado ${document.documentElement.scrollWidth}`);
        for (const x of card.querySelectorAll("button, .compra-dice strong, .compra-dice p, .opcion-detalle, .tecla-antes, .opcion-nombre, .opcion-detalle, .in-plata, .in-plata-vuelve")) {
          const c = x.getBoundingClientRect();
          if (!c.width || x.closest("[hidden]")) continue;
          if (c.left < -1 || c.right > innerWidth + 1) out.push(`${x.className} sale de la pantalla`);
          if (x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).display !== "inline") out.push(`${x.className} cortado`);
          if (x.matches("button") && (c.height < 44 || c.width < 44)) out.push(`${x.className} chico ${Math.round(c.width)}x${Math.round(c.height)}`);
        }
        const t = [...card.querySelectorAll(".dlg-pie button")].find((x) => !x.closest("[hidden]") && x.getBoundingClientRect().height);
        if (t) { const c = t.getBoundingClientRect(); if (c.bottom > innerHeight + 1 || c.top < 0) out.push(`la principal fuera de la vista ${Math.round(c.top)}-${Math.round(c.bottom)} de ${innerHeight}`); }
        return out;
      });
      for (const x of m) malas.push(`${v} ${tema} ${lang} ${caso}: ${x}`);
      await p.screenshot(`${OUT}/${caso.replace(":", "-")}-${v}-${tema}-${lang}.png`);
    }
  }
  if (p.exceptions.length) malas.push(`excepciones: ${[...new Set(p.exceptions)].slice(0, 5).join(" | ")}`);
} finally {
  writeFileSync(`${OUT}/malas.txt`, malas.join("\n"));
  console.log(malas.length ? malas.join("\n") : "SIN PROBLEMAS");
  await b.close();
  await srv.close();
  clearTimeout(fin);
}
process.exit(0);
