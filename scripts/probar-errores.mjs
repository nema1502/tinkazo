#!/usr/bin/env node
/**
 * La prueba en un navegador de los errores de la gente (issue 525): un error provocado a propósito en cada página llega una
 * sola vez, con su código y su lugar, y sin ningún dato de la persona.
 *
 *   node scripts/probar-errores.mjs [--dist dist] [--paginas index,verificar,participar] [--capturas carpeta]
 *
 * Sirve la carpeta armada como si fuera https://tinkazo.app, contestando cada pedido desde acá por DevTools: el sitio se
 * porta como en producción y no toca ningún servicio de verdad. Lo que no es del sitio ni del servicio de mentira se corta.
 * A un guion de cada página se le agrega un error que lleva un nombre, un correo, una cuenta, un cupón y un enlace con su
 * clave, todos inventados. Un Chrome solo, con su puerto (CDP_PORT) y su perfil, que se cierran al terminar.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { PAGINAS, validarAviso } from "../workers/enlaces/src/errores.ts";
import { launch, sleep } from "./lib/browser.mjs";

const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const dist = resolve(import.meta.dirname, "..", arg("--dist") ?? "dist");
const capturas = arg("--capturas");
const paginas = arg("--paginas")?.split(",") ?? PAGINAS.filter((p) => p !== "otra");
if (!existsSync(join(dist, "index.html"))) {
  console.error(`No hay sitio armado en ${dist}. Armalo primero con pnpm build.`);
  process.exit(2);
}
if (capturas) mkdirSync(capturas, { recursive: true });

const SITIO = "https://tinkazo.app";
const CUENTA = `G${"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW"}`;
const DATOS = ["Nora Quispe", "nora@example.org", CUENTA, "TNKZ4F7QW2XB", "59171234567", "claveSecreta"];
const TIPO = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
/** El error, dos veces igual (tiene que llegar una), y de las dos formas: una excepción suelta y una promesa que nadie atrapó. */
const ROMPER = `\n;setTimeout(()=>{for(let i=0;i<2;i++)setTimeout(function noraQuispe(){throw new TypeError(${JSON.stringify(DATOS.join(" "))})},i*50);Promise.reject(Object.assign(new Error(${JSON.stringify(`fallo tx_bad_seq de ${DATOS.join(" ")}`)}),{details:${JSON.stringify(DATOS.join(" "))}}))},400);\n`;

const problemas = [];
const falla = (pagina, que) => problemas.push(`${pagina}: ${que}`);

/** Abre una página con el sitio y el servicio de mentira. `servicio` dice qué contesta el de los avisos. */
async function abrir(browser, ruta, { romper = true, servicio = 204, sala = null } = {}) {
  const pedidos = [];
  const avisos = [];
  const cdp = await browser.open("about:blank");
  // Cada página empieza como una pestaña nueva, sin lo que guardó la anterior.
  await cdp.send("Storage.clearDataForOrigin", { origin: SITIO, storageTypes: "all" }).catch(() => undefined);
  const contestar = async ({ requestId, request }) => {
    const url = new URL(request.url);
    const listo = (estado, cuerpo, tipo, extra = []) =>
      cdp.send("Fetch.fulfillRequest", { requestId, responseCode: estado, responseHeaders: [{ name: "Content-Type", value: tipo }, { name: "Access-Control-Allow-Origin", value: "*" }, ...extra], body: Buffer.from(cuerpo).toString("base64") });
    if (url.origin === "https://c.tinkazo.app" && url.pathname === "/v1/errores") {
      avisos.push({ cuerpo: request.postData ?? "", cabeceras: request.headers, url: request.url });
      if (servicio === "colgado") return;
      if (servicio === "sin-red") return cdp.send("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" });
      return listo(servicio, "", "application/json");
    }
    if (url.hostname === "s.tinkazo.app" && sala) return listo(sala, "{}", "application/json");
    if (url.origin !== SITIO) return cdp.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    const archivo = url.pathname.startsWith("/c/") ? "c.html" : url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const local = join(dist, decodeURIComponent(archivo));
    pedidos.push(url.pathname);
    if (!local.startsWith(dist) || !existsSync(local) || !extname(local)) return listo(404, "no", "text/plain");
    let cuerpo = readFileSync(local);
    // El primer guion que la página pide de verdad: el suyo.
    if (romper && extname(local) === ".js" && archivo === entrada) cuerpo = Buffer.concat([cuerpo, Buffer.from(ROMPER)]);
    return listo(200, cuerpo, TIPO[extname(local)] ?? "application/octet-stream");
  };
  const html = readFileSync(join(dist, ruta.startsWith("/c/") ? "c.html" : ruta === "/" || ruta.startsWith("/?") ? "index.html" : ruta.slice(1).replace(/[?#].*$/, "")), "utf8");
  const entrada = /<script\b[^>]*type="module"[^>]*\bsrc="\/([^"]+\.js)"/.exec(html)?.[1] ?? "";
  cdp.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === "Fetch.requestPaused") void contestar(m.params).catch(() => undefined);
  });
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  // El sitio no avisa desde un navegador automatizado: para esta prueba, este se presenta como uno común.
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(Navigator.prototype,'webdriver',{get:()=>false})" });
  await cdp.send("Page.navigate", { url: `${SITIO}${ruta}` });
  return { cdp, pedidos, avisos };
}

const sinDatos = (texto) => DATOS.filter((d) => texto.toLowerCase().includes(d.toLowerCase()) || d.split(" ").some((x) => x.length > 4 && texto.toLowerCase().includes(x.toLowerCase())));

const browser = await launch();
try {
  for (const pagina of paginas) {
    const ruta = `${pagina === "index" ? "/" : pagina === "c" ? "/c/Ab3dEf9h" : `/${pagina}.html`}?lang=es&n=Nora#sala=Ab3dEf9h.claveSecreta`;
    const { cdp, avisos, pedidos } = await abrir(browser, ruta);
    await cdp.waitFor("document.readyState === 'complete'", 15_000);
    for (let i = 0; i < 25 && avisos.length < 2; i++) await sleep(300);
    await sleep(700);
    const leidos = avisos.map((a) => JSON.parse(a.cuerpo));
    const inesperados = leidos.filter((a) => a.c === "SITIO-01" || a.c === "SITIO-02");
    for (const c of ["SITIO-01", "SITIO-02"]) {
      const n = inesperados.filter((a) => a.c === c).length;
      if (n !== 1) falla(pagina, `${c} llegó ${n} veces y tenía que llegar una`);
    }
    for (const [i, a] of leidos.entries()) {
      if (!validarAviso(a).ok) falla(pagina, `el servicio rechazaría ${avisos[i].cuerpo}`);
      if (a.p !== pagina) falla(pagina, `dice que viene de ${a.p}`);
      const viaja = `${avisos[i].url} ${avisos[i].cuerpo} ${JSON.stringify(avisos[i].cabeceras)}`;
      const datos = sinDatos(viaja);
      if (datos.length) falla(pagina, `salió un dato: ${datos.join(", ")}`);
    }
    if (!inesperados.some((a) => a.u)) falla(pagina, "ningún aviso dice en qué guion pasó");
    if (!inesperados.some((a) => a.k === "tx_bad_seq")) falla(pagina, "la pista no llegó");
    const otros = leidos.filter((a) => !inesperados.includes(a)).map((a) => a.c);
    console.log(`${pagina}: ${leidos.length} avisos. ${inesperados.map((a) => `${a.c} ${a.k ?? ""} ${a.u ?? "sin lugar"}`).join(" / ")}${otros.length ? `. Además, por no tener servicios: ${otros.join(", ")}` : ""}`);
    if (capturas) await cdp.screenshot(join(capturas, `${pagina}.png`));
    if (!pedidos.some((p) => /\/assets\/avisar-/.test(p))) falla(pagina, "no bajó el módulo que avisa");
    await cdp.send("Page.close").catch(() => undefined);
  }

  // Sin un error, el celular no baja nada de esto. La página sin enlace dice que el QR no es del stand y eso no es una falla.
  {
    const { cdp, pedidos, avisos } = await abrir(browser, "/participar.html?lang=es&demo=campana", { romper: false });
    await sleep(3000);
    const bajo = pedidos.filter((p) => /\/assets\/avisar-/.test(p));
    if (bajo.length || avisos.length) falla("participar sin errores", `bajó ${bajo.join(", ")} y mandó ${avisos.length} avisos`);
    else console.log("participar sin errores: no baja el módulo ni manda nada");
    await cdp.send("Page.close").catch(() => undefined);
  }

  // El celular con la sala que contesta mal: la persona ve el código junto al mensaje, en su idioma. Pide un armado con las
  // campañas abiertas (VITE_CAMPANAS=1). Sin eso, la página dice que están cerradas, que también lleva su código.
  for (const idioma of ["es", "en"]) {
    const { cdp, avisos } = await abrir(browser, `/participar.html?lang=${idioma}&c=evento-uno&s=Ab3dEf9h#claveSecretaInventada0`, { romper: false, sala: 500 });
    await cdp.waitFor("document.querySelector('[data-codigo-de-error]')", 20_000);
    const [mensaje, codigo, estilo] = await cdp.eval("(()=>{const e=document.querySelector('[data-codigo-de-error]');return e?[e.textContent,e.dataset.codigoDeError,getComputedStyle(e,'::after').content]:['','','']})()");
    const salieron = avisos.map((a) => JSON.parse(a.cuerpo).c);
    console.log(`participar con la sala caída (${idioma}): "${mensaje}" con ${estilo}, y salió ${salieron.join(", ") || "nada"}`);
    const espera = idioma === "es" ? /^Código CEL \d\d$/ : /^Code CEL \d\d$/;
    if (!espera.test(codigo) || !estilo.includes(codigo)) falla(`participar con la sala caída (${idioma})`, `no se ve el código: ${codigo}`);
    if (salieron.length !== 1 || !codigo.endsWith(salieron[0]?.replace("-", " "))) falla(`participar con la sala caída (${idioma})`, `lo que se ve (${codigo}) y lo que salió (${salieron}) no son lo mismo`);
    if (avisos.some((a) => sinDatos(`${a.url} ${a.cuerpo}`).length || a.cuerpo.includes("claveSecreta"))) falla("participar con la sala caída", "salió la clave del enlace");
    if (capturas) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 2, mobile: true });
      await sleep(400);
      await cdp.screenshot(join(capturas, `participar-sala-caida-${idioma}.png`));
    }
    await cdp.send("Page.close").catch(() => undefined);
  }

  // Con el servicio roto de cualquier forma, la página sigue igual y no insiste.
  for (const servicio of [404, 500, "colgado", "sin-red"]) {
    const { cdp, avisos } = await abrir(browser, "/verificar.html?lang=es", { servicio });
    await sleep(3500);
    const vive = await cdp.eval("!!document.querySelector('main') && document.body.innerText.length > 50");
    if (!vive) falla(`servicio ${servicio}`, "la página no quedó usable");
    if (avisos.length > 4) falla(`servicio ${servicio}`, `insistió ${avisos.length} veces`);
    console.log(`servicio ${servicio}: la página sigue, ${avisos.length} intentos`);
    await cdp.send("Page.close").catch(() => undefined);
  }
} finally {
  await browser.close();
}
if (problemas.length) {
  console.error(`\n${problemas.length} problemas:\n- ${problemas.join("\n- ")}`);
  process.exit(1);
}
console.log(`\nBien: ${paginas.length} páginas, ${readdirSync(join(dist, "assets")).filter((f) => f.startsWith("avisar-") && f.endsWith(".js")).length} módulo de avisos.`);
