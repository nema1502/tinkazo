import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { decodeProof } from "../protocol/proof";
import { anclaDe } from "../protocol/verificacion";
import { sorteoReal } from "./paginas/puertas";

/**
 * Mirá un sorteo real tiene que abrir uno real. El enlace vive en `index.html` y lo leen la portada y la puerta de Comprobar. Hasta el
 * 24 de diciembre de 2026 abría uno de Prueba, que se borra cada tanto y se abre con la marca naranja.
 */
it("el sorteo real que se muestra es de la red principal, de un contrato de Tinkazo y con su sello", async () => {
  const enlace = sorteoReal(readFileSync(resolve("index.html"), "utf8"));
  const p = await decodeProof(enlace.slice(enlace.indexOf("#"))), ancla = anclaDe(p);
  expect(p.net).toBe("mainnet");
  if (ancla.tipo !== "oficial") throw new Error(`el sorteo real es ${ancla.tipo}`);
  expect(ancla.contrato.red).toBe("mainnet");
  // Con el código de la transacción del sello se comprueba también cuando el contrato ya no lo guarda.
  expect(p.stx).toMatch(/^[0-9a-f]{64}$/);
});
