// Fotos de antes y de ahora: Precios, la portada y las cuatro paradas de una empresa. Abre y cierra lo suyo.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const FOTOS = ".tmp-agente/fotos"; mkdirSync(FOTOS, { recursive: true });
const sitios = { antes: [".tmp-agente/main-dist", 4391], ahora: ["dist", 4392] };
const servidores = Object.values(sitios).map(([dir, puerto]) => spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", dir, "--port", String(puerto), "--strictPort"], { stdio: "ignore" }));
const vive = async (p) => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${p}/precios.html`, { signal: AbortSignal.timeout(3000) })).ok) return; } catch { /* todavía no */ } await sleep(1000); } throw new Error("no sirve " + p); };
const datos = [];
const ANCHOS = (process.env.ANCHOS ?? "320,390,1366").split(",").map(Number);
let chrome;
try {
  for (const [, p] of Object.values(sitios)) await vive(p);
  chrome = await launch({ port: 9787, extra: ["--mute-audio"] });
  for (const ancho of ANCHOS) for (const tema of (process.env.TEMAS ?? "dark,light").split(",")) for (const idioma of (process.env.IDIOMAS ?? "es,en").split(",")) for (const [cual, [, puerto]] of Object.entries(sitios)) {
    const alto = ancho > 1000 ? 768 : ancho === 320 ? 568 : 844, base = `http://localhost:${puerto}`, q = `lang=${idioma}&theme=${tema}`;
    const abrir = async (ruta) => {
      const page = await chrome.open("about:blank");
      await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: ancho < 1000 });
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      await page.send("Page.navigate", { url: base + ruta });
      await sleep(1500);
      await page.waitFor("document.readyState === 'complete'", 30_000);
      return page;
    };
    const foto = async (page, parada, entera) => {
      await page.eval("document.fonts.ready.then(() => 1)");
      const m = await page.eval(`(() => { const d = document.documentElement; const cortado = [...document.querySelectorAll('button, a, p, h1, h2, h3, li, span, strong')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).overflow !== 'visible' && (e.textContent ?? '').trim()).slice(0, 5).map((e) => e.className + ': ' + e.textContent.trim().slice(0, 50)); return { ancho: d.scrollWidth, alto: d.scrollHeight, ventana: innerWidth, cortado, bajos: [...document.querySelectorAll('main button, main a.s-boton')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).slice(0, 5).map((e) => (e.id || e.textContent.trim().slice(0, 30)) + ' ' + Math.round(e.getBoundingClientRect().height)) }; })()`);
      const nombre = `${parada}-${ancho}-${tema}-${idioma}-${cual}.png`;
      const r = await page.send("Page.captureScreenshot", { format: "png", ...(entera ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: ancho, height: Math.min(m.alto, 9000), scale: 1 } } : {}) }, 60_000);
      writeFileSync(`${FOTOS}/${nombre}`, Buffer.from(r.data, "base64"));
      datos.push({ nombre, ...m });
    };
    const cerrar = (page) => page.send("Page.close").catch(() => undefined);
    try {
      let p = await abrir(`/precios.html?${q}`);
      await p.eval("(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 600)); })()");
      await foto(p, "precios", true); await cerrar(p);
      p = await abrir(`/?${q}`); await sleep(3500); await foto(p, "portada", false);
      const cuanto = await p.eval(`(() => { const e = document.querySelector('[data-i="faq3a"]'); return e ? e.textContent.trim() : null; })()`);
      datos.push({ nombre: `faq3a-${ancho}-${tema}-${idioma}-${cual}`, dice: cuanto }); await cerrar(p);
      p = await abrir(`/terminos.html?${q}`); await p.eval("localStorage.clear(); sessionStorage.clear();"); await cerrar(p);
      p = await abrir(`/crear-campana.html?${q}`);
      const clic = async (s) => { const w = await p.waitFor(`(() => { const e = document.querySelector('${s}'); return e && !e.disabled && e.offsetParent !== null; })()`, 20_000); if (!w.ok) throw new Error("no está " + s); await p.eval(`document.querySelector('${s}').click()`); await sleep(700); };
      const escribir = (s, v) => p.eval(`(() => { const e = document.querySelector('${s}'); if (!e) return; e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.blur(); })()`);
      try {
        await p.waitFor("document.querySelector('#mapa-tecla')", 30_000); await sleep(1500);
        await foto(p, "0-mapa", true);
        await clic("#mapa-tecla"); await escribir("#ccp-nombre", "Café Ana"); await sleep(600); await foto(p, "1-marca", true);
        await clic("#ccp-seguir"); await clic("#cr-elegir"); await clic("#ccp-monto-20"); await clic("#ccp-ganan-mas"); await clic("#ccp-ganan-mas"); await foto(p, "2-premio", true);
        await clic("#ccp-seguir"); await clic("#ccp-manana"); await escribir("#ccp-lugar", "Feria del barrio"); await sleep(500); await foto(p, "3-cuando", true);
        await clic("#ccp-seguir"); await sleep(900); await foto(p, "4-codigo", true);
      } catch (e) { datos.push({ nombre: `camino-${ancho}-${tema}-${idioma}-${cual}`, error: String(e.message), dice: await p.eval("document.querySelector('main')?.innerText.slice(0, 900)") }); await foto(p, "trabado", true); }
      await cerrar(p);
    } catch (e) { datos.push({ nombre: `${ancho}-${tema}-${idioma}-${cual}`, error: String(e.message) }); }
  }
} finally {
  writeFileSync(`${FOTOS}/datos.json`, JSON.stringify(datos, null, 1));
  for (const s of servidores) s.kill();
  await chrome?.close?.();
  await sleep(1500); rmSync(".tmp-agente/main-dist", { recursive: true, force: true });
}
console.log(datos.filter((d) => d.error || d.ancho > d.ventana || d.cortado?.length || d.bajos?.length).map((d) => JSON.stringify(d)).join("\n") || "sin nada raro");
process.exit(0);
