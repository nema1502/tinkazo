// Prueba la comparación de scripts/comprobar-v3.mjs, sin armar el contrato: eso lo corre la integración continua.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { comparar, comprobar } from "./comprobar-v3.mjs";
import { HUELLA_DEL_V3 } from "./lib/huella-v3.mjs";
import { huellaDe } from "./lib/prevuelo.mjs";

const carpeta = mkdtempSync(join(tmpdir(), "comprobar-v3-"));
afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

const BUENO = Buffer.from("\0asm el que se despliega");
const OTRO = Buffer.from("\0asm el que se despliega.");
const ruta = (nombre, bytes) => {
  const r = join(carpeta, nombre);
  writeFileSync(r, bytes);
  return r;
};
/** Corre algo que cuenta lo que hace, y devuelve lo que contestó y lo que dijo. */
function oyendo(hacer) {
  const dicho = [];
  const quejas = [];
  return { contesta: hacer({ decir: (t) => dicho.push(t), quejarse: (t) => quejas.push(t) }), dicho, quejas };
}

describe("comprobar-v3", () => {
  it("un .wasm distinto del que se despliega no pasa, y dice su tamaño y su huella", () => {
    // Contra la huella escrita en el repositorio, sin cambiarla.
    const { contesta, dicho } = oyendo((o) => comparar("el del release", OTRO, o));
    expect(contesta).toBe(false);
    expect(dicho).toEqual([`mal  el del release: ${OTRO.length} bytes, sha256 ${huellaDe(OTRO)}`]);
    expect(huellaDe(OTRO)).not.toBe(HUELLA_DEL_V3);
  });

  it("con la misma huella pasa, y un byte de más ya no", () => {
    const { contesta } = oyendo((o) => [BUENO, OTRO].map((b) => comparar("x", b, { ...o, huella: huellaDe(BUENO) })));
    expect(contesta).toEqual([true, false]);
  });

  it.each([
    ["solo el rearmado, igual", BUENO, null, 0],
    ["el rearmado y el que se dio, iguales", BUENO, BUENO, 0],
    ["el que se dio es otro", BUENO, OTRO, 1],
    ["el rearmado es otro", OTRO, BUENO, 1],
    ["el rearmado es otro y no se dio ninguno", OTRO, null, 1],
  ])("%s: sale con %4$s", (_, armado, dado, codigo) => {
    const r = oyendo((o) => comprobar(dado && ruta("dado.wasm", dado), { ...o, arma: () => armado, huella: huellaDe(BUENO) }));
    expect(r.contesta).toBe(codigo);
    expect(r.quejas).toHaveLength(codigo);
    expect(r.dicho).toHaveLength(dado ? 3 : 2);
  });
});
