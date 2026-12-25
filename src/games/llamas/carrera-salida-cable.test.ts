import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Lo que la carrera conecta de `carrera-salida.ts`. La escena entera necesita una placa de video: acá se lee el código, y lo que hace cada pieza se
 * prueba en `carrera-salida.test.ts` y `carrera-salida-vista.test.ts`.
 */
const carrera = readFileSync(new URL("./carrera.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("quien se queda, conectado en la carrera", () => {
  it("las caras que van en el aire quedan encima de la tarjeta de nombres", () => {
    expect(carrera).toContain("crearSalidas(hud, vuelan, ventanas,");
    expect(carrera).toContain("hud.addChild(cartel, vuelan);");
  });

  it("sin 3D la cámara del grupo le hace lugar a la cara grande, y se vuelve a medir cada vez que cambia el motor", () => {
    expect(carrera).toMatch(/const g = tres \|\| !ventanas\.length \? \{ x: camX\(t\), y: P\.h \/ 2, z: 1 \} : vistaConMedallon\(/);
    expect(carrera).toContain("plano: !tres,");
    // Los nombres de la pista tampoco suben hasta ella.
    expect(carrera).toContain("pisoDeFichas(), techoPorLaCara()))");
    expect(carrera).toContain("tres = vista3D();\n      medirSalidas();");
    expect(carrera).toContain("S.focoDel2D();\n      medirSalidas();");
  });

  it("la caja del relator cede cuando dice que se queda otra persona, y nunca con quien ganó en pantalla", () => {
    expect(carrera).toContain("cederLaCaja(cede || (!k.coronado && ajenas.some((x) => k.t >= x.desde && k.t < x.hasta)))");
    expect(carrera).toContain("crearEscena(k, plan.datos, navidad, fabrica3d, plan.guion, edicion)");
  });

  it("la cinta se acorta en su hora, y quien pidió menos movimiento no ve rebotes", () => {
    expect(carrera).toContain("if (Math.abs(finDeLaCinta(t) - hudG.cinta.x1) > 0.25) pintarCinta();");
    expect(carrera).toContain("quieto: motionReduced(),");
  });
});
