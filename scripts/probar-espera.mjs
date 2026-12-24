#!/usr/bin/env node
/**
 * Cuánto le cuesta la espera a un celular de gama media: con el procesador cuatro veces más lento, cuánto tiempo de cada segundo la página
 * no contesta (tareas largas), y de cuántos elementos rehace el estilo el navegador, que no depende de la máquina.
 *
 * Una sola regla con `:has()` mal terminada, o un texto que se escribe igual en cada tic, y la espera del viaje iba a cuatro cuadros por
 * segundo sin que se notara en una compu. También falla si la espera está rota o si no se midió nada: eso cuesta poco, y pasaría los topes.
 *
 *   node scripts/probar-espera.mjs [--dist dist] [--base http://localhost:4173] [--juego sapo] [--cpu 4]
 */
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { malDeLaEspera } from "./lib/topes-celular.mjs";

const args = process.argv.slice(2);
const opt = (k, def) => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
/** Por cada segundo de espera. */
const TOPES = { largas: 250, elementos: 800, elementosMinimo: 50 };
/**
 * Con menos de esto no se puede decir nada, y se prueba otra vez. También si se pasa: los lugares del viaje son otros en cada ronda, y unos
 * tienen más cosas que se mueven que otros (de 500 a 900 elementos). Una espera que anda mal se pasa en todas: la que hubo daba más de 1.800.
 */
const MINIMO_S = 5, INTENTOS = 5;

let base = opt("base", ""), servidor = null;
if (!base) {
  const { preview } = await import("vite"), port = Number(process.env.PUERTO || 4395);
  servidor = await preview({ build: { outDir: opt("dist", "dist") }, preview: { port, strictPort: true }, logLevel: "error" });
  base = `http://localhost:${port}`;
}
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9865), width: 500, height: 900, sinRecuerdo3D: true });

async function medir() {
  const p = await chrome.open("about:blank", { ventana: true });
  try {
    await p.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, screenWidth: 390, screenHeight: 844 });
    await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await p.send("Emulation.setCPUThrottlingRate", { rate: Number(opt("cpu", "4")) });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__largas = []; new PerformanceObserver((l) => { for (const x of l.getEntries()) window.__largas.push([x.startTime, x.duration]); }).observe({ type: 'longtask', buffered: true });" });
    // Cada vez que se rehacen los estilos, el navegador anota de cuántos elementos.
    let elementos = 0, listo = () => {};
    p.ws.addEventListener("message", (ev) => {
      const { method, params } = JSON.parse(ev.data);
      if (method === "Tracing.dataCollected") for (const e of params.value) if (e.name === "UpdateLayoutTree" && e.ph === "X") elementos += e.args?.elementCount ?? 0;
      if (method === "Tracing.tracingComplete") listo();
    });
    // Mira la espera y no el sorteo: nada de afuera hace falta, y así un servicio caído no frena una unión.
    await p.send("Network.enable");
    await p.send("Network.setBlockedURLs", { urls: ["https://*"] });
    await p.send("Page.navigate", { url: `${base}/?demo=${opt("juego", "sapo")}&n=12&lead=45&theme=dark` });
    const estado = () => enLaPagina(p, () => ({ espera: !!document.querySelector(".espera"), ahora: performance.now() }));
    const t0 = Date.now();
    // La demostración no la abre sola: con la lista ya sellada, se toca En grande.
    while (!(await enLaPagina(p, () => { document.getElementById("btn-espera")?.click(); return !!document.querySelector(".espera"); }))) {
      if (Date.now() - t0 > 60_000) return null;
      await sleep(200);
    }
    // El primer segundo y medio es la pantalla que entra.
    await sleep(1500);
    await p.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["devtools.timeline"], excludedCategories: ["*"] } });
    const desde = (await estado()).ahora;
    let hasta = desde;
    while (hasta - desde < 12_000) {
      await sleep(500);
      const e = await estado();
      if (!e.espera) break;
      hasta = e.ahora;
    }
    // El micro del viaje está, y algo suyo se mueve.
    const anda = await enLaPagina(p, async () => {
      const viaje = document.querySelector(".mi .mi-micro"), hora = () => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.target?.closest?.(".mi")).reduce((n, a) => n + Number(a.currentTime ?? 0), 0);
      const antes = hora();
      await new Promise((ok) => setTimeout(ok, 300));
      return !!viaje && hora() !== antes;
    });
    const termino = new Promise((ok) => (listo = () => ok(true)));
    await p.send("Tracing.end");
    const traza = await Promise.race([termino, sleep(20_000).then(() => false)]);
    const s = (hasta - desde) / 1000;
    if (s < MINIMO_S) return null;
    const largas = await enLaPagina(p, (a, b) => window.__largas.filter(([t]) => t >= a && t < b).reduce((n, [, d]) => n + d, 0), desde, hasta);
    return { segundos: +s.toFixed(1), largas: Math.round(largas / s), elementos: Math.round(elementos / s), traza, anda, errores: p.exceptions.map((x) => x.slice(0, 300)) };
  } finally {
    await p.send("Page.close").catch(() => {});
  }
}

let mal = [];
try {
  for (let i = 0; i < INTENTOS; i++) {
    const m = await medir();
    mal = malDeLaEspera(m, TOPES);
    if (m) console.log(`espera de ${m.segundos} s: tareas largas ${m.largas} ms por segundo (tope ${TOPES.largas}), estilos de ${m.elementos} elementos por segundo (tope ${TOPES.elementos})`);
    for (const x of mal) console.log(`  ✗ ${x}`);
    // Un error no se arregla probando otra vez.
    if (!mal.length || m?.errores.length) break;
  }
} finally {
  await chrome.close();
  await servidor?.close();
}
console.log(mal.length ? "✗ la espera no anda bien en un celular" : "la espera anda bien en un celular");
process.exit(mal.length ? 1 : 0);
