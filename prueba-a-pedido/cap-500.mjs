// Capturas del botón Copiar enlace: el panel con la inscripción abierta y Mostrar en grande, con una sala de mentira.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { webcrypto as wc } from "node:crypto";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";

const RAIZ = process.cwd();
const SALIDA = join(RAIZ, ".tmp-agente", "cap-500");
rmSync(SALIDA, { recursive: true, force: true });
mkdirSync(SALIDA, { recursive: true });
const PUERTO = 4350;
const PUERTO_SALA = 4351;
const base = `http://127.0.0.1:${PUERTO}`;
const sala = `http://127.0.0.1:${PUERTO_SALA}`;
const CLAVE = Buffer.from(wc.getRandomValues(new Uint8Array(16))).toString("base64url");
const AHORA = Date.now();

async function cifrar(nombre) {
  const k = await wc.subtle.importKey("raw", Buffer.from(CLAVE, "base64url"), "AES-GCM", false, ["encrypt"]);
  const iv = wc.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await wc.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify({ n: nombre, i: [] }))));
  return Buffer.concat([Buffer.from([1]), iv, ct]).toString("base64url");
}
const nombres = ["Ana", "Beto", "Nora", "Luz", "Iván", "Rosa"];
const equipos = [];
for (const [i, n] of nombres.entries()) equipos.push({ n: i + 1, cuenta: `PERSONA${i + 1}`, d: await cifrar(n), estado: "aceptado", v: i + 1 });
const campana = {
  v: 1, evento: "cafe-del-sol", red: "testnet", estado: "abierta",
  empresa: { nombre: "Café del Sol", logo: null, color: "verde" },
  lugar: { es: "Feria", en: "Fair" }, zona: "America/La_Paz",
  premios: ["0", "0"], premio_en_mano: { es: "Auriculares", en: "Headphones" }, identidad: "persona",
  abre_ms: AHORA - 3_600_000, cierra_ms: AHORA + 3 * 3_600_000, sorteo_ms: AHORA + 4 * 3_600_000, recibir_hasta_ms: AHORA + 30 * 86_400_000,
  entrada: "google", pasos: [], bases: { es: "Participar es gratis.", en: "Taking part is free." }, contrato: null, promo: null,
};
const pase = { vale: true };
const servidor = createServer((req, res) => {
  const cab = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
  if (req.method === "OPTIONS") return void res.writeHead(204, cab).end();
  const ruta = req.url.split("?")[0];
  const dar = (x) => res.writeHead(200, cab).end(JSON.stringify(x));
  if (ruta.endsWith("/campana/pase")) return pase.vale ? dar({ p: "PaseDeMuest1", hasta: (Math.floor(Date.now() / 120_000) + 1) * 120_000 }) : void res.writeHead(503, cab).end("{}");
  if (ruta.endsWith("/campana/estado")) return dar({ fase: "abierta", total: nombres.length, cierraMs: campana.cierra_ms });
  if (ruta.endsWith("/campana/quitadas")) return dar({ quitadas: [] });
  if (ruta.endsWith("/campana")) return dar({ texto: JSON.stringify(campana), firma: "F".repeat(86) });
  if (ruta.endsWith("/nombres")) return dar([]);
  if (ruta.endsWith("/equipos")) return dar(Number(new URL(req.url, sala).searchParams.get("desde") ?? 0) > 0 ? [] : equipos);
  res.writeHead(404, cab).end("{}");
});
await new Promise((r) => servidor.listen(PUERTO_SALA, "127.0.0.1", r));

const memoria = JSON.stringify({
  testnet: { sala: { id: "Prueba01", token: "M".repeat(22), clave: CLAVE, vence: AHORA + 86_400_000, servicio: sala, evento: campana.evento, red: "testnet" }, fase: "abierta", cuenta: null },
});

const prev = spawn(process.execPath, [join(RAIZ, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PUERTO), "--strictPort", "--host", "127.0.0.1"], { cwd: RAIZ, stdio: "ignore" });
const matar = () => void spawnSync("taskkill", ["/PID", String(prev.pid), "/T", "/F"], { stdio: "ignore" });
process.on("exit", matar);
const tope = setTimeout(() => { console.error("TOPE de 8 minutos"); process.exit(1); }, 480_000);
for (let i = 0; ; i++) {
  if (await fetch(base + "/").then((r) => r.ok).catch(() => false)) break;
  if (i > 100) { console.error("la vista previa no levantó"); process.exit(1); }
  await sleep(500);
}

const MEDIR = `(() => {
  const caja = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), abajo: Math.round(r.bottom) }; };
  const d = document.documentElement;
  const capa = document.querySelector('.campana-grande');
  const de = capa ?? document.querySelector('#cpo-panel');
  return {
    vista: document.querySelector('#cpo-panel')?.dataset.vista,
    qr: caja(de.querySelector('.cg-img, #cpo-qr-img')),
    recuadro: caja(capa ? null : de.querySelector('#cpo-qr')),
    botones: [...de.querySelectorAll('.cen-copiar, .cen-compartir, .cg-volver')].filter((b) => b.offsetParent || capa).filter((b) => !b.hidden).map((b) => ({ dice: b.textContent.trim(), ...caja(b), cortado: b.scrollWidth > b.clientWidth + 1 })),
    lista: caja(capa ? null : de.querySelector('#cpo-lista')),
    scrollH: d.scrollWidth - innerWidth,
    scrollCapa: capa ? [capa.scrollWidth - capa.clientWidth, capa.scrollHeight - capa.clientHeight] : null,
    enlaceEscrito: document.body.innerText.includes('participar.html'),
  };
})()`;

async function esperar(p, que, expr) {
  const r = await p.waitFor(expr, 60_000);
  if (!r.ok) throw new Error(`60 s sin: ${que}`);
}

const browser = await launch({ port: 9850, width: 1440, height: 900 });
const medidas = {};
let fallas = 0;
try {
  const casos = [];
  for (const tema of ["light", "dark"]) for (const [w, h] of [[390, 844], [1440, 900]]) casos.push([w, h, tema, "es"]);
  casos.push([320, 568, "light", "es"], [390, 844, "light", "en"], [1440, 900, "light", "en"], [900, 700, "light", "es"], [1366, 768, "dark", "es"], [1920, 1080, "light", "es"], [844, 390, "light", "es"]);
  for (const [w, h, tema, lang] of casos) {
    const celular = w < 700 || h < 500;
    const nombre = `${w}x${h}-${tema}${lang === "en" ? "-en" : ""}`;
    const p = await browser.open("about:blank");
    try {
      await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: celular ? 2 : 1, mobile: celular });
      if (celular) await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await p.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `localStorage.setItem('tinkazo.campana.org', ${JSON.stringify(memoria)});
          window.__copiado = []; window.__compartido = [];
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => void window.__copiado.push(x) } });
          Object.defineProperty(navigator, 'share', { configurable: true, value: async (x) => void window.__compartido.push(x) });`,
      });
      await p.send("Page.navigate", { url: `${base}/?campana&red=prueba&theme=${tema}&lang=${lang}&sala=${encodeURIComponent(sala)}` });
      await esperar(p, "el QR del panel", "document.querySelector('#cpo-panel[data-vista=abierta] #cpo-qr-img')?.naturalWidth > 0");
      await esperar(p, "los botones", "document.querySelector('#cpo-enlace .cen-copiar')");
      await sleep(900);
      await p.eval("document.querySelector('#cpo-panel').scrollIntoView({ block: 'start' }), window.scrollBy(0, -80)");
      await sleep(300);
      if (w === 1440 || w === 390) await p.screenshot(join(SALIDA, `panel-arriba-${nombre}.png`));
      await p.eval("document.querySelector('#cpo-enlace').scrollIntoView({ block: 'center' })");
      await sleep(300);
      const m = { panel: await p.eval(MEDIR) };
      await p.screenshot(join(SALIDA, `panel-${nombre}.png`));
      await p.eval("document.querySelector('#cpo-enlace .cen-copiar').click()");
      await sleep(250);
      m.alCopiar = await p.eval("({ dice: document.querySelector('#cpo-enlace .cen-copiar').textContent, copiado: window.__copiado.map((x) => x.replace(/#.*/, '#clave')) })");
      await p.screenshot(join(SALIDA, `panel-copiado-${nombre}.png`));
      if (celular) {
        await p.eval("document.querySelector('#cpo-enlace .cen-compartir').click()");
        await sleep(200);
        m.compartidoIgual = await p.eval("window.__compartido.length === 1 && window.__compartido[0].url === window.__copiado[0]");
      }
      await p.eval("[...document.querySelectorAll('#cpo-acciones button')].find((b) => /Mostrar en grande|Show full screen/.test(b.textContent)).click()");
      await esperar(p, "el QR grande", "document.querySelector('.campana-grande .cg-img')?.naturalWidth > 0");
      await sleep(900);
      m.grande = await p.eval(MEDIR);
      await p.screenshot(join(SALIDA, `grande-${nombre}.png`));
      if (celular) {
        await p.eval("document.querySelector('.campana-grande').scrollTo(0, 99999)");
        await sleep(300);
        await p.screenshot(join(SALIDA, `grande-abajo-${nombre}.png`));
      }
      await p.eval("document.querySelector('.campana-grande .cen-copiar').click()");
      await sleep(250);
      m.grandeAlCopiar = await p.eval("({ dice: document.querySelector('.campana-grande .cen-copiar').textContent, igual: window.__copiado.length === 2 && window.__copiado[1] === window.__copiado[0] })");
      if (tema === "light" && lang === "es") await p.screenshot(join(SALIDA, `grande-copiado-${nombre}.png`));
      m.excepciones = p.exceptions;
      medidas[nombre] = m;
      console.log(nombre, JSON.stringify(m));
    } catch (e) {
      fallas++;
      console.log(nombre, "FALLA", e.message, await p.eval("document.querySelector('#cpo-panel')?.innerText?.slice(0, 300) ?? document.body.innerText.slice(0, 300)").catch(() => ""), p.exceptions.slice(0, 3));
      await p.screenshot(join(SALIDA, `falla-${nombre}.png`)).catch(() => undefined);
    }
    await p.send("Page.close").catch(() => undefined);
    if (fallas > 1) break;
  }
} finally {
  writeFileSync(join(SALIDA, "medidas.json"), JSON.stringify(medidas, null, 1));
  await browser.close();
  servidor.close();
  matar();
  clearTimeout(tope);
}
process.exit(fallas ? 1 : 0);
