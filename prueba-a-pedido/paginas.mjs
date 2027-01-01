import { spawn, spawnSync } from "node:child_process";
const s = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", "4173", "--strictPort"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 6000));
const r = spawnSync(process.execPath, ["scripts/check-paginas.mjs", "--base", "http://localhost:4173"], { stdio: "inherit", timeout: 540_000 });
s.kill();
console.log("paginas salio con " + r.status);
process.exit(r.status ?? 1);
