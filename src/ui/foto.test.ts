import jsQR from "jsqr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { fotoDeCampanaPng } from "../campana/foto-de-campana";
import { casosDeCampana, casosDeResultado, type Extras } from "../foto/casos-de-prueba";
import { aLaMitad, LienzoDePrueba, pixelesDe, type Pixeles } from "../foto/lienzo-de-prueba";
import { fotoParaBajar, fotoParaHistoria, fotoParaMandar } from "./foto";

/**
 * Lo que lleva el QR de cada foto, leído con un lector de verdad de la foto achicada a la mitad, como la deja un chat. La que se
 * manda lleva el enlace del mensaje. La que se baja, la vertical, la de un sorteo sin sello y las de una campaña no llevan ninguno.
 */

const CORTO = "https://tinkazo.app/c/aB3dE6gH#jDOoY026Kq3n2x37-FP-3g";
const EXTRAS: Extras = { logo: { t: "image/png", b: "" }, deEmpresa: { tipo: "image/png", datos: "" } };
const leer = (p: Pixeles): string | null => jsQR(p.datos, p.w, p.h)?.data ?? null;

async function enLaFoto(png: Blob | null): Promise<{ entera: string | null; achicada: string | null; medidas: number[] }> {
  if (!png) throw new Error("no salió la foto");
  const p = await pixelesDe(png);
  return { entera: leer(p), achicada: leer(aLaMitad(p)), medidas: [p.w, p.h] };
}

beforeEach(() => {
  vi.stubGlobal("window", { devicePixelRatio: 2 });
  vi.stubGlobal("document", { createElement: () => new LienzoDePrueba() });
});
afterEach(() => vi.unstubAllGlobals());

const casos = Object.entries(casosDeResultado("es", EXTRAS));

describe("el QR de la foto que se manda", () => {
  it.each(casos.filter(([, c]) => !c.sinQr))("%s: se lee entera y achicada, y lleva el enlace del mensaje", async (_n, caso) => {
    const f = await enLaFoto(await fotoParaMandar(caso.foto, CORTO));
    // El mismo enlace, con la marca que dice que se abrió desde el QR.
    expect(f.entera).toBe(CORTO.replace("#", "?o=qr#"));
    expect(f.achicada).toBe(f.entera);
    expect(f.medidas).toEqual([1080, 1080]);
  });

  it("sin enlace, o con uno tan largo que no se leería, la foto sale sin QR", async () => {
    const [, uno] = casos[0] ?? [];
    if (!uno) throw new Error("sin casos");
    for (const enlace of ["", `https://tinkazo.app/verificar.html#r${"aB3dE6gH".repeat(120)}`]) {
      const f = await enLaFoto(await fotoParaMandar(uno.foto, enlace));
      expect(f.entera).toBeNull();
      expect(f.achicada).toBeNull();
    }
  });
});

describe("lo que ve cualquiera no abre la lista", () => {
  it.each(casos)("%s: ni la que se baja ni la vertical llevan un QR", async (_n, caso) => {
    const bajar = await enLaFoto(await fotoParaBajar(caso.foto)), historia = await enLaFoto(await fotoParaHistoria(caso.foto));
    expect([bajar.entera, bajar.achicada, historia.entera, historia.achicada]).toEqual([null, null, null, null]);
    expect(bajar.medidas).toEqual([1080, 1080]);
    expect(historia.medidas).toEqual([1080, 1920]);
  });

  it("ninguna de las dos recibe el enlace: no lo podrían llevar", () => {
    expect([fotoParaBajar.length, fotoParaHistoria.length, fotoParaMandar.length]).toEqual([1, 1, 2]);
  });

  it.each(Object.entries(casosDeCampana("es", EXTRAS)))("%s: la foto de una campaña tampoco", async (_n, d) => {
    for (const forma of ["cuadrada", "vertical"] as const) expect((await enLaFoto(await fotoDeCampanaPng(d, forma))).entera).toBeNull();
  });
});

describe("si algo falla", () => {
  it("un logo que no abre no frena la foto", async () => {
    const logo = casos.find(([n]) => n === "logo")?.[1];
    expect(await fotoParaBajar((logo as (typeof casos)[number][1]).foto)).not.toBeNull();
  });

  it("sin lienzo no hay foto, y no lanza", async () => {
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
    expect(await fotoParaHistoria((casos[0] as (typeof casos)[number])[1].foto)).toBeNull();
  });
});
