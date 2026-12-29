import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("rechaza un commit ajeno a origin/main antes de extraerlo y conserva la referencia", () => {
  const cwd = mkdtempSync(join(tmpdir(), "musica-git-"));
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  try {
    mkdirSync(join(cwd, "scripts"));
    const script = "scripts/music-referencia.mjs";
    copyFileSync(join(import.meta.dirname, "music-referencia.mjs"), join(cwd, script));
    git("init", "-q");
    const commit = () => git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "test", "--allow-empty", "--no-gpg-sign");
    commit();
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    commit();
    const salida = join(cwd, "referencia.json");
    writeFileSync(salida, "anterior");
    const r = spawnSync(process.execPath, [script, "HEAD", "--salida", salida], { cwd, encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stdout).toBe("");
    expect(r.stderr).toBe("el commit HEAD no pertenece a origin/main; actualizá origin/main y comprobá el commit\n");
    expect(readFileSync(salida, "utf8")).toBe("anterior");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
