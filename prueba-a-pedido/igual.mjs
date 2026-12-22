// Cada juego da lo mismo antes y después del cambio, cuadro por cuadro: arma las dos versiones, corre la escena fija con un reloj a mano y compara.
import { execSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
if (!process.env.GITHUB_ACTIONS) { console.log("solo en GitHub: cambia los archivos"); process.exit(2); }
setTimeout(() => { console.log("TOPE"); process.exit(3); }, 720_000).unref();
const juegos = (process.env.JUEGOS || "race,sapo,trompo,pinata,wheel,guajojo,toborochi,bolillas").split(","), vite = "node_modules/vite/bin/vite.js";
const RELOJ = `(() => { const RAF = requestAnimationFrame.bind(window); let virt = 0, id = 0, visto = false, f = 0; const cbs = new Map(), tk = window.__tk = { h: [], l: [], cerro: false };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => { cbs.delete(x); }; performance.now = () => virt;
  const o = document.createElement("canvas"); o.width = 160; o.height = 90; const g = o.getContext("2d", { willReadFrequently: true }); let dijo = "";
  const una = () => { const st = document.getElementById("stadium"), ve = !!st && st.style.display === "block"; if (ve) visto = true; if (visto && !ve) tk.cerro = true;
    if (cbs.size && !tk.cerro) { const lote = [...cbs.values()]; cbs.clear(); virt += 1000 / 64; for (const c of lote) { try { c(virt); } catch (e) { tk.l.push("ERROR " + e); } }
      if (ve) { f++; if (f === 320 && !window.__entera) document.getElementById("st-skip").click(); const t = document.getElementById("commentary").textContent; if (t !== dijo) { dijo = t; tk.l.push(f + " " + t); }
        const cv = document.getElementById("pixi-canvas"); if (cv && f % 8 === 0) { g.clearRect(0, 0, 160, 90); g.drawImage(cv, 0, 0, 160, 90); const d = g.getImageData(0, 0, 160, 90).data; let a = 2166136261; for (let i = 0; i < d.length; i++) a = Math.imul(a ^ d[i], 16777619); tk.h.push(a >>> 0); } } }
    RAF(una); }; RAF(una); })()`;
execSync(`node ${vite} build --outDir dist-mia`, { stdio: "ignore" });
for (const [f, cambios] of JSON.parse(readFileSync(".tmp-agente/vuelta.txt", "utf8"))) {
  if (!cambios) { rmSync(f); continue; }
  const l = readFileSync(f, "utf8").replace(/\r\n/g, "\n").split("\n");
  for (const [a, b, pone] of cambios.reverse()) l.splice(a, b - a, ...pone);
  writeFileSync(f, l.join("\n"));
}
console.log("sin el cambio: " + !existsSync("src/games/pixi/cartel-de-varios.ts"));
execSync(`node ${vite} build --outDir dist-base`, { stdio: "ignore" });
const servidores = [["mia", 4181], ["base", 4182]].map(([n, p]) => spawn(process.execPath, [vite, "preview", "--outDir", `dist-${n}`, "--port", String(p), "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" }));
await sleep(5000);
const b = await launch({ port: 9871, width: 640, height: 360, exige3D: false });
async function una(puerto, juego, nw) {
  const p = await b.open("about:blank"); await p.send("Page.addScriptToEvaluateOnNewDocument", { source: RELOJ });
  await p.send("Emulation.setDeviceMetricsOverride", { width: 640, height: 360, deviceScaleFactor: 1, mobile: false });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Page.navigate", { url: `http://127.0.0.1:${puerto}/?pose=${juego === "race" ? "1" : juego}&nw=${nw}&motor=2d&theme=dark&pace=normal&calidad=alta` });
  const c = await p.waitFor("window.__tk && window.__tk.cerro", 90_000), r = JSON.parse(await p.eval("JSON.stringify(window.__tk)")); await p.send("Page.close").catch(() => undefined);
  return { ...r, cerro: c.ok };
}
const dif = (p, q) => { const n = Math.max(p.h.length, q.h.length); let k = 0, d = -1; for (let i = 0; i < n; i++) if (p.h[i] !== q.h[i]) { k++; if (d < 0) d = i; } return k ? `${k} de ${n} distintas desde ${d}` : `${n} iguales`; };
for (const nw of (process.env.NW || "1").split(",")) for (const j of juegos) {
  const x = await una(4181, j, nw), y = await una(4182, j, nw), z = await una(4182, j, nw);
  console.log(`${j} con ${nw}: el cambio contra la base: ${dif(x, y)} | la base contra sí misma: ${dif(y, z)} | cierra ${x.cerro} ${y.cerro} | lo que dice ${JSON.stringify(x.l) === JSON.stringify(y.l) ? "igual" : "DISTINTO"}, ${x.l.length} | errores ${x.l.filter((s) => s.startsWith("ERROR")).slice(0, 2)}`);
}
await b.close(); for (const s of servidores) s.kill(); process.exit(0);
