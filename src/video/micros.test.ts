import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOJA, LOGO_STELLAR, silueta, STELLAR } from "../ui/espera-viva/micro/bus";
import { hacerMicros } from "./micros";
import { conLienzosDePrueba, pincelDePrueba } from "./pincel-de-prueba";
import type { Pincel } from "./tipos";

/** El micro del video: el mismo de la espera, y con su silueta si las imágenes no bajan. */

let llega = true, pedidas: string[] = [], trazos: string[] = [];
const U = 5;
class Imagen {
  src = "";
  readonly naturalWidth = HOJA.ancho * 6;
  async decode(): Promise<void> {
    pedidas.push(this.src);
    if (!llega) throw new Error("sin red");
  }
}
/** Un pincel que anota cada imagen que se pinta, con su lugar, y cada redondel. */
function anotador(): { c: Pincel; imagenes: { de: string; en: number[] }[]; redondeles: number } {
  const suyo = { imagenes: [] as { de: string; en: number[] }[], redondeles: 0 }, base = pincelDePrueba().c;
  const c = new Proxy(base, { get: (o, k) => (k === "drawImage" ? (img: { src?: string }, ...en: number[]) => void suyo.imagenes.push({ de: img.src ?? "capa", en }) : k === "arc" ? () => void suyo.redondeles++ : Reflect.get(o, k)) });
  return Object.assign(suyo, { c });
}

beforeEach(() => {
  [llega, pedidas, trazos] = [true, [], []];
  conLienzosDePrueba();
  vi.stubGlobal("Image", Imagen);
  vi.stubGlobal("Path2D", class { constructor(trazo: string) { trazos.push(trazo); } });
});
afterEach(() => vi.unstubAllGlobals());

describe("el micro del video", () => {
  it("baja una vez cada imagen que hace falta, y solo los colores de los micros que pasan", async () => {
    const m = await hacerMicros(2, "Uyuni", ["polera"], U);
    expect(m.capas).toHaveLength(2);
    expect(pedidas.map((p) => p.split("?")[0]).sort()).toEqual(["/micro/0.webp", "/micro/1.webp", "/micro/comun.webp", STELLAR].sort());
  });

  it("el logo de Stellar va entero, con las medidas de la espera", async () => {
    const m = await hacerMicros(1, "Uyuni", [], U), a = anotador();
    m.stellar(a.c, 100, 40);
    expect(a.imagenes).toEqual([{ de: STELLAR, en: [100 + LOGO_STELLAR.x * U, 40 + LOGO_STELLAR.y * U, LOGO_STELLAR.ancho * U, LOGO_STELLAR.alto * U] }]);
  });

  it("sin red va la silueta de cada micro, con sus ruedas, y nada se cae", async () => {
    llega = false;
    const m = await hacerMicros(2, "Uyuni", ["polera"], U), a = anotador();
    expect(trazos).toEqual([0, 1].flatMap((color) => silueta(color).map(([, trazo]) => trazo)));
    m.stellar(a.c, 0, 0);
    m.ruedas(a.c, 0, 0, 1);
    expect(a.imagenes).toEqual([]);
    expect(a.redondeles).toBe(4);
    m.soltar();
  });
});
