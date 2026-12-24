import { spawnSync } from "node:child_process";
const r = spawnSync(process.execPath, ["scripts/entrada-a-imagen.mjs", "--out", ".tmp-agente/entrada", "--solo", "gente"], { stdio: "inherit" });
process.exit(r.status ?? 1);
