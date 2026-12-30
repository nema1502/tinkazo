/**
 * Los tipos que viajan con el paquete: solo los de la parte pública. Salen del mismo código, y se comprueba que no nombren nada de
 * adentro, que quien instala el paquete no tiene.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const temporal = mkdtempSync(join(aqui, "dist", "tipos-"));
const publicos = ["offline", "index", "tinkazo", "errors", "people", "signers", "types"];
try {
  const tsc = join(dirname(createRequire(import.meta.url).resolve("typescript/package.json")), "bin", "tsc");
  execFileSync(process.execPath, [tsc, "-p", aqui, "--noEmit", "false", "--declaration", "--emitDeclarationOnly", "--stripInternal", "--rootDir", join(aqui, "..", ".."), "--outDir", temporal], { stdio: "inherit" });
  for (const nombre of publicos) cpSync(join(temporal, "packages", "sdk", "src", `${nombre}.d.ts`), join(aqui, "dist", `${nombre}.d.ts`));
} finally {
  rmSync(temporal, { recursive: true, force: true });
}
for (const nombre of publicos) {
  const archivo = join(aqui, "dist", `${nombre}.d.ts`);
  const texto = readFileSync(archivo, "utf8");
  const ajenos = [...texto.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).filter((de) => !publicos.includes(de.replace("./", "")));
  if (ajenos.length) throw new Error(`${nombre}.d.ts nombra ${ajenos.join(", ")}, que no viaja con el paquete`);
  // Con extensión, para que lo lea también quien usa la resolución de Node.
  writeFileSync(archivo, texto.replace(/from "\.\/([\w-]+)"/g, 'from "./$1.js"'));
}
