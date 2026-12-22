import { spawnSync } from "node:child_process";
const F = ["src/sala/premio-en-camino.test.ts", "src/sala/pago-apartado.test.ts", "src/ui/campana-premio-en-camino.test.ts", "src/ui/cobro.test.ts", "src/ui/mandar-usdc-sala.test.ts", "src/sala/campana-premios.test.ts", "src/ui/campana-sala-premios.test.ts"];
let mal = 0;
for (const f of F) {
  let bien = 0;
  for (let i = 0; i < 10; i++) {
    const r = spawnSync("pnpm", ["exec", "vitest", "run", f], { encoding: "utf8" });
    if (r.status === 0) bien++;
    else { mal++; console.log(r.stdout.slice(-2500)); }
  }
  console.log(`${f}: ${bien} de 10`);
}
process.exit(mal ? 1 : 0);
