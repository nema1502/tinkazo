// Las fotos de los juegos para las guías, con un reloj que avanza de a un cuadro y se para en cada momento pedido.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const raiz = process.cwd(), salida = join(raiz, ".tmp-agente", "fotos"); mkdirSync(salida, { recursive: true });
const base = "http://127.0.0.1:4433", MOMENTOS = JSON.parse(process.env.MOMENTOS), n = process.env.PERSONAS || "", dpr = Number(process.env.DPR || 1);
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--port", "4433", "--strictPort", "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : process.kill(vite.pid); } catch { /* ya */ } };
process.on("exit", cerrar); setTimeout(() => { console.log("TOPE"); process.exit(3); }, 1500000).unref();
for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* todavía no */ } await sleep(500); }
const PRELUDIO = `const CONHUD = ${process.env.CONHUD === "1"};(() => {
  const RAF = requestAnimationFrame.bind(window); let v = 0, id = 0, v0 = -1; const cbs = new Map(); window.__foto = { hasta: 1, va: 0 };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => { cbs.delete(x); }; performance.now = () => v;
  const vuelta = () => { const T = window.__tinkazo; if (T && T.hud) T.hud.renderable = CONHUD;
    const st = document.getElementById("stadium"); if (v0 < 0 && st && st.style.display === "block") v0 = v;
    window.__foto.va = v0 < 0 ? 0 : (v - v0) / 1000;
    if (window.__foto.va < window.__foto.hasta && cbs.size) { const lote = [...cbs.values()]; cbs.clear(); v += 1000 / 30; for (const cb of lote) { try { cb(v); } catch (e) { console.error(e); } } }
    RAF(vuelta); }; RAF(vuelta); })()`;
const b = await launch({ port: 9853, width: 1280, height: 720, exige3D: false }), info = [];
try {
  for (const [juego, momentos] of Object.entries(MOMENTOS)) {
    const p = await b.open("about:blank");
    await p.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: dpr, mobile: false });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
    await p.send("Page.navigate", { url: `${base}/?pose=${juego}&motor=3d&calidad=alta&auditar=camara&theme=dark&temporada=ninguna${n ? `&n=${n}` : ""}` });
    await p.waitFor("document.getElementById('tres-canvas')", 60000);
    await p.eval(`(() => { const e = document.createElement("style"); e.textContent = ".st-top, .commentary { visibility: hidden !important; }"; document.head.append(e); return 1; })()`);
    for (const t of momentos) {
      const antes = Date.now();
      await p.eval(`window.__foto.hasta = ${Number(t)}; 1`);
      const ok = await p.waitFor(`window.__foto.va >= ${Number(t)}`, 200000);
      await sleep(300);
      const { data } = await p.send("Page.captureScreenshot", process.env.PNG ? { format: "png" } : { format: "jpeg", quality: 82 });
      writeFileSync(join(salida, `${juego}-${t}.${process.env.PNG ? "png" : "jpg"}`), Buffer.from(data, "base64"));
      console.log(juego, t, ok.ok, `${((Date.now() - antes) / 1000).toFixed(0)} s`);
      if (!ok.ok) break;
    }
    info.push([juego, await p.eval("document.getElementById('stadium')?.dataset.motor ?? ''"), p.exceptions.slice(0, 2)]);
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { info.push(String((e && e.stack) || e)); }
finally { console.log(JSON.stringify(info)); await b.close(); cerrar(); }
process.exit(0);
