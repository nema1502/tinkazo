// Capturas de los juegos con la palabra de la sala, con el reloj virtual. Levanta vite preview y lo cierra por su PID.
// Uso: node .tmp-agente/cap-emocion.mjs "juego|motor|WxH|tema|n|lang|semilla" ...
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
process.env.TINKAZO_GPU = process.env.GITHUB_ACTIONS ? "" : "1";
const { launch, sleep } = await import("../scripts/lib/browser.mjs");
const PUERTO = 4187, OUT = ".tmp-agente/emocion";
mkdirSync(OUT, { recursive: true });
const casos = process.argv.slice(2).filter((x) => x.includes("|")).map((x) => x.split("|"));
const TOPE = 60_000;
// Los momentos: cada vez que sale la palabra (a 0,45 s), y desde el golpe.
const PRELUDIO = `(() => {
  const RAF = window.requestAnimationFrame.bind(window);
  const STEP = 1000 / 64;
  let virt = 0, id = 0; const cbs = new Map();
  window.__foto = { lista: "", hechas: [], palabras: [], fin: false, relatos: [], cuadros: 0 };
  const F = window.__foto;
  const RE = /DALE, DALE|HIT IT, HIT|QUIETOS|FREEZE|SER[ÁA]|COULD IT|IS IT|WILL IT/;
  let antes = "", antesCaja = "", tPal = -1;
  window.__sigue = () => { F.hechas.push(F.lista); F.lista = ""; };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  const realNow = performance.now.bind(performance);
  let visto = false;
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (tipo, o) {
    if (o && o.failIfMajorPerformanceCaveat) o = Object.assign({}, o, { failIfMajorPerformanceCaveat: false });
    return gc.call(this, tipo, o);
  };
  performance.now = () => (visto ? virt : realNow());
  const mirar = () => {
    const N = window.__nino; if (!N || !(N.duracion > 0) || F.lista) return;
    const t = N.t();
    const sr = document.getElementById("commentary-sr")?.textContent ?? "", caja = document.getElementById("commentary")?.textContent ?? "";
    if (sr !== antes || caja !== antesCaja) { F.relatos.push([+t.toFixed(2), caja, caja ? "" : sr]); 
      if (sr !== antes && sr && !caja && t < N.duracion - 0.2) { tPal = t; F.palabras.push([+t.toFixed(2), sr]); }
      antes = sr; antesCaja = caja; }
    const p = (nom) => { if (!F.hechas.includes(nom)) F.lista = nom; return !!F.lista; };
    if (tPal >= 0 && t >= tPal + 0.45) { const k = F.palabras.length; tPal = -1; if (k <= 4 && p("palabra" + k)) return; }
    const D = N.duracion;
    for (const [nom, x] of [["a-antes-del-golpe", D - 0.35], ["b-golpe", D + 0.25], ["c-cartel", D + 1.6]]) if (t >= x && !F.hechas.includes(nom)) { p(nom); return; }
    if (t >= D + 1.7) F.fin = true;
  };
  const bombear = () => {
    if (!visto) {
      virt = realNow();
      if (document.getElementById("stadium")?.style.display === "block") visto = true;
      const lote = [...cbs.values()]; cbs.clear(); F.cuadros++;
      for (const cb of lote) { try { cb(virt); } catch (e) { console.error(e); } }
      RAF(bombear);
      return;
    }
    mirar();
    if (!F.lista && cbs.size) { const lote = [...cbs.values()]; cbs.clear(); virt += STEP; F.cuadros++; for (const cb of lote) { try { cb(virt); } catch (e) { console.error(e); } } }
    RAF(bombear);
  };
  RAF(bombear);
})()`;
const srv = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", String(PUERTO), "--strictPort"], { stdio: "ignore" });
const cerrar = () => { if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(srv.pid), "/T", "/F"], { stdio: "ignore" }); else srv.kill(); };
let codigo = 0, browser = null;
const registro = [];
try {
  const t0 = Date.now(); let ok = false;
  while (Date.now() - t0 < TOPE) { try { if ((await fetch(`http://localhost:${PUERTO}/`)).ok) { ok = true; break; } } catch { /* aún no */ } await sleep(400); }
  if (!ok) throw new Error("el servidor no respondió");
  browser = await launch({ port: 9787, width: 1366, height: 768 });
  for (const [juego, motor, tam, tema, n, lang, semilla = "7"] of casos) {
    const [w, h] = tam.split("x").map(Number);
    const base = `${juego}-${motor}-${tam}-${tema}-n${n}-${lang}-s${semilla}`;
    const page = await browser.open("about:blank");
    try {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
      await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
      await page.send("Page.navigate", { url: `http://localhost:${PUERTO}/?pose=${juego}&motor=${motor === "3d" ? "3d" : "pixi"}&pace=normal&n=${n}&theme=${tema}&lang=${lang}&auditar=nino&ganador=${semilla}&semilla=${semilla}` });
      let ult = Date.now(), cuadros = -1;
      for (;;) {
        const f = JSON.parse((await page.eval("JSON.stringify({ l: __foto.lista, fin: __foto.fin, c: __foto.cuadros })").catch(() => null)) ?? "{}");
        if (f.c !== undefined && f.c !== cuadros) { cuadros = f.c; ult = Date.now(); }
        if (f.l) {
          await sleep(300);
          await page.screenshot(`${OUT}/${base}-${f.l}.png`);
          await page.eval("__sigue()"); ult = Date.now();
        } else if (f.fin) break;
        else if (Date.now() - ult > TOPE) throw new Error(`parado 60 s, cuadros ${cuadros}, ${await page.eval("JSON.stringify([document.getElementById('stadium')?.style.display, typeof __nino, document.getElementById('commentary')?.textContent])")}`);
        await sleep(120);
      }
      const r = JSON.parse(await page.eval("JSON.stringify({ palabras: __foto.palabras, relatos: __foto.relatos, dur: __nino.duracion, tres: !!document.getElementById('tres-canvas') })"));
      registro.push({ base, ...r, excepciones: page.exceptions.slice(0, 3), errores: page.consoleErrors.slice(0, 3) });
      console.log(base, "3D:", r.tres, "dur", r.dur.toFixed(1), JSON.stringify(r.palabras), page.exceptions.length ? page.exceptions.slice(0, 2) : "", page.consoleErrors.length ? page.consoleErrors.slice(0, 2) : "");
    } catch (e) { codigo = 1; console.log("FALLO", base, String(e.message).slice(0, 300), page.consoleErrors.slice(0, 2)); }
    await page.send("Page.navigate", { url: "about:blank" }).catch(() => undefined);
  }
} catch (e) { codigo = 1; console.log("FALLO", e.message); } finally {
  writeFileSync(`${OUT}/registro-${Date.now()}.json`, JSON.stringify(registro, null, 1));
  if (browser) await browser.close().catch(() => undefined);
  cerrar();
}
process.exit(codigo);
