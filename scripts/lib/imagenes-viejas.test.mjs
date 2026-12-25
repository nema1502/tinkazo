import { existsSync, readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";
import { ELEGIDAS, TOPES } from "./fotos-del-sitio.mjs";
import { CARPETAS, JUEGOS, coincide, comoRehacerlas, imagenesViejas, juegoDeImagen } from "./imagenes-viejas.mjs";

describe("juegoDeImagen", () => {
  it("reconoce las de juegos.html, la portada y el selector, claras y oscuras", () => {
    expect(juegoDeImagen("public/juegos/race.webp")).toBe("race");
    expect(juegoDeImagen("public/juegos/race-light.webp")).toBe("race");
    expect(juegoDeImagen("public/juegos/portada/wheel-light.webp")).toBe("wheel");
    expect(juegoDeImagen("public/juegos/selector/guajojo.webp")).toBe("guajojo");
  });
  it("reconoce las chicas de la portada, de 360", () => {
    expect(juegoDeImagen("public/juegos/portada/race-360.webp")).toBe("race");
    expect(juegoDeImagen("public/juegos/portada/wheel-360-light.webp")).toBe("wheel");
  });
  it("reconoce las de la carta, el lugar vacío y las páginas nuevas", () => {
    for (const ruta of ["public/juegos/carta/wheel.webp", "public/juegos/mundo/wheel-light.webp", "src/sitio/mundos/wheel.webp", "src/sitio/mundos/wheel-chica-light.webp", "src/sitio/mundos/wheel-ancho.webp", "src/sitio/mundos/wheel-alto-light.webp", "src/sitio/mundos/wheel-nitida.webp", "src/sitio/mundos/wheel-largada-light.webp", "src/sitio/mundos/wheel-largada-baja-navidad-light.webp", "src/sitio/mundos/wheel-largada-corta.webp", "src/sitio/mundos/wheel-grande-light.webp"]) expect(juegoDeImagen(ruta), ruta).toBe("wheel");
  });
  it("vigila los juegos que la orden de las fotos sabe hacer, ni uno más, y conoce todas las que hace", () => {
    expect(Object.keys(JUEGOS).sort()).toEqual(Object.keys(ELEGIDAS).sort());
    for (const ruta of Object.keys(TOPES)) expect(juegoDeImagen(ruta), ruta).not.toBeNull();
  });
  it("cada juego mira el código de su 3D, que es de donde sale la foto", () => {
    const codigo = readdirSync("src/games/tres").concat(readdirSync("src/games/llamas").map((f) => `../llamas/${f}`));
    for (const [juego, patrones] of Object.entries(JUEGOS)) {
      const suyos = codigo.filter((f) => f.endsWith(juego === "race" ? "carrera-3d.ts" : `${juego}-3d.ts`)).map((f) => posix.join("src/games/tres", f));
      expect(suyos, juego).toHaveLength(1);
      expect(coincide(suyos[0], patrones), juego).toBe(true);
      expect(coincide("src/games/tres/gente/gente.ts", patrones), juego).toBe(true);
    }
  });
  it("ignora los juegos que ya no están en el selector", () => {
    expect(juegoDeImagen("public/juegos/luz.webp")).toBeNull();
    expect(juegoDeImagen("public/juegos/otro/race.webp")).toBeNull();
  });
});

describe("coincide", () => {
  it("compara por prefijo con *, exacto sin él", () => {
    expect(coincide("src/games/pixi/sapo.ts", ["src/games/pixi/sapo*"])).toBe(true);
    expect(coincide("src/games/pixi/sapo-plan.ts", ["src/games/pixi/sapo*"])).toBe(true);
    expect(coincide("src/games/race.ts", ["src/games/race.ts"])).toBe(true);
    expect(coincide("src/games/race.tsx", ["src/games/race.ts"])).toBe(false);
  });
});

describe("imagenesViejas", () => {
  const img = (ruta, t) => ({ ruta, t });
  it("avisa de las imágenes anteriores al último cambio del código del juego", () => {
    const r = imagenesViejas(
      [img("public/juegos/sapo.webp", 100), img("public/juegos/sapo-light.webp", 300), img("public/juegos/trompo.webp", 100)],
      [{ ruta: "src/games/pixi/sapo.ts", t: 200 }, { ruta: "src/games/pixi/trompo.ts", t: 50 }],
    );
    expect(r).toEqual([{ juego: "sapo", codigo: "src/games/pixi/sapo.ts", imagenes: ["public/juegos/sapo.webp"] }]);
  });
  it("las pruebas no cuentan como cambio del juego", () => {
    expect(imagenesViejas([img("public/juegos/sapo.webp", 100)], [{ ruta: "src/games/pixi/sapo-plan.test.ts", t: 900 }])).toEqual([]);
  });
  it("el kit mueve a los juegos que se arman sobre él y a los demás no", () => {
    const r = imagenesViejas(
      [img("public/juegos/guajojo.webp", 100), img("public/juegos/sapo.webp", 100)],
      [{ ruta: "src/games/pixi/kit/nombres.ts", t: 500 }],
    );
    expect(r.map((x) => x.juego)).toEqual(["guajojo"]);
  });
  it("cómo empieza un juego y dónde van sus figuras mueven solo las fotos de su largada", () => {
    const todas = [img("src/sitio/mundos/race.webp", 100), img("src/sitio/mundos/race-largada-baja.webp", 100), img("src/sitio/mundos/sapo-largada.webp", 100)];
    expect(imagenesViejas(todas, [{ ruta: "src/games/largadas/carrera.ts", t: 500 }])).toEqual([{ juego: "race", codigo: "src/games/largadas/carrera.ts", imagenes: ["src/sitio/mundos/race-largada-baja.webp"] }]);
    expect(imagenesViejas(todas, [{ ruta: "src/ui/vitrina/cuadro.ts", t: 500 }]).map((x) => x.juego)).toEqual(["race", "sapo"]);
    expect(imagenesViejas(todas, [{ ruta: "src/games/race.ts", t: 500 }]).flatMap((x) => x.imagenes)).toHaveLength(2);
    // De esa carpeta, la suya y las tres que comparten todas. Y el historial que se pide las trae.
    for (const juego of Object.keys(JUEGOS)) expect(readdirSync("src/games/largadas").filter((f) => imagenesViejas([img(`src/sitio/mundos/${juego}-largada.webp`, 1)], [{ ruta: `src/games/largadas/${f}`, t: 2 }]).length), juego).toHaveLength(4);
    for (const c of CARPETAS) expect(existsSync(c), c).toBe(true);
    expect(readFileSync("scripts/check-imagenes.mjs", "utf8")).toContain("...CARPETAS");
  });
  it("cada foto se vuelve a sacar con su orden", () => {
    const viejas = imagenesViejas([img("src/sitio/mundos/race.webp", 100), img("src/sitio/mundos/race-largada.webp", 100), img("src/sitio/mundos/wheel-largada.webp", 100)], [{ ruta: "src/games/race.ts", t: 500 }, { ruta: "src/games/wheel.ts", t: 500 }]);
    const ordenes = comoRehacerlas(viejas);
    expect(ordenes).toHaveLength(2);
    expect(ordenes[0]).toBe("pnpm build && pnpm fotos race");
    // La misma que dice su cabecera, con las mismas banderas.
    expect(ordenes[1]).toMatch(/node scripts\/capturas-largada\.mjs race,wheel$/);
    expect(readFileSync("scripts/capturas-largada.mjs", "utf8")).toContain(ordenes[1].replace(/ race,wheel$/, ""));
    expect(comoRehacerlas([])).toEqual([]);
  });
  it("sin imágenes viejas no devuelve nada", () => {
    expect(imagenesViejas([img("public/juegos/wheel.webp", 900)], [{ ruta: "src/games/wheel.ts", t: 10 }])).toEqual([]);
  });
});
