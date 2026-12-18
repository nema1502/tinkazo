import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64, deBase64 } from "../logo";
import { LOGO_DE_PRUEBA } from "../logo-guardado";
import { dibujarFoto, type Foto } from "./foto";

/**
 * La foto para compartir con el logo de la comunidad. En Node no hay lienzo: se
 * usa uno de mentira que anota cada llamada, y se compara la foto con logo y la
 * de siempre. La comparación de píxeles de verdad (sin logo, igual a la de
 * antes de existir el logo) se mide en el navegador.
 */

type Registro = string[];

/** Un objeto que acepta cualquier llamada y cualquier propiedad, y devuelve otro igual. */
function cualquiera(): unknown {
  const coso: unknown = new Proxy(function () {}, {
    get: (_t, p) => (p === "width" || p === "height" ? 10 : p === Symbol.toPrimitive ? () => 0 : coso),
    apply: () => coso,
  });
  return coso;
}

function lienzoFalso(registro: Registro, ancho = 0, alto = 0): HTMLCanvasElement {
  const estado: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(estado, {
    get: (t, p) => {
      if (p in t) return t[p];
      if (p === "measureText") return (s: string) => ({ width: 11 * String(s).length });
      return (...a: unknown[]) => {
        registro.push(`${String(p)}(${a.map((x) => (typeof x === "object" && x ? "[obj]" : String(x))).join(",")})`);
        return cualquiera();
      };
    },
    set: (t, p, v) => {
      registro.push(`set ${String(p)}=${String(v)}`);
      t[p] = v;
      return true;
    },
  });
  return { width: ancho, height: alto, getContext: () => ctx, toBlob: (f: (b: Blob | null) => void) => f(null) } as unknown as HTMLCanvasElement;
}

const foto = (extra: Partial<Foto> = {}): Foto => ({
  rotulo: "Sorteo #278 · 21 de octubre de 2026",
  titulo: "Ganó",
  personas: ["María Quispe"],
  lineas: ["Se lleva: Polera", "Entre 120 personas"],
  mas: "y {n} más",
  enlace: "https://tinkazo.app/c/AbCdEfGh#" + "A".repeat(22),
  escanear: "Escaneá para comprobarlo",
  sinQr: "El enlace va en el mensaje",
  ...extra,
});

let registro: Registro;
beforeEach(() => {
  registro = [];
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("document", { createElement: (t: string) => (t === "canvas" ? lienzoFalso(registro) : cualquiera()) });
  vi.stubGlobal("createImageBitmap", async () => ({ width: 128, height: 64, close: () => undefined }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Las llamadas del lienzo de la foto, sin las de los lienzos auxiliares (avatares, QR) de otro orden. */
async function llamadas(f: Foto): Promise<string[]> {
  registro.length = 0;
  await dibujarFoto(f);
  return [...registro];
}

describe("foto con logo", () => {
  it("sin logo no cambia nada: el mismo dibujo con `logo` indefinido o ausente", async () => {
    const base = await llamadas(foto());
    const indefinido = await llamadas(foto({ logo: undefined, hecho: undefined }));
    expect(indefinido).toEqual(base);
    expect(base.length).toBeGreaterThan(50);
  });

  it("un `hecho` suelto, sin logo, no dibuja nada", async () => {
    expect(await llamadas(foto({ hecho: "Hecho con Tinkazo" }))).toEqual(await llamadas(foto()));
  });

  it("con logo la cabecera es suya: sin franja ni marca, el logo y Hecho con Tinkazo, y todo lo demás igual", async () => {
    const base = await llamadas(foto());
    const con = await llamadas(foto({ logo: LOGO_DE_PRUEBA, hecho: "Hecho con Tinkazo" }));
    // La franja de colores y la marca Tinkazo de la cabecera no van: el logo ocupa su lugar.
    expect(base).toContain("set fillStyle=#ff8b3d");
    expect(con).not.toContain("set fillStyle=#ff8b3d");
    expect(base.some((x) => x.startsWith("fillText(Tinka,"))).toBe(true);
    expect(con.some((x) => x.startsWith("fillText(Tinka,"))).toBe(false);
    // Hecho con Tinkazo, en dos renglones, y la imagen del logo.
    const textos = con.filter((x) => x.startsWith("fillText(Hecho con,") || x.startsWith("fillText(Tinkazo,"));
    expect(textos).toHaveLength(2);
    expect(con.some((x) => x.startsWith("drawImage"))).toBe(true);
    // Desde el rótulo, la foto es la misma llamada por llamada: el medio, el QR y el pie no se tocan.
    const desde = (L: string[]): string[] => L.slice(L.findIndex((x) => x.startsWith("set font=700 25px ")));
    expect(desde(base).length).toBeGreaterThan(30);
    expect(desde(con)).toEqual(desde(base));
  });

  it("el logo va arriba a la izquierda, en el lugar de la marca, con la ley de la proporción, y el rótulo más abajo", async () => {
    const con = await llamadas(foto({ logo: LOGO_DE_PRUEBA, hecho: "Hecho con Tinkazo" }));
    // El logo de prueba mide 128 x 64 (2 a 1): 124 por 2 a la -0,3 da 101 de alto y 202 de ancho, desde el margen (84).
    const dibujo = con.find((x) => x.startsWith("drawImage") && x.includes(",0,0,202,101"));
    expect(dibujo).toBeDefined();
    // La placa se gira desde su centro: 84 + 101 = 185, y 34 + 12 + 50,5 = 96,5.
    expect(con).toContain("translate(185,96.5)");
    expect(con).toContain("fillRect(8,8,202,101)");
    // Hecho con Tinkazo, a la derecha, contra el margen (1080 - 84).
    expect(con.find((x) => x.startsWith("fillText(Tinkazo,"))).toContain(",996,");
  });

  it("un logo que el navegador no abre deja la foto de siempre, sin el texto suelto", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("no abre");
    });
    const base = await llamadas(foto());
    // Un logo distinto del de las otras pruebas: la imagen ya abierta de aquel no se vuelve a abrir.
    const bytes = new Uint8Array(deBase64(LOGO_DE_PRUEBA.b) as Uint8Array);
    bytes[bytes.length - 20] = (bytes[bytes.length - 20] ?? 0) ^ 2;
    const roto = await llamadas(foto({ logo: { t: "image/png", b: aBase64(bytes) }, hecho: "Hecho con Tinkazo" }));
    expect(roto).toEqual(base);
  });

  it("un logo que no pasa la validación no se dibuja", async () => {
    const base = await llamadas(foto());
    const malo = await llamadas(foto({ logo: { t: "image/svg+xml" as never, b: "PHN2Zz4=" }, hecho: "Hecho con Tinkazo" }));
    expect(malo).toEqual(base);
  });
});

/**
 * La foto de siempre, llamada por llamada, fijada con la huella de su registro
 * tomada antes de existir el fondo del juego (5 de noviembre de 2026). Sin
 * `fondo`, la foto no puede cambiar ni en una llamada.
 */
describe("foto sin fondo del juego: la de siempre, llamada por llamada", () => {
  const huella = async (f: Foto): Promise<string> => createHash("sha256").update((await llamadas(f)).join("\n")).digest("hex");
  // El logo no va acá: la imagen ya abierta queda en memoria y el registro depende del orden de las pruebas.
  const casos: Array<[string, Foto, string]> = [
    ["un ganador", foto(), "bf47e58965ee7bdd227f4207c8256085016e2ef557f0f9941942ac236d4d1951"],
    ["tres ganadores", foto({ titulo: "Ganaron", personas: ["Ana", "Beto", "Carla"] }), "e173a3fad8f9f48722425d3acd6283bd50bd337ff6794ddec4ba743614ddc1e1"],
    [
      "un evento",
      foto({ personas: undefined, titulo: "Meetup", sub: "2 sorteos", filas: [{ premio: "Polera", ganadores: "Ana" }, { premio: "Libro", ganadores: "Beto y Carla", nota: "Sin sello" }] }),
      "79e8f77325c3d167ddee347d8f51520010917b21ed8512067eb7286562dbd6b0",
    ],
  ];
  it.each(casos)("%s", async (_n, f, esperada) => {
    expect(await huella(f)).toBe(esperada);
    expect(await huella({ ...f, fondo: undefined })).toBe(await huella(f));
  });
});
