// Fotos de la fiesta con reloj virtual. JUEGOS=sapo,race VISTAS=compu,cel TAUS=0.2,1.3,3.5 N=12 EXTRA=&nw=3
import { spawn, execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const raiz = process.cwd(), salida = join(raiz, ".tmp-agente", process.env.CARPETA || "fiesta"); mkdirSync(salida, { recursive: true });
const PUERTO = Number(process.env.PUERTO || 4441), base = `http://127.0.0.1:${PUERTO}`;
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PUERTO), "--strictPort", "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : process.kill(vite.pid); } catch { /* ya */ } };
process.on("exit", cerrar); setTimeout(() => { console.log("TOPE"); process.exit(3); }, 1500000).unref();
for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* no */ } await sleep(500); }
const T = { compu: [1366, 768, false, 1], cel: [390, 844, true, 2], acostado: [844, 390, true, 2], tele: [1920, 1080, false, 1], grande: [2560, 1440, false, 1], chica: [320, 568, true, 2], baja: [683, 384, false, 2] };
const TAUS = (process.env.TAUS || "3.5").split(",").map((x) => (x[0] === "c" ? x : Number(x))), PASO = Number(process.env.PASO || 110);
const PRELUDIO = `(() => {
  const RAF = requestAnimationFrame.bind(window); let v = 0, id = 0, g = -1, k = 0, c0 = -1; const cbs = new Map(), taus = ${JSON.stringify(TAUS)};
  window.__foto = -1; window.__sigue = () => { window.__foto = -1; k++; }; window.__g = () => g; window.__v = () => v;
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => v;
  document.addEventListener("tinkazo:show", (e) => { (window.__mom ||= []).push([Math.round(v), Math.round(Date.now() % 1e7), e.detail.momento]); if (e.detail.momento === "golpe" && g < 0) g = v; if (e.detail.momento === "corre") c0 = v; });
  const premio = ${JSON.stringify(process.env.PREMIO ?? "Termo")}; addEventListener("DOMContentLoaded", () => { const q = setInterval(() => { const i = document.getElementById("prize"); if (i && !i.disabled) { i.value = premio; i.dispatchEvent(new Event("input", { bubbles: true })); } if (document.querySelector(".game-card") || document.body.dataset.showMomento) clearInterval(q); }, 40); });
  document.addEventListener("animationstart", (e) => { if (/^sg-(al-pie|llega)/.test(e.animationName)) (window.__entra ||= []).push([Math.round(v - g), e.animationName]); }, true);
  const vuelta = () => {
    if (window.__foto < 0 && cbs.size) {
      const lote = [...cbs.values()]; cbs.clear();
      const q = taus[k], meta = typeof q === "string" ? (c0 >= 0 ? c0 + Number(q.slice(1)) * 1000 : Infinity) : g >= 0 && k < taus.length ? g + q * 1000 : Infinity;
      const corre = document.getElementById("tres-canvas") && !document.querySelector(".game-card");
      v = Math.min(meta, v + (g >= 0 ? 60 : corre ? ${PASO} : 16));
      for (const cb of lote) try { cb(v); } catch (e) { (window.__err ||= []).push(String(e && e.stack || e).slice(0, 700)); }
      if (v >= meta) window.__foto = k;
      const lis = [...document.querySelectorAll(".sg-al-pie .sg-tabla li")].map((l) => l.getBoundingClientRect());
      if (g >= 0) for (let i = 0; i < lis.length; i++) for (let j = i + 1; j < lis.length; j++) {
        const a = lis[i], b = lis[j], x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 0 && y > 0) (window.__pisan ||= []).push([Math.round(v - g), i, j, +x.toFixed(1)]);
      }
    }
    RAF(vuelta);
  };
  RAF(vuelta);
})()`;
const b = await launch({ port: Number(process.env.CDP_PORT || 9861), width: 1440, height: 900, exige3D: false }), info = [];
try {
  for (const juego of (process.env.JUEGOS || "sapo").split(",")) for (const vt of (process.env.VISTAS || "compu").split(",")) {
    const [vista, tema = "dark"] = vt.split("-"), [w, h, cel, dpr] = T[vista], p = await b.open("about:blank"), t0 = Date.now();
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: cel, screenWidth: w, screenHeight: h });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: process.env.QUIETO ? "reduce" : "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
    await p.send("Page.navigate", { url: `${base}/?${process.env.POSE ? 'pose' : 'demo'}=${juego === 'race' && process.env.POSE ? '1' : juego}&n=${process.env.N || 12}${process.env.PUBLICO ? (process.env.CALIDAD ? "&calidad=" + process.env.CALIDAD : "") : "&mundo=1&motor=3d&calidad=" + (process.env.CALIDAD || "alta")}&lead=3&lang=${process.env.IDIOMA || "es"}&theme=${tema}${process.env.EXTRA || ""}` });
    for (const [i, tau] of TAUS.entries()) {
      const ok = await p.waitFor(`window.__foto === ${i}`, i ? 60000 : 240000);
      await p.screenshot(join(salida, `${juego}-${vista}-${tema}${process.env.MARCA || ""}-t${String(tau).replace(".", "_")}.png`));
      info.push({ juego, vista, tema, tau, ok: ok.ok, seg: Math.round((Date.now() - t0) / 1000), estado: ok.ok ? "" : await p.eval("JSON.stringify([window.__v(), window.__g(), document.body.dataset.showMomento, !!document.getElementById('tres-canvas'), document.body.innerText.slice(0,200)])") });
      if (!ok.ok) break;
      await p.eval("window.__sigue()");
    }
    info.push({ juego, vista, pisan: await p.eval("JSON.stringify((window.__pisan || []).slice(0, 40))"), entra: await p.eval("JSON.stringify(window.__entra || [])"), dato: await p.eval('JSON.stringify(window.__mom || null)'), url: await p.eval("location.search"), calidad: await p.eval("document.getElementById('tres-canvas')?.dataset.calidad"), enElMundo: await p.eval("!!document.querySelector('.sg-en-el-mundo')"), err: await p.eval('JSON.stringify((window.__err || []).slice(0, 3))'), exc: p.exceptions.slice(0, 4), avisos: (p.logs || p.console || []).slice(-6) });
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { info.push({ error: String(e && e.stack || e) }); }
finally { writeFileSync(join(salida, "informe.json"), JSON.stringify(info, null, 1)); console.log(JSON.stringify(info, null, 1)); await b.close(); cerrar(); }
process.exit(0);
