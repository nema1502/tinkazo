// Levanta .tmp-agente/dist-h y corre los auditores que se le pidan, uno atrás del otro, con tope cada uno.
import { spawn, spawnSync, execSync } from "node:child_process";
import { openSync } from "node:fs";
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", process.env.DIST || ".tmp-agente/dist-h", "--port", "4491", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
const cerrar = () => { try { execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }); } catch { /* ya */ } };
process.on("exit", cerrar);
for (let i = 0; i < 60; i++) { try { if ((await fetch("http://127.0.0.1:4491/")).ok) break; } catch { /* todavía no */ } await new Promise((r) => setTimeout(r, 500)); }
for (const linea of process.env.AUDS.split(";")) {
  const [nombre, ...args] = linea.trim().split(/\s+/), sale = openSync(`.tmp-agente/aud-${nombre}${args.includes("--nw") ? "-nw" : ""}.log`, "w");
  const r = spawnSync(process.execPath, [`scripts/${nombre}.mjs`, ...args, "--base", "http://127.0.0.1:4491"], { stdio: ["ignore", sale, sale], timeout: 2400000, env: { ...process.env, CDP_PORT: "9869" } });
  console.log(nombre, args.join(" "), "salió con", r.status, r.error ? String(r.error) : "");
}
cerrar(); process.exit(0);
