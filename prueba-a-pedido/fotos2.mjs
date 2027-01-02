// antes: pagina y sala de main. medio: pagina de main con la sala nueva. ahora: todo nuevo.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const VAN = [".tmp-agente/fotos2.spec.ts", ".tmp-agente/sala-antes/workers/sala/src/campana.ts", ".tmp-agente/sala-antes/workers/sala/src/index.ts", ".tmp-agente/sala-antes/workers/sala/src/premio-siete-dias.ts", ".tmp-agente/sala-antes/workers/sala/src/volver.ts", ".tmp-agente/sala-antes/workers/sala/src/personaje.ts"];
mkdirSync(".tmp-agente/f2", { recursive: true });
const correr = (modo, dist) => {
  const r = spawnSync("pnpm", ["exec", "vitest", "run", "--config", ".tmp-agente/fotos2.config.ts"], { shell: true, encoding: "utf8", timeout: 560_000, env: { ...process.env, MODO: modo, DIST: dist } });
  console.log(`\n== ${modo}\n${(r.stdout + r.stderr).split("\n").filter((l) => /RES |Error|✓|×|FAIL|Tests/.test(l)).join("\n")}`);
  if (r.status) console.log((r.stdout + r.stderr).split("\n").slice(-60).join("\n"));
  return r.status ? 1 : 0;
};
let mal = 0;
for (const modo of (process.env.MODOS ?? "antes,medio,ahora").split(",")) {
  if (modo === "antes") {
    const suyas = VAN.slice(1).map((r) => r.replace(".tmp-agente/sala-antes/", ""));
    const nuevas = suyas.map((r) => readFileSync(r));
    VAN.slice(1).forEach((r, i) => cpSync(r, suyas[i]));
    correr(modo, ".tmp-agente/main-dist");
    suyas.forEach((r, i) => writeFileSync(r, nuevas[i]));
  } else mal += correr(modo, modo === "ahora" ? "dist" : ".tmp-agente/main-dist");
}
process.exit(mal);
