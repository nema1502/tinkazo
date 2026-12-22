import { execSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
for (const p of process.argv.slice(2)) {
  execSync(`pnpm --dir packages/${p} build`, { stdio: "inherit" });
  rmSync(`dist-paquete-${p}`, { recursive: true, force: true });
  cpSync(`packages/${p}/dist`, `dist-paquete-${p}`, { recursive: true });
}
