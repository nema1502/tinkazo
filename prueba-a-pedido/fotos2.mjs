// antes: pagina y sala de main. medio: pagina de main con la sala nueva. ahora: todo nuevo.
import { cpSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
mkdirSync(".tmp-agente/f2", { recursive: true });
const correr = (modo, dist) => {
  const r = spawnSync("pnpm", ["exec", "vitest", "run", "--config", ".tmp-agente/fotos2.config.ts"], { shell: true, encoding: "utf8", timeout: 560_000, env: { ...process.env, MODO: modo, DIST: dist } });
  console.log(`\n== ${modo}\n${(r.stdout + r.stderr).split("\n").filter((l) => /RES |Error|✓|×|FAIL|Tests/.test(l)).join("\n")}`);
  return r.status ? 1 : 0;
};
let mal = 0;
for (const modo of (process.env.MODOS ?? "antes,medio,ahora").split(",")) {
  if (modo === "antes") {
    renameSync("workers/sala/src", "workers/sala/src-nueva");
    cpSync(".tmp-agente/sala-antes/workers/sala/src", "workers/sala/src", { recursive: true });
    correr(modo, ".tmp-agente/main-dist");
    rmSync("workers/sala/src", { recursive: true, force: true });
    renameSync("workers/sala/src-nueva", "workers/sala/src");
  } else mal += correr(modo, modo === "ahora" ? "dist" : ".tmp-agente/main-dist");
}
process.exit(mal);
