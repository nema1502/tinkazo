// La tira de un juego: una foto cada CADA segundos de juego, con el reloj congelado en cada una. Corre en GitHub, sin placa.
// JUEGO=guajojo CASOS=390x844:4,844x390:12 CARPETA=antes CADA=0.3 DESDE=0 HASTA=999 node .tmp-agente/tira.mjs
import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const raiz = process.cwd(), E = process.env, juego = E.JUEGO || "guajojo", cada = Number(E.CADA || 0.3), desde = Number(E.DESDE || 3), hasta = Number(E.HASTA || 999), PUERTO = Number(E.PUERTO || 4461), base = `http://127.0.0.1:${PUERTO}`;
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PUERTO), "--strictPort", "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : process.kill(vite.pid); } catch { /* ya */ } };
process.on("exit", cerrar); setTimeout(() => { console.log("TOPE de 27 minutos"); process.exit(3); }, 1620000).unref();
for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* todavía no */ } await sleep(500); }
const PRE = `(() => { const RAF = window.requestAnimationFrame.bind(window), STEP = 1000 / ${Number(E.PASO || 40)}; let virt = 0, id = 0, meta = ${desde}; const cbs = new Map();
  window.__foto = { lista: false }; window.__sigue = (m) => { meta = m; window.__foto.lista = false; };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => { cbs.delete(x); }; performance.now = () => virt;
  const bombear = () => { const N = window.__nino; if (N && N.duracion > 0 && !window.__foto.lista && N.t() >= meta) window.__foto.lista = true; if (window.__foto.lista) { RAF(bombear); return; }
    if (cbs.size) { const lote = [...cbs.values()]; cbs.clear(); virt += STEP; for (const cb of lote) { try { cb(virt); } catch (e) { console.error(e); } } } RAF(bombear); }; RAF(bombear); })()`;
const b = await launch({ port: Number(E.CDP_PORT || 9861), width: 1440, height: 900, exige3D: false });
let mal = 0;
try {
  for (const caso of (E.CASOS || "390x844:12").split(",")) {
    const [tam, n] = caso.split(":"), [w, h] = tam.split("x").map(Number), cel = Math.min(w, h) < 600, tema = E.TEMA || "dark", dir = join(raiz, ".tmp-agente", E.CARPETA || "antes", `${juego}-${tam}-n${n}${E.SUFIJO || ""}`);
    mkdirSync(dir, { recursive: true });
    const p = await b.open("about:blank"), info = [], t0 = Date.now();
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: cel ? 1.5 : 1, mobile: cel, screenWidth: w, screenHeight: h });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
    const sem = E.SEMILLA || "tira";
    await p.send("Page.navigate", { url: `${base}/?pose=${juego}&motor=3d&calidad=${E.CALIDAD || (cel ? "media" : "alta")}&pace=normal&n=${n}&nw=${E.PREMIOS || 1}&lang=${E.LANG2 || "es"}&theme=${tema}&auditar=nino,3d&semilla=${sem}&ganador=${E.GANADOR || sem}` });
    let meta = desde, k = 0;
    for (;;) {
      const ok = await p.waitFor("window.__foto && window.__foto.lista", 200000);
      if (!ok.ok) { console.log(`${caso}: no llegó a ${meta} s`); mal++; break; }
      await sleep(60);
      const q = JSON.parse(await p.eval("JSON.stringify((() => { const N = window.__nino; if (!N) return null; const v = N.verdad(); return { t: N.t(), dura: N.duracion, paso: v.paso, quedan: v.adelante.quienes.length, calidad: document.getElementById('tres-canvas')?.dataset.calidad ?? null }; })())"));
      if (!q) break;
      const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 82 }, 60000);
      const nom = String(k++).padStart(3, "0") + `-${q.t.toFixed(2)}.jpg`;
      writeFileSync(join(dir, nom), Buffer.from(data, "base64"));
      info.push({ nom, ...q });
      meta += cada;
      if (q.t >= Math.min(hasta, q.dura + 1.5)) break;
      await p.eval(`window.__sigue(${meta})`);
    }
    writeFileSync(join(dir, "info.json"), JSON.stringify({ info, exc: p.exceptions.slice(0, 4), err: p.consoleErrors.slice(0, 4), nombres: await p.eval("window.__pose ?? null").catch(() => null) }, null, 1));
    console.log(`${caso}: ${k} fotos en ${Math.round((Date.now() - t0) / 1000)} s, calidad ${info[0]?.calidad}, excepciones ${p.exceptions.length} ${p.exceptions[0] ?? ""}`);
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { mal++; console.log(String(e && e.stack || e)); } finally { await b.close(); cerrar(); }
process.exit(mal ? 1 : 0);
