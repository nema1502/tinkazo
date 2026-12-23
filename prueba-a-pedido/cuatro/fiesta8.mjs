// Del toque a la pantalla final, con el reloj en la mano y sin dibujar lo que no se fotografía.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../../scripts/lib/browser.mjs";
const juego = process.argv[2] || "wheel", puerto = 4397, base = `http://localhost:${puerto}`, sale = `.tmp-agente/cuatro/fiesta8/${juego}`;
mkdirSync(sale, { recursive: true });
const ESC = juego === "race" ? [["compu", 1, 24, "light"], ["cel", 5, 24, "dark"], ["cel", 1, 24, "dark"], ["compu", 5, 24, "dark"]] : [["cel", 5, 24, "dark"], ["compu", 1, 24, "light"]];
const VISTAS = { cel: [390, 844, 2], compu: [1366, 768, 1] };
const srv = spawn("pnpm", ["exec", "vite", "preview", "--port", String(puerto), "--strictPort"], { shell: true, stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break; } catch { /* todavía no */ } await sleep(1000); }
const reloj = (nw) => `(() => {
  const RAF = window.requestAnimationFrame.bind(window), cbs = new Map(); let v = 0, id = 0, saltar = false;
  const F = window.__f = { fase: "antes", meta: null, lista: false, c0: null, g: null, mom: [], log: [], err: [] };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => v;
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, o) { if (o && o.failIfMajorPerformanceCaveat) o = Object.assign({}, o, { failIfMajorPerformanceCaveat: false }); return gc.call(this, t, o); };
  for (const P of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (P) for (const k of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) { const f = P.prototype[k]; if (f) P.prototype[k] = function () { if (!saltar) return f.apply(this, arguments); }; }
  document.addEventListener("tinkazo:show", (e) => { const m = e.detail.momento; F.mom.push([Math.round(v), m, e.detail.nombres || null]); if (m === "corre" && F.c0 === null) F.c0 = v; if (m === "golpe" && F.g === null) F.g = v; });
  const COSAS = ['Bici','Termo','Polera','Laptop','Pizza','Taza','Lentes','Guitarra','Pelota','Mochila','Reloj','Libro','Lapicera'], premio = ${nw} > 1 && ${nw} < 9 ? COSAS.slice(0, ${nw}).map((c, i) => (i + 1) + '.º premio: ' + c).join(', ') : 'Bici';
  addEventListener("DOMContentLoaded", () => { const q = setInterval(() => { const i = document.getElementById("prize"); if (i && !i.disabled) { i.value = premio; i.dispatchEvent(new Event("input", { bubbles: true })); } if (document.querySelector(".game-card") || document.body.dataset.showMomento) clearInterval(q); }, 40); });
  let ult = "";
  const falta = () => { const m = F.meta; if (m === null) return null; if (m[0] === "g") return F.g === null ? 9 : (F.g + m[1] * 1000 - v) / 1000; const n = window.__nino; if (!n || F.c0 === null) return 9; if (F.g !== null) return 0; return (m[0] === "j" ? m[1] : n.duracion * m[1]) - n.t(); };
  const vuelta = () => {
    const f = falta();
    if (f === null || F.lista) { if (F.meta === null && F.c0 === null) { const l = [...cbs.values()]; cbs.clear(); v += 16; for (const cb of l) try { cb(v); } catch (e) { F.err.push(String(e && e.stack).slice(0, 500)); } } RAF(vuelta); return; }
    for (let k = 0; k < 16 && cbs.size; k++) {
      const q = falta(); if (q <= 0.0005) { F.lista = true; break; }
      const n = window.__nino, cerca = F.g === null && n && F.c0 !== null && n.duracion - n.t() < ${juego === "race" ? 4 : 0.4};
      saltar = !F.libre && F.c0 !== null && q > 0.16 && !cerca && !(F.g !== null && v - F.g < 120);
      v += Math.min(F.c0 !== null ? 25 : 16, F.meta[0] === "g" && F.g === null ? 25 : Math.max(1, q * 1000));
      const l = [...cbs.values()]; cbs.clear(); for (const cb of l) try { cb(v); } catch (e) { F.err.push(String(e && e.stack).slice(0, 500)); }
      const tx = (document.getElementById("commentary")?.textContent ?? "").trim(); if (tx !== ult) { ult = tx; F.log.push([n ? +n.t().toFixed(2) : -1, F.g === null ? null : Math.round(v - F.g), tx]); }
      if (!saltar) break;
    }
    if (falta() <= 0.0005) F.lista = true;
    RAF(vuelta);
  };
  RAF(vuelta);
})()`;
const LIBRE = `(() => { const F = window.__f; F.libre = true; F.meta = ["g", 1e6]; F.lista = false; })()`;
const b = await launch({ port: 9797, width: 1366, height: 768, exige3D: false, extra: ["--enable-unsafe-swiftshader"] }), reg = [];
const CUANDO = [...(juego === "race" ? [["11-foto", "d", 0.955], ["12-foto", "d", 0.965], ["13-foto", "d", 0.975]] : [["15-antes", "d", 0.97]]), ["16-antes", "d", 0.988], ["21-g3", "g", 0.35], ["24-g15", "g", 1.5], ["25-g30", "g", 3], ["26-g60", "g", 6.05]];
try { for (const [vista, nw, n, tema] of ESC) {
  const [w, h, dpr] = VISTAS[vista], clave = `${vista}-${nw}g-${n}p-${tema}`, page = await b.open("about:blank"), r = { clave, fotos: [] }, t0 = Date.now(); reg.push(r);
  const foto = async (x) => { try { const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 85 }, 90_000); writeFileSync(`${sale}/${clave}-${x}.jpg`, Buffer.from(data, "base64")); } catch (e) { r.fotos.push([x, String(e.message)]); } };
  const js = (x) => page.eval(x).catch((e) => "ERR " + e.message);
  try {
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: w < 500, screenWidth: w, screenHeight: h });
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: reloj(nw) });
    await page.send("Page.navigate", { url: `${base}/?demo=${juego}&n=${n}&nw=${nw}&juntos=1&lead=9&lang=es&theme=${tema}&motor=3d&calidad=alta&auditar=nino` });
    for (let i = 0; i < 200 && !(await js("document.body.hasAttribute('data-mundo-despues') || !!document.querySelector('.espera, .game-card')")); i++) await sleep(250);
    await sleep(1500); await foto("01-espera");
    const c = await page.waitFor("!!document.querySelector('.game-card')", 60_000); if (c.ok) { await sleep(1700); await foto("02-tarjeta"); }
    let mal = 0;
    for (const [x, tipo, m] of CUANDO) {
      await js(`(() => { const F = window.__f; F.lista = false; F.meta = ["${tipo}", ${m}]; })()`);
      const ok = await page.waitFor("window.__f.lista", 220_000);
      await sleep(250); await foto(x);
      r.fotos.push([x, ok.ok, await js("JSON.stringify([window.__nino && +window.__nino.t().toFixed(2), window.__nino && +window.__nino.duracion.toFixed(2), document.body.dataset.showMomento, !!document.getElementById('tres-canvas')])")]);
      if (!ok.ok && ++mal > 1) break;
    }
    await js(LIBRE);
    const fin = await page.waitFor("!!document.querySelector('.sg.sg-lista')", 60_000); r.lista = fin.ok; r.segLista = await js("(performance.now() - window.__f.g) / 1000"); await sleep(3500); await foto("30-lista");
    r.sg = await js("(document.querySelector('.sg')?.innerText ?? '').slice(0, 900)"); r.botones = await js("JSON.stringify([...document.querySelectorAll('.sg button, .sg a')].filter((e) => e.checkVisibility()).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 50)))");
    r.salio = await js("(() => { const e = document.querySelector('.sg-x'); e?.click(); return !!e; })()"); await js("(() => { window.__f.g = 0; })()"); await sleep(5000); await foto("31-despues");
    r.sigueSg = await js("!!document.querySelector('.sg')");
    Object.assign(r, JSON.parse(await page.eval("JSON.stringify({ mom: window.__f.mom, log: window.__f.log, err: window.__f.err.slice(0, 4) })")));
  } catch (e) { r.error = String(e.message); }
  r.exc = page.exceptions.slice(0, 4); r.consola = (page.consoleErrors ?? []).slice(0, 6); r.seg = Math.round((Date.now() - t0) / 1000);
  console.log(JSON.stringify(r)); writeFileSync(`${sale}/registro.json`, JSON.stringify(reg, null, 1));
  await page.send("Page.close").catch(() => undefined);
} } finally { await b.close().catch(() => undefined); }
process.exit(0);
