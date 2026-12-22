#!/usr/bin/env node
/**
 * La prueba de peso de la página del celular (participar.html).
 *
 * La abren 150 celulares con datos: lo que se le suma tiene tope, y se corre en cada cambio de esa página. Mide sobre
 * `dist/` el código comprimido y sale con 1 si algo pasa su tope (los números y su razón, en scripts/lib/peso-participar.mjs)
 * o si las pantallas de después del sorteo dejaron de bajar en su propio trozo. También falla si esta página o la herramienta
 * (index.html) bajan el SDK de Stellar al abrir. Lo demás que se baja con `import()` no cuenta:
 * se baja solo cuando hace falta.
 *
 * Uso:
 *   node scripts/peso-participar.mjs               mide el dist/ que ya hay
 *   node scripts/peso-participar.mjs --construir   construye el sitio sin la cara nueva y con ella, y mide los dos
 *   node scripts/peso-participar.mjs --dist carpeta
 *   node scripts/peso-participar.mjs --dist carpeta --cara-nueva   además exige que haya salido con VITE_ANOTARSE_NUEVO=1
 *   pnpm check:peso-participar
 */
import { spawnSync } from "node:child_process";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { excesos, informe, medir } from "./lib/peso-participar.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const i = args.indexOf("--dist");
const dist = resolve(raiz, i >= 0 && args[i + 1] ? args[i + 1] : "dist");

/** Qué se mide: la carpeta pedida o, con --construir, las dos caras de la página, que tienen los mismos topes. */
let armados = [{ carpeta: dist, conLaCara: args.includes("--cara-nueva") }];

if (args.includes("--construir")) {
  armados = [{ carpeta: resolve(raiz, "dist"), conLaCara: false }, { carpeta: resolve(raiz, "dist-cara-nueva"), conLaCara: true }];
  for (const { carpeta, conLaCara } of armados) {
    const env = { ...process.env, VITE_ANOTARSE_NUEVO: conLaCara ? "1" : "0" };
    const r = spawnSync("pnpm", ["exec", "vite", "build", "--outDir", basename(carpeta)], { cwd: raiz, stdio: "inherit", shell: true, env });
    if (r.status !== 0) {
      console.error("La construcción falló: no hay nada que medir.");
      process.exit(1);
    }
  }
}

try {
  let mal = false;
  for (const { carpeta, conLaCara } of armados) {
    const medida = medir(carpeta, { conLaCara });
    if (armados.length > 1) console.log(conLaCara ? "\nCon la cara nueva\n" : "\nCon la cara de siempre\n");
    console.log(informe(medida));
    mal ||= excesos(medida).length > 0 || medida.problemas.length > 0;
  }
  process.exit(mal ? 1 : 0);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
