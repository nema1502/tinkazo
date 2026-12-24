import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RitmoDeLaVitrina, esBateriaBaja, esCelular, porQueLaImagen, vaQuieta, type AparatoDeLaVitrina } from "./cuando";

/** Cuándo la vitrina muestra el 3D y cuándo queda la imagen (#626). */

const BUENO: AparatoDeLaVitrina = { webgl: true, ahorroDeDatos: false, conexion: "4g", reducido: false, celular: false, nivel: "alta", bateriaBaja: false, motor: null };
const JUEGO = { ofrecido: true, conLargada: true };
const con = (x: Partial<AparatoDeLaVitrina>): ReturnType<typeof porQueLaImagen> => porQueLaImagen({ ...BUENO, ...x }, JUEGO);

describe("cuándo va el 3D en la vitrina", () => {
  it("con un aparato y una conexión buenos, el 3D", () => {
    expect(con({})).toBeNull();
    expect(con({ nivel: "media", conexion: null })).toBeNull();
  });

  it.each([
    ["sin WebGL", { webgl: false }, "aparato"],
    ["con ahorro de datos", { ahorroDeDatos: true }, "aparato"],
    ["con 3g", { conexion: "3g" }, "aparato"],
    ["con 2g", { conexion: "2g" }, "aparato"],
    ["sin placa de video, o donde el show ya tropezó (la calidad mínima)", { nivel: "minima" }, "aparato"],
    ["con movimiento reducido", { reducido: true }, "movimiento"],
    ["con poca batería", { bateriaBaja: true }, "bateria"],
    ["en un celular justo", { celular: true, nivel: "baja" }, "calidad"],
    ["en calidad baja", { nivel: "baja" }, "calidad"],
    ["si los juegos van en 2D", { motor: "clasico" }, "juego"],
  ] as const)("%s queda la imagen", (_, x, porque) => {
    expect(con(x)).toBe(porque);
  });

  it("en un celular que puede va el 3D, con la gente de la lista, armado una vez y quieto", () => {
    expect(con({ celular: true })).toBeNull();
    expect(con({ celular: true, nivel: "media" })).toBeNull();
    expect(vaQuieta({ celular: true, motor: null })).toBe(true);
    expect(vaQuieta({ celular: false, motor: null })).toBe(false);
    // Quien prueba el 3D a propósito lo ve andar.
    expect(vaQuieta({ celular: true, motor: "3d" })).toBe(false);
  });

  it("celular es una pantalla chica que se toca: una compu con la ventana baja o con zoom no lo es, ni una tableta", () => {
    expect(esCelular(true, 412, 785)).toBe(true);
    expect(esCelular(true, 785, 412)).toBe(true);
    expect(esCelular(false, 1093, 480)).toBe(false);
    expect(esCelular(false, 683, 384)).toBe(false);
    expect(esCelular(true, 820, 1180)).toBe(false);
  });

  it("un juego sin su 3D o sin largada se queda con su imagen", () => {
    expect(porQueLaImagen(BUENO, { ofrecido: false, conLargada: true })).toBe("juego");
    expect(porQueLaImagen(BUENO, { ofrecido: true, conLargada: false })).toBe("juego");
  });

  it("con ?motor=3d va igual sin placa o en calidad baja, pero nunca con movimiento reducido ni sin WebGL", () => {
    expect(con({ motor: "3d", nivel: "minima", bateriaBaja: true })).toBeNull();
    expect(con({ motor: "3d", reducido: true })).toBe("movimiento");
    expect(con({ motor: "3d", webgl: false })).toBe("aparato");
  });

  it("la batería es baja con una quinta parte o menos y sin enchufar", () => {
    expect(esBateriaBaja({ level: 0.2, charging: false })).toBe(true);
    expect(esBateriaBaja({ level: 0.2, charging: true })).toBe(false);
    expect(esBateriaBaja({ level: 0.6, charging: false })).toBe(false);
    expect(esBateriaBaja(undefined)).toBe(false);
  });

  it("si anda lento avisa, y a 30 cuadros parejos no", () => {
    const parejo = new RitmoDeLaVitrina();
    for (let i = 0; i < 400; i++) expect(parejo.cuadro(33)).toBe(false);
    const lento = new RitmoDeLaVitrina();
    const avisos = Array.from({ length: 100 }, () => lento.cuadro(90)).filter(Boolean);
    expect(avisos.length).toBeGreaterThan(0);
    // El arranque, que siempre tarda, no cuenta, y después de una pausa se empieza de nuevo.
    const arranca = new RitmoDeLaVitrina();
    for (let i = 0; i < 12; i++) expect(arranca.cuadro(500)).toBe(false);
    for (let i = 0; i < 44; i++) expect(arranca.cuadro(90)).toBe(false);
    arranca.pausa();
    for (let i = 0; i < 50; i++) expect(arranca.cuadro(90)).toBe(false);
  });

  it("la vitrina nunca anota que el 3D no alcanzó ni usa Math.random: lo que pasa acá no le saca el 3D al show", () => {
    const de = (carpeta: string): string[] => readdirSync(join(process.cwd(), carpeta)).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => join(process.cwd(), carpeta, f));
    for (const archivo of [...de("src/ui/vitrina"), ...de("src/games/largadas"), join(process.cwd(), "src/games/tres/caja.ts")]) {
      const codigo = readFileSync(archivo, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      for (const no of ["localStorage", "CLAVE_SIN_3D", "recordarTropiezo", "anotarSalida", "Math.random", "beacon", "winners"]) expect(codigo.includes(no), `${archivo} ${no}`).toBe(false);
    }
  });
});
