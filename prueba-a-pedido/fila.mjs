// La fila de botones del resultado con Ver el video, en muchas pantallas: corre cap-video hasta la foto del resultado.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
// Una copia que termina en el resultado, y mide quién se sale.
let s = readFileSync(".tmp-agente/cap-video.mjs", "utf8").replaceAll("\r\n", "\n");
const corte = 'await sleep(900); await foto("1-gano"); await medir("1-gano");';
if (!s.includes(corte)) throw new Error("cambio cap-video");
s = s.replace(corte, corte + ` console.log("  fila:", await p.eval("JSON.stringify([...document.querySelectorAll('.sg-abajo button, .sg-abajo summary')].filter((e) => e.checkVisibility() && !e.closest('#mas-resultado .row')).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.trim().slice(0, 18), Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), e.scrollWidth > e.clientWidth + 1 ? 'CORTADO' : ''].join(' '); }))"), "de", w, "x", h); await p.send("Page.close"); continue;`);
s = s.replace(`"document.querySelector('.sg #btn-video')", 20_000`, `E("SIN_BOTON", "") ? "document.querySelector('.sg #btn-proof')" : "document.querySelector('.sg #btn-video')", 20_000`);
s = s.replace("const T = {", "const T = { ipad: [1024, 768, true, 1], ipadpro: [1366, 1024, false, 1], mini: [480, 320, true, 2], cuatro: [342, 170, false, 2],");
writeFileSync(".tmp-agente/cap-fila.mjs", s);
let mal = 0;
const VAN = [
  ["uno", { PREMIOS: "Termo", VISTAS: "acostado,zoom,z200,bajo,mini,ipad,ipadpro,compu,cel,chico" }],
  ["uno-en", { PREMIOS: "Termo", LANGS: "en", VISTAS: "acostado,zoom,bajo,mini,ipad,cel" }],
  ["tres", { PREMIOS: "Termo,Polera,Gorra", VISTAS: "acostado,zoom,bajo,ipad,cel,chico" }],
  ["dos-personas", { PREMIOS: "Termo", N: "2", VISTAS: "cel,chico,acostado,bajo" }],
  ["tres-personas", { PREMIOS: "Termo,Polera", N: "3", VISTAS: "cel,chico,acostado" }],
];
for (const [cual, e] of VAN) {
  if (process.env.SOLO && !process.env.SOLO.split(",").includes(cual)) continue;
  const r = spawnSync("node", [".tmp-agente/cap-fila.mjs"], { encoding: "utf8", timeout: 900_000, env: { ...process.env, CARPETA: `fila/${process.env.COMO ?? "ahora"}`, X: `-${cual}`, BURBUJA: "", ...e } });
  console.log(`=== ${cual}\n${r.stdout}${(r.stderr ?? "").slice(-800)}`);
  if (r.status) mal++;
}
process.exit(mal ? 1 : 0);
