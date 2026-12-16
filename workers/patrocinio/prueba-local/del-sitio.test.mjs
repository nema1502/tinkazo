import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MODULO = pathToFileURL(join(AQUI, "del-sitio.mjs")).href;

/** Corre `codigo` en un Node aparte (sin el cargador de las pruebas), con `importarDelSitio` a mano, y devuelve lo que imprimió. */
function enNode(codigo) {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { importarDelSitio } from ${JSON.stringify(MODULO)};\n${codigo}`], { encoding: "utf8", timeout: 60_000 });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}

describe("los módulos del sitio en TypeScript, desde Node", () => {
  it("nacimiento.ts se importa con sus imports sin extensión, y da comprobarCreacion", () => {
    const r = enNode('const m = await importarDelSitio("src/llave/nacimiento.ts"); console.log(typeof m.comprobarCreacion, typeof m.direccionDeLaLlave);');
    expect(r.salida.trim()).toBe("function function");
    expect(r.codigo).toBe(0);
  });

  it("redes.ts se importa con el JSON que trae sin atributo, y da la fila de la red de prueba", () => {
    const r = enNode('const m = await importarDelSitio("src/llave/redes.ts"); const f = m.REDES_DE_LLAVE.testnet; console.log(f.passphrase, f.verificador, f.codigoCuenta);');
    expect(r.salida.trim()).toBe("Test SDF Network ; September 2015 CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1");
    expect(r.codigo).toBe(0);
  });

  it("solo importa módulos .ts de src/: lo demás lanza sin importar nada", () => {
    for (const ruta of ["workers/patrocinio/src/llave/crear.ts", "src/stellar/deployments.json", "../fuera.ts", "src/../package.json"]) {
      const r = enNode(`try { await importarDelSitio(${JSON.stringify(ruta)}); console.log("importó"); } catch (e) { console.log("lanzó", e.message); }`);
      expect(r.salida, ruta).toMatch(/^lanzó importarDelSitio: /);
    }
  });

  it("fuera de src/ la resolución de Node no cambia: un import relativo sin extensión sigue sin resolverse", () => {
    const r = enNode('await importarDelSitio("src/llave/plazo.ts"); try { await import(new URL("./prueba-local/salidas", ' + JSON.stringify(pathToFileURL(join(AQUI, "..", "x.mjs")).href) + ').href); console.log("resolvió"); } catch (e) { console.log(e.code); }');
    expect(r.salida.trim()).toBe("ERR_MODULE_NOT_FOUND");
  });
});
