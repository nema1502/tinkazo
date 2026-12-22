// La tercera cuenta, sobre los casos, las noches y los eventos al azar.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
if (existsSync("scripts/rehacer-v3.mjs")) {
  const r = spawnSync(process.execPath, ["scripts/rehacer-v3.mjs", "docs/vectors-v3.json", "contracts/raffle-v3/noches", "docs/vectors-v3-azar.jsonl", ...process.argv.slice(2)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
