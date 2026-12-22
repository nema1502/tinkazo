// Levanta el sitio armado en :4173 (createServer adentro) y corre cada guion que se le pasa. Uso: node .tmp-agente/con-servidor.mjs "scripts/x.mjs --a" "scripts/y.mjs"
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
const srv = await servirComoVercel({ dist: "dist", vercel: JSON.parse(readFileSync("vercel.json", "utf8")), puerto: 4173, host: "localhost" });
let mal = 0;
for (const orden of process.argv.slice(2)) {
  console.log(`\n##### ${orden}`);
  const codigo = await new Promise((ok) => spawn(process.execPath, orden.split(" "), { stdio: "inherit" }).on("exit", ok));
  console.log(`##### ${orden}: código ${codigo}`); if (codigo) mal = 1;
}
await srv.cerrar(); process.exit(mal);
