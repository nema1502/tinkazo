// Saca cada arreglo y comprueba que alguna prueba cae.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const D = "src/confirmado/", V = D + "ventana.ts", S = D + "seguir.ts", TV = D + "ventana.test.ts", M = [
  ["sin foco ni red", S, '["focus", "online"]) addEvent', "[]) addEvent", TV],
  ["todo sigue igual, y se cierra", V, "mal && !seCierraUnResultado()", "mal", TV],
];
let mal = 0;
for (const [n, f, a, b, t] of M) {
  const s = readFileSync(f, "utf8"), lf = s.replaceAll("\r\n", "\n");
  if (lf.split(a).length !== 2) { console.log("NO ESTA", n); mal++; continue; }
  writeFileSync(f, lf.replace(a, () => b));
  const r = spawnSync("pnpm", ["exec", "vitest", "run", t], { encoding: "utf8", timeout: 120000 });
  writeFileSync(f, s);
  const cae = r.status !== 0; if (!cae) mal++;
  console.log(cae ? "cae  " : "PASA!", n, (r.stdout.replace(/\x1b\[[0-9;]*m/g, "").match(/Tests .*/) ?? ["sin Tests"])[0]);
}
console.log("sin caer:", mal);
