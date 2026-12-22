// Cada juego da lo mismo antes y después del cambio, cuadro por cuadro, con un reloj a mano. Primero la versión con el cambio y después sin él.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
import { launch, sleep } from "../scripts/lib/browser.mjs";
if (!process.env.GITHUB_ACTIONS) { console.log("solo en GitHub: cambia los archivos"); process.exit(2); }
setTimeout(() => { console.log("TOPE"); process.exit(3); }, 900_000).unref();
const juegos = (process.env.JUEGOS || "trompo").split(",");
const RELOJ = `(() => { const RAF = requestAnimationFrame.bind(window); let virt = 0, id = 0, visto = false, f = 0; const cbs = new Map(), tk = window.__tk = { h: [], l: [], cerro: false };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => { cbs.delete(x); }; performance.now = () => virt;
  const o = document.createElement("canvas"); o.width = 160; o.height = 90; const g = o.getContext("2d", { willReadFrequently: true }); let dijo = "";
  const una = () => { try { tk.v = (tk.v || 0) + 1; const st = document.getElementById("stadium"), ve = !!st && st.style.display === "block"; if (ve) visto = true; if (visto && !ve) tk.cerro = true; if (!cbs.size && !visto) virt += 1000 / 64;
    if (cbs.size && !tk.cerro) { const lote = [...cbs.values()]; cbs.clear(); virt += 1000 / 64; for (const c of lote) { try { c(virt); } catch (e) { tk.l.push("ERROR " + e); } }
      if (ve) { f++; if (f === 320 && !window.__entera) document.getElementById("st-skip").click(); const t = document.getElementById("commentary").textContent; if (t !== dijo) { dijo = t; tk.l.push(f + " " + t); }
        const cv = document.getElementById("pixi-canvas"); if (cv && f % 8 === 0) { g.clearRect(0, 0, 160, 90); g.drawImage(cv, 0, 0, 160, 90); const d = g.getImageData(0, 0, 160, 90).data; let a = 2166136261; for (let i = 0; i < d.length; i++) a = Math.imul(a ^ d[i], 16777619); tk.h.push(a >>> 0); } } }
    } catch (e) { tk.l.push("ROTO " + e); } setTimeout(una, 0); }; setTimeout(una, 0); })()`;
const servir = async (p) => { const v = await createServer({ server: { port: p, strictPort: true, hmr: false }, logLevel: "error" }); await v.listen(); return v; };
const b = await launch({ port: 9871, width: 640, height: 360, exige3D: false });
async function una(puerto, juego) {
  const p = await b.open("about:blank");
  await p.send("Emulation.setDeviceMetricsOverride", { width: 640, height: 360, deviceScaleFactor: 1, mobile: false });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Page.navigate", { url: `http://localhost:${puerto}/?motor=2d&calidad=alta&lang=es&theme=dark&pace=normal` });
  await p.waitFor("document.readyState === 'complete' && !!document.getElementById('names')", 60_000); await sleep(1500);
  await p.eval(`(async () => { const [{ app }, m, d] = await Promise.all([import("/src/state.ts"), import("/src/games/pixi/index.ts"), import("/src/sample.ts").catch(() => ({}))]);
    const nombres = Array.from({ length: 12 }, (_, i) => ["Ana Paz", "Beto Rojas", "Nora Quispe", "Luz Vargas", "Leo Mamani", "Eva Soliz", "Ivo Choque", "Mia Paz", "Juan Flores", "Rosa Condori", "Paz Aguilar", "Tito Roca"][i]), winners = [3], beacon = { round: 32254977, randomness: "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829", signature: "" };
    app.frozen = { names: nombres, listHash: "", ts: 0, at: "-", prize: "", round: 32254977, numWinners: 1 }; app.drawn = { beacon, winners };
    await m.preloadPixi(${JSON.stringify(juego)}); (0, eval)(${JSON.stringify("RELOJ_AQUI")}); m.playPixi(${JSON.stringify(juego)}, nombres, winners, beacon, () => {}).then((x) => { if (!x) window.__tk.l.push("NO ARRANCO"); }, (e) => window.__tk.l.push("CAYO " + e)); })()`.replace(JSON.stringify("RELOJ_AQUI"), () => JSON.stringify(RELOJ)));
  const c = await p.waitFor("window.__tk && window.__tk.cerro", 100_000), r = JSON.parse(await p.eval("JSON.stringify(window.__tk)")); await p.send("Page.close").catch(() => undefined);
  return { ...r, cerro: c.ok, exc: p.exceptions.slice(0, 2) };
}
const dif = (p, q) => { const n = Math.max(p.h.length, q.h.length); let k = 0, d = -1; for (let i = 0; i < n; i++) if (p.h[i] !== q.h[i]) { k++; if (d < 0) d = i; } return k ? `${k} de ${n} no coinciden desde ${d}` : `${n} iguales`; };
const a = await servir(4391), mias = {}, otras = {};
for (const j of juegos) { mias[j] = await una(4391, j); otras[j] = await una(4391, j); }
await a.close();
for (const [f, cambios] of JSON.parse(readFileSync(".tmp-agente/vuelta.txt", "utf8"))) {
  if (!cambios) { rmSync(f); continue; }
  const l = readFileSync(f, "utf8").replace(/\r\n/g, "\n").split("\n");
  for (const [a, b, pone] of cambios.reverse()) l.splice(a, b - a, ...pone);
  writeFileSync(f, l.join("\n"));
}
console.log("sin el cambio: " + !existsSync("src/games/pixi/cartel-de-varios.ts"));
console.log("sin el cambio: " + !existsSync("src/games/pixi/cartel-de-varios.ts"));
const z = await servir(4392);
for (const j of juegos) { const x = mias[j], y = await una(4392, j);
  console.log(`${j}: con el cambio contra sin él: ${dif(x, y)} | con el cambio contra sí mismo: ${dif(x, otras[j])} | cierra ${x.cerro} ${y.cerro} | relator ${JSON.stringify(x.l) === JSON.stringify(y.l) ? "igual" : "DISTINTO"} (${x.l.length}) ${x.l.filter((s) => /^[A-Z]{4}/.test(s)).slice(0, 2)} ${JSON.stringify(x.exc)}`); }
await b.close(); await z.close(); process.exit(0);
