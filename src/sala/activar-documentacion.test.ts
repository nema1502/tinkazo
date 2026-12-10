import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (ruta: string): string => readFileSync(new URL(ruta, import.meta.url), "utf8").replace(/\s+/gu, " ");

/** La salida manual de una campaña de cuentas pagada que la sala no abre, escrita donde opera quien la resuelve. */
describe("la salida manual de una campaña de cuentas", () => {
  for (const [nombre, texto] of [
    ["el README de la sala", leer("../../workers/sala/README.md")],
    ["la hoja de operación", leer("../../docs/operacion.md")],
  ] as const) {
    it(`${nombre} dice cómo se devuelve o se firma, también una activada antes de la columna de cuentas y sin texto`, () => {
      expect(texto).toContain("Un pago que no abre se devuelve entero a la cuenta que pagó");
      expect(texto).toContain("o la campaña se firma a mano con la llave de siempre");
      expect(texto).toContain("Si la nota es anterior a la columna `cuentas` y no hay texto en `campanas_de_cuenta`");
      expect(texto).toContain("`formaDeLaNota` devuelve null y la sala contesta `409`: ese caso va a mano");
    });

    it(`${nombre} pide resolver antes de desplegar los pagos pendientes de los últimos 30 días`, () => {
      expect(texto).toContain(
        "Antes de desplegar, se listan los eventos de campañas de cuentas pendientes con un pago a la cuenta de Tinkazo " +
          "en los últimos 30 días y sin la nota tomada como de cuentas, y a cada uno se le devuelve el total o se le firma a mano",
      );
    });
  }

  it("el despliegue presenta el corte solo como dato histórico y su aviso como informativo", () => {
    const operacion = leer("../../docs/operacion.md");
    expect(operacion).toContain("El corte guardado ya no decide qué campañas se activan");
    expect(operacion).toContain("el aviso `corte-cuentas-descartado` es solo informativo");
    expect(operacion).not.toContain("Se despliega con la hora del despliegue como corte");
  });
});

describe("los comentarios no prometen reactivar lo que va a mano", () => {
  // Los prefijos `//` y `*` de los comentarios no son parte de la frase que se comprueba.
  const leerComentarios = (ruta: string): string =>
    readFileSync(new URL(ruta, import.meta.url), "utf8").replace(/^\s*(?:\/\/|\*)\s?/gmu, "").replace(/\s+/gu, " ");

  it("el 409 del panel incluye la campaña antigua sin texto guardado", () => {
    const panel = leerComentarios("../../src/ui/campana-sala.ts");
    expect(panel).toContain("una activada antes de la columna `cuentas` y sin texto en `campanas_de_cuenta`");
  });

  it("la regla compartida distingue la que figura como activada de cuentas del resto", () => {
    const reglas = leerComentarios("../../src/campana/reglas-de-activar.ts");
    expect(reglas).toContain("La que ya figura como activada de cuentas sigue como está y el resto va a mano");
  });
});
