// Los seis que se miden en la página: arma, sirve y mide.
import { spawn } from "node:child_process"; import { mkdirSync } from "node:fs";
const raiz = process.cwd(); mkdirSync(".tmp-agente/sorpresa", { recursive: true });
const v = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", "4481", "--strictPort", "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
for (let i = 0; i < 120; i++) { try { if ((await fetch("http://127.0.0.1:4481/")).ok) break; } catch { /* todavía no */ } await new Promise((r) => setTimeout(r, 500)); }
const h = spawn(process.execPath, ["scripts/" + ["medir", "sorpresa.mjs"].join("-"), ...process.argv.slice(2), "--base", "http://127.0.0.1:4481", "--json", ".tmp-agente/sorpresa/m.json"], { stdio: "inherit" });
h.on("exit", (c) => { v.kill(); process.exit(c === 1 ? 0 : (c ?? 2)); });
setTimeout(() => { h.kill(); v.kill(); process.exit(4); }, 1500000).unref();
