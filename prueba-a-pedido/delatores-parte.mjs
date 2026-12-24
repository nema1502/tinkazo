// Solo en Actions: una parte de las semillas del auditor de delatores, con las trazas guardadas para juntarlas despues.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
if (!process.env.GITHUB_ACTIONS) { console.log("solo en Actions"); process.exit(2); }
const [juego, porParte] = [process.argv[2], Number(process.argv[3])], parte = Number(process.env.PARTE || 1), desde = (parte - 1) * porParte + 1;
let s = readFileSync("scripts/audit-delatores.mjs", "utf8");
const cambia = (a, b) => { if (s.split(a).length !== 2) throw new Error("no calza: " + a); s = s.replace(a, () => b); };
cambia("let proxima = 1;", `let proxima = ${desde};`);
cambia("for (let i = 1; i <= N; i++) {\n    while", `for (let i = ${desde}; i <= N; i++) {\n    while`);
cambia("&auditar=marcas", "&calidad=baja&auditar=marcas");
writeFileSync("scripts/audit-delatores-parte.mjs", s);
let g = readFileSync("scripts/lib/delatores-grabador.mjs", "utf8"); if (g.split("lasCapas()[4]").length !== 2) throw new Error("grabador"); writeFileSync("scripts/lib/delatores-grabador.mjs", g.replace("lasCapas()[4]", "lasCapas()[5]"));
const dir = `.tmp-agente/trz-${juego}`; mkdirSync(dir, { recursive: true });
const v = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", "4471", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 6000));
const r = spawnSync(process.execPath, ["scripts/audit-delatores-parte.mjs", juego, "--semillas", String(desde + porParte - 1), "--trazas", dir, "--paralelo", "4", "--base", "http://127.0.0.1:4471"], { stdio: "inherit", timeout: 45 * 60000, env: { ...process.env, CDP_PORT: "9871" } });
console.log("parte", parte, "termino", r.status, r.signal); v.kill(); process.exit(0);
