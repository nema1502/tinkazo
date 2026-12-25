// Sirve el armado y le pasa todo lo demás al auditor. Varias corridas se separan con "--y".
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const P = 4392, base = `http://localhost:${P}`, srv = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", String(P), "--strictPort"], { stdio: "ignore" });
for (let i = 0; i < 100; i++) { try { if ((await fetch(base)).ok) break; } catch { /* todavía */ } await new Promise((r) => setTimeout(r, 200)); }
mkdirSync(".tmp-agente/salida", { recursive: true });
const tandas = process.argv.slice(2).join("\u0000").split("\u0000--y\u0000").map((x) => x.split("\u0000"));
let peor = 0;
for (const t of tandas) {
  const r = spawnSync(process.execPath, ["scripts/audit-comprension.mjs", ...t, "--base", base], { encoding: "utf8", maxBuffer: 1 << 28, timeout: 25 * 60_000 });
  const id = t.join("_").replace(/[^\w.,-]+/g, "-").replace(/.tmp-agente/g, "").slice(0, 90);
  writeFileSync(`.tmp-agente/salida/${id}.txt`, r.stdout + r.stderr); console.log(r.stdout.slice(-6000) + r.stderr.slice(-2000)); peor ||= r.status ?? 1;
}
srv.kill(); process.exit(peor);
