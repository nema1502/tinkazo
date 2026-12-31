import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { textoDelEnvio } from "./mandar-usdc-textos";
import { textoDelPlan } from "./plan-textos";

/** Los textos que bajan con su ventana (#593) ya no pasan por las pruebas del diccionario: una clave mal escrita se vería tal cual. */
describe.each([["plan", textoDelPlan], ["mandar-usdc", textoDelEnvio]] as const)("los textos de %s", (archivo, texto) => {
  const de = (nombre: string, forma: RegExp): string[] => [...new Set([...readFileSync(join(process.cwd(), "src/ui", nombre), "utf8").matchAll(forma)].map((m) => m[1] ?? ""))];
  const usadas = de(`${archivo}.ts`, /"((?:saldo|acct|plan)[A-Z]\w*)"/g), propias = de(`${archivo}-textos.ts`, /^ {4}(\w+): /gm);
  it("dicen algo en los dos idiomas, y el inglés va en ASCII", () => {
    expect([usadas.length, propias.length].every((n) => n > 10)).toBe(true);
    for (const clave of new Set([...usadas, ...propias])) {
      for (const lengua of ["es", "en"] as const) expect(texto(clave, lengua), `${clave}, ${lengua}`).not.toBe(clave);
      // Las tres rayitas de esperar son de los textos de siempre.
      if (propias.includes(clave)) expect(texto(clave, "en").replaceAll("…", "..."), clave).toMatch(/^[\x20-\x7e]+$/);
      if (propias.includes(clave)) expect(texto(clave, "es") + texto(clave, "en"), clave).not.toMatch(/[;«»—·→]/u);
    }
  });
});
