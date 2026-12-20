// Capturas del piloto de entrar y Tu cuenta (#662), en la muestra que arma cada pantalla con el código de verdad
// (muestras/cuenta.html, servida por vite en modo desarrollo). A1, A1 con Google caído, A2 y su código, A4, A5, A6, A7 y la fila de A11
// (sin la llave y con ella), en 390x844 y 1366x768, claro y oscuro, en español, y A4 al 200 % de zoom. Algunas en inglés.
// Después, el medidor de palabras con --solo-cuenta. Cada espera corta a los 60 segundos y dice en qué paso fue.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "../scripts/lib/browser.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "..");
const salida = resolve(aqui, "capturas-piloto-662");
mkdirSync(salida, { recursive: true });
const PUERTO = 5199;
const BASE = `http://127.0.0.1:${PUERTO}`;
const informe = [];

/** El servidor de desarrollo de vite, en este mismo proceso (la muestra no viaja en el armado). Se cierra al final. */
let servidor = null;
async function levantar() {
  const { createServer } = await import("vite");
  servidor = await createServer({ root: raiz, logLevel: "warn", server: { port: PUERTO, strictPort: true, host: "127.0.0.1" } });
  await servidor.listen();
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(`${BASE}/muestras/cuenta.html`)).status < 500) return;
    } catch {
      /* todavía no levantó */
    }
    await sleep(400);
  }
  throw new Error(`el servidor del puerto ${PUERTO} no levantó en 60 s`);
}

const uno = process.env.SOLO_UNO === "1";
const VISTAS = [
  { nombre: "390x844", ancho: 390, alto: 844, escala: 2, celular: true },
  { nombre: "1366x768", ancho: 1366, alto: 768, escala: 1, celular: false },
];
const ZOOM = { nombre: "zoom200", ancho: 683, alto: 384, escala: 2, celular: false };
const PANTALLAS = ["A1", "A1-falla", "A2", "A2-codigo", "A4", "A5", "A6", "A7", "A11", "A11-lista"];
const TEMAS = ["light", "dark"];

let navegador;
try {
  await levantar();
  navegador = await launch({ port: Number(process.env.CDP_PORT || 9788), width: 1366, height: 900 });

  async function capturar(nombre, pantalla, vista, tema, idioma) {
    const pagina = await navegador.open("about:blank");
    await pagina.send("Emulation.setDeviceMetricsOverride", { width: vista.ancho, height: vista.alto, deviceScaleFactor: vista.escala, mobile: vista.celular, screenWidth: vista.ancho, screenHeight: vista.alto });
    await pagina.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await pagina.send("Page.navigate", { url: `${BASE}/muestras/cuenta.html?pantalla=${pantalla}&theme=${tema}&lang=${idioma}&aparato=${vista.celular ? "celular" : "compu"}` });
    const r = await pagina.waitFor("window.listo === true", 60_000);
    if (!r.ok) {
      const texto = await pagina.eval("document.body?.innerText?.slice(0, 400) ?? ''").catch(() => "");
      await pagina.screenshot(resolve(salida, `${nombre}-FALLO.png`)).catch(() => {});
      informe.push({ nombre, ok: false, paso: "esperando la muestra", texto });
      await pagina.send("Page.close").catch(() => {});
      return;
    }
    await sleep(700);
    const medidas = await pagina
      .eval(
        `(() => {
          const r = (s) => { const e = document.querySelector(s); if (!e || e.closest('[hidden]')) return null; const b = e.getBoundingClientRect(); return { texto: (e.textContent || '').trim().slice(0, 60), alto: Math.round(b.height), ancho: Math.round(b.width), abajo: Math.round(b.bottom) }; };
          return { ancho: innerWidth, alto: innerHeight, scroll: document.documentElement.scrollWidth, principal: r('.ll-aparato:not([hidden]) .cl-principal:not([hidden])') || r('.dlg-pie .dlg-main') || r('.cu-form button[type=submit]') || r('.cu-crear'), llama: !!document.querySelector('.llg'), titulo: (document.querySelector('.cl-titulo, .dlg-h')?.textContent || '').trim() };
        })()`,
      )
      .catch((e) => ({ error: String(e) }));
    await pagina.screenshot(resolve(salida, `${nombre}.png`));
    informe.push({ nombre, ok: true, medidas });
    await pagina.send("Page.close").catch(() => {});
  }

  if (process.env.SOLO_MEDIDOR !== "1") for (const vista of uno ? VISTAS.slice(0, 1) : VISTAS)
    for (const tema of uno ? TEMAS.slice(0, 1) : TEMAS)
      for (const pantalla of uno ? PANTALLAS.slice(0, 1) : PANTALLAS) await capturar(`${pantalla}-${vista.nombre}-${tema === "light" ? "claro" : "oscuro"}`, pantalla, vista, tema, "es");
  if (!uno && process.env.SOLO_MEDIDOR !== "1") {
    for (const tema of TEMAS) await capturar(`A4-${ZOOM.nombre}-${tema === "light" ? "claro" : "oscuro"}`, "A4", ZOOM, tema, "es");
    for (const pantalla of ["A1", "A4", "A7", "A11"]) await capturar(`${pantalla}-390x844-claro-en`, pantalla, VISTAS[0], "light", "en");
  }
} catch (e) {
  informe.push({ ok: false, error: String(e?.stack ?? e) });
} finally {
  try {
    await navegador?.close();
  } catch {
    /* ya cerrado */
  }
}

// El medidor de palabras, solo con las pantallas del piloto, contra el mismo servidor.
if (!uno && servidor && process.env.SIN_MEDIDOR !== "1") {
  const medidor = await new Promise((listo) => {
    const p = spawn(process.execPath, ["scripts/audit-palabras-a-la-vista.mjs", "--solo-cuenta", "--cuenta", BASE, "--vistas", "celular,laptop"], { cwd: raiz, env: { ...process.env, CDP_PORT: "9789" } });
    let texto = "";
    p.stdout.on("data", (d) => (texto += d));
    p.stderr.on("data", (d) => (texto += d));
    const tope = setTimeout(() => {
      texto += "\n[corte a los 10 minutos]";
      p.kill();
    }, 600_000);
    p.on("exit", (codigo) => {
      clearTimeout(tope);
      listo({ codigo, texto });
    });
  });
  writeFileSync(resolve(salida, "medidor.txt"), `${medidor.texto}\ncodigo ${medidor.codigo}\n`);
  informe.push({ nombre: "medidor", codigo: medidor.codigo });
}
await servidor?.close().catch(() => {});
writeFileSync(resolve(salida, "informe.json"), JSON.stringify(informe, null, 1));
console.log(JSON.stringify(informe.map((x) => ({ nombre: x.nombre, ok: x.ok, codigo: x.codigo, error: x.error, paso: x.paso, medidas: x.medidas })), null, 1));
process.exit(0);
