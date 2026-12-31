// Corre auditores contra el sitio armado: node .tmp-agente/aud.mjs "guion args" "guion args"
import { spawn } from "node:child_process"; import { writeFileSync } from "node:fs";
const s = spawn("pnpm", ["exec", "vite", "preview", "--port", "4173", "--strictPort"], { shell: true, stdio: "ignore" });
for (let i = 0; i < 80; i++) { try { if ((await fetch("http://localhost:4173/")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
let mal = 0;
for (const x of process.argv.slice(2)) {
  const [cual, ...a] = x.split(/[ +]/), t = Date.now(); let sale = "";
  const c = await new Promise((r) => { const h = spawn("node", [`scripts/${cual}.mjs`, ...a, "--base", "http://localhost:4173"], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CDP_PORT: String(9400 + Math.floor(Math.random() * 300)) } }); const tope = setTimeout(() => h.kill(), 100 * 60000); h.stdout.on("data", (d) => (sale += d)); h.stderr.on("data", (d) => (sale += d)); h.on("exit", (k) => { clearTimeout(tope); r(k ?? 99); }); });
  writeFileSync(`.tmp-agente/aud-${x.replace(/[^a-z0-9]+/gi, "_").slice(0, 60)}.log`, sale); mal ||= c; console.log(`== ${x}: salió con ${c} en ${Math.round((Date.now() - t) / 1000)} s\n${sale.split("\n").slice(-25).join("\n")}`);
}
s.kill(); process.exit(mal ? 1 : 0);
