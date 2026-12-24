import { spawnSync } from "node:child_process";
let mal = 0;
for (let i = 1; i <= 20; i++) {
  const r = spawnSync("pnpm", ["exec", "vitest", "run", ...process.argv.slice(2)], { encoding: "utf8", maxBuffer: 1 << 28 }), o = r.stdout + r.stderr;
  console.log("VEZ", i, r.status);
  if (r.status && !mal++) console.log(o.slice(o.indexOf("FAIL"), o.indexOf("FAIL") + 2500));
}
console.log("MAL", mal);
