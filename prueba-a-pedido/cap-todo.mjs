// Corre el guion con lo nuevo y despues con lo de antes (git show de la base), y deja las fotos de los dos.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const BASE = "811e05ffb6a4";
const TOCADOS = ["src/juntos/mundo/pantalla.ts", "src/juntos/mundo/pantalla.css", "src/juntos/invitar.css", "src/campana/comprobar-panel.css", "src/sitio/comprobar.css", "src/sitio/piezas.css", "src/sitio/lectura.css", "src/blog/cara-nueva.css", "src/pagina.ts", "src/games/temporada.ts", "src/campana/adentro.ts", "src/campana/textos.ts"];
const solo = process.env.SOLO ? ["--solo", process.env.SOLO] : [];
mkdirSync(".tmp-agente/fotos", { recursive: true });
const correr = (cual) => {
  const r = spawnSync("node", ["scripts/probar-se-toca.mjs", ...solo, ...(process.env.FOTOS === "0" ? [] : ["--out", `.tmp-agente/fotos/${cual}`])], { encoding: "utf8", timeout: 900_000, maxBuffer: 1e8 });
  writeFileSync(`.tmp-agente/informe-${cual}.txt`, `${r.stdout}\n${r.stderr}\ncodigo ${r.status}`);
  console.log(`=== ${cual} ===\n${r.stdout}\n${r.stderr.slice(-3000)}\ncodigo ${r.status}`);
};
const base = execFileSync("git", ["log", "--format=%H", "-400"], { encoding: "utf8" }).split("\n").find((h) => h.startsWith(BASE.slice(0, 10)));
correr("despues");
if (process.env.ANTES !== "0") {
  if (!base) { console.log("no esta la base"); process.exit(3); }
  const nuevo = TOCADOS.map((f) => [f, readFileSync(f)]);
  for (const f of TOCADOS) writeFileSync(f, execFileSync("git", ["show", `${base}:${f}`]));
  correr("antes");
  for (const [f, c] of nuevo) writeFileSync(f, c);
}
