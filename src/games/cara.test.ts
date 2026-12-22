// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Group, MeshBasicMaterial, MeshLambertMaterial, Color, Scene } from "three";
import { AMARILLO, CLARO, caraDelShow, mirarElResalte, ponerCaraDelShow, RESALTE, type CaraDelShow } from "./cara";
import { crearLider3D } from "./llamas/carrera-3d-lider";

/** El mundo puede llegar o irse después de que bajaron los juegos: cada show mira de nuevo con qué cara va. */
afterEach(() => {
  delete document.body.dataset.mundo;
  ponerCaraDelShow(null);
  mirarElResalte();
});

describe("la cara del show", () => {
  it("lo que se resalta sigue al mundo desde el show siguiente, también la marca de quien va adelante", () => {
    const elAro = (): number[] => {
      const materiales: MeshBasicMaterial[] = [];
      crearLider3D("aro", {
        escena: new Scene(),
        basura: { add: (x) => (x instanceof MeshBasicMaterial && materiales.push(x), x) },
        duenia: () => ({ raiz: new Group(), mantaMat: new MeshLambertMaterial(), mantaBase: new Color() }),
        tinta: new MeshLambertMaterial(),
      });
      return materiales.map((m) => m.color.getHex());
    };
    expect(RESALTE).toBe(AMARILLO);
    expect(elAro()).toContain(AMARILLO);
    document.body.dataset.mundo = "1";
    // El show que corre no cambia de color en el medio.
    expect(RESALTE).toBe(AMARILLO);
    mirarElResalte();
    expect(RESALTE).toBe(CLARO);
    expect(elAro()).toContain(CLARO);
    expect(elAro()).not.toContain(AMARILLO);
    delete document.body.dataset.mundo;
    mirarElResalte();
    expect(RESALTE).toBe(AMARILLO);
  });

  it("sin el mundo no hay cara nueva, aunque se haya anotado", () => {
    const cara = {} as CaraDelShow;
    ponerCaraDelShow(cara);
    expect(caraDelShow()).toBeNull();
    document.body.dataset.mundo = "1";
    expect(caraDelShow()).toBe(cara);
  });

  it("el estadio mira el resalte al armar cada show, y con horario el mundo no vuelve atrás al largar", () => {
    const estadio = readFileSync("src/games/pixi/stage.ts", "utf8");
    expect(estadio).toMatch(/if \(skipMotion\(\)\) return null;\s+mirarElResalte\(\);/);
    // Las dos maneras de correr, con hora y sin ella, siguen desde lo que ya se movía detrás del título.
    expect(estadio).toContain("loopFn?.(d, t + antes);");
    expect(estadio).toContain("loopFn?.(d / pace, (now - start) / 1000 + antes);");
    // Sin la escena de quien ganó a la vista, el cartel de siempre.
    expect(estadio).toContain("plate.visible = saleElCartel && !enLaEscena;");
    // Y ese cartel se dibuja una vez antes del golpe siempre: la escena puede no abrirse.
    expect(estadio).toMatch(/\n\s+app\.renderer\.generateTexture\(plate\)\.destroy\(true\);/);
  });
});
