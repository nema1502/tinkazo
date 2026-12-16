import { readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { servir } from "./servir.mjs";
import { launch } from "../scripts/lib/browser.mjs";
process.env.TINKAZO_GPU = "1";
const DIST = process.env.DIST || "dist", PORT = 4532;
const OUT = process.env.OUT || ".tmp-agente/fotos";
mkdirSync(OUT, { recursive: true });
const RELOJ = `(() => {
  let virt = 0, id = 0; const cbs = new Map(); window.__hasta = 0; window.__virt = () => (window.__base === undefined ? -1 : virt - window.__base); window.__err = 0;
  const RAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt; 
  const coro = () => !!document.querySelector('canvas[data-corona]');
  window.__cbs = () => cbs.size; window.__raf = 0;
  const bombear = () => {
    window.__raf++;
    const t0 = Date.now();
    // Hasta que el juego dibuja su primer cuadro, de a uno: la descarga corre con el reloj de verdad.
    if (window.__base === undefined) {
      const lote = [...cbs.values()]; cbs.clear(); virt += 1000 / 60;
      for (const cb of lote) { try { cb(virt); } catch (e) { window.__err++; window.__errTxt = String(e && e.stack).slice(0, 400); } }
      if (document.querySelector('canvas[data-arranco]')) window.__base = virt;
      RAF(bombear);
      return;
    }
    while (virt - window.__base < window.__hasta && cbs.size && Date.now() - t0 < 60) {
      const lote = [...cbs.values()]; cbs.clear(); virt += 1000 / 20;
      for (const cb of lote) { try { cb(virt); } catch (e) { window.__err++; window.__errTxt = String(e && e.stack).slice(0, 400); } }
      if (window.__corona === undefined && coro()) { window.__corona = virt - window.__base; if (window.__pararEnCorona) window.__hasta = window.__corona; }
    }
    RAF(bombear);
  };
  // Antes de que el juego pida su primer cuadro, el resto de la página anda con su reloj.
  window.__armar = () => {};
  RAF(bombear);
})()`;
const arg = process.argv.slice(2);
const casos = JSON.parse(process.env.CASOS || "null") ?? arg.map((a) => JSON.parse(a));
const server = await servir(DIST, PORT);
const b = await launch({ port: Number(process.env.CDP_PORT || 9532), width: 1440, height: 900 });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const pose = readdirSync(join(DIST, "assets")).find((f) => /^pose-.*\.js$/.test(f));
  for (const c of casos) {
    const t0 = Date.now();
    try {
      const abrir = async () => {
        const p = await b.open("about:blank");
        await p.send("Page.addScriptToEvaluateOnNewDocument", { source: RELOJ });
        await p.send("Emulation.setDeviceMetricsOverride", { width: c.w, height: c.h, deviceScaleFactor: 1, mobile: c.w < 900 });
        await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: c.tema || "dark" }] });
        const q = `pose=${c.juego}&n=${c.n}${c.sinDificiles ? "" : "&nombres=dificiles"}&pace=normal&auditar=camara${c.motor ? `&motor=${c.motor}` : ""}${c.gana !== undefined ? `&ganador=${c.gana}` : ""}${c.nw ? `&nw=${c.nw}` : ""}${c.lang ? `&lang=${c.lang}` : ""}&semilla=${c.semilla || "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829"}`;
        await p.send("Page.navigate", { url: `http://127.0.0.1:${PORT}/?${q}` });
        await p.waitFor("window.__pose", 30000);
        return p;
      };
      const ir = async (p, ms, corona = false) => {
        await p.eval(`window.__pararEnCorona = ${corona}; window.__hasta = ${ms}`);
        const r = await p.waitFor(corona ? `window.__virt() >= window.__hasta - 1` : `window.__virt() >= ${ms} - 1`, 240000);
        if (!r.ok) { await p.screenshot(join(OUT, "fallo.png")); throw new Error(`no llegó a ${ms}: ` + (await p.eval("JSON.stringify({virt: window.__virt(), hasta: window.__hasta, cbs: window.__cbs(), err: window.__err, txt: window.__errTxt, raf: window.__raf, vis: document.visibilityState, menos: matchMedia('(prefers-reduced-motion: reduce)').matches, ov: getComputedStyle(document.getElementById('stadium')).display})")) + " EXC " + JSON.stringify(p.exceptions.slice(0, 3)).slice(0, 900) + " CON " + JSON.stringify(p.consoleErrors.slice(0, 3)).slice(0, 500)); }
        await espera(120);
      };
      const nombre = (m) => join(OUT, `${c.pre || ""}${c.juego === "1" ? "carrera" : c.juego}-${c.motor || "def"}-n${c.n}${c.nw ? `-nw${c.nw}` : ""}-${c.w}x${c.h}-${m}.png`);
      const p = await abrir();
      // Una sola pasada: una foto cada segundo y medio de juego, y se quedan las del principio, el medio y el final.
      const fotos = [];
      let T;
      for (let ms = 1500; ms < 130000; ms += 1500) {
        await ir(p, ms, true);
        T = await p.eval("window.__corona");
        if (T !== undefined && T !== null) break;
        fotos.push([ms, (await p.send("Page.captureScreenshot", { format: "png" })).data]);
      }
      const quien = await p.eval("JSON.stringify((window.__pose.winners||[]).map((i) => window.__pose.names[i]))");
      await ir(p, T + (c.nw ? 2400 : 1700));
      await p.screenshot(nombre("3-cartel"));
      const dice = await p.eval("document.getElementById('commentary').textContent");
      const err = await p.eval("window.__err + ' ' + (window.__errTxt||'')");
      await p.send("Page.close").catch(() => {});
      const cerca = (x) => fotos.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a));
      for (const [m, f] of [["0-inicio", cerca(T * 0.14)], ["1-medio", cerca(T * 0.5)], ["2-final", fotos[fotos.length - 1]]]) writeFileSync(nombre(m), Buffer.from(f[1], "base64"));
      console.log(`${nombre("")} T=${(T / 1000).toFixed(1)} gana=${quien} dice=${dice} err=${err} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    } catch (e) { console.log("FALLÓ", JSON.stringify(c), String(e.message).slice(0, 300)); }
  }
} finally { await b.close(); server.close(); }
process.exit(0);
