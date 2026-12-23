// Un auditor contra el armado de esta copia: node auditor.mjs <guion> <argumentos...>
import { spawn } from "node:child_process"; import { join } from "node:path";
const [guion, ...args] = process.argv.slice(2), P = process.env.PUERTO || "4441";
const vite = spawn(process.execPath, [join(process.cwd(), "node_modules/vite/bin/vite.js"), "preview", "--port", P, "--strictPort"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 5000));
let cod = 0;
for (const j of (process.env.JUEGOS || "todos").split(",")) { console.log("### " + guion + " " + j); cod |= await new Promise((r) => spawn(process.execPath, [join("scripts", guion), j, "--base", `http://localhost:${P}`, ...args], { stdio: "inherit" }).on("exit", (c) => r(c ?? 1))); console.log("### codigo " + cod); }
vite.kill(); process.exit(cod);
