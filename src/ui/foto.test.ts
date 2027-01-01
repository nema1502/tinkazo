import jsQR from "jsqr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { fotoDeCampanaPng } from "../campana/foto-de-campana";
import { casosDeCampana, casosDeResultado, type Extras } from "../foto/casos-de-prueba";
import { aLaMitad, LienzoDePrueba, pixelesDe, type Pixeles } from "../foto/lienzo-de-prueba";
import { logoEnLaCuadrada, logoEnLaVertical, PIE_DE_LA_VERTICAL } from "../foto/lugar-del-logo";
import { proporcionLibre } from "../logo-apoyo";
import { fotoParaBajar, fotoParaHistoria, fotoParaMandar, fotosDeMuestra, traerDibujos, traerFigurantes } from "./foto";

/**
 * Lo que lleva el QR de cada foto, leído con un lector de verdad de la foto achicada a la mitad, como la deja un chat. La que se
 * manda lleva el enlace del mensaje. La que se baja, la vertical, la de un sorteo sin sello y las de una campaña no llevan ninguno.
 */

const CORTO = "https://tinkazo.app/c/aB3dE6gH#jDOoY026Kq3n2x37-FP-3g";
const EXTRAS: Extras = { logo: { t: "image/png", b: "" }, deEmpresa: { tipo: "image/png", datos: "" } };
/** Sin nada que leer, o con un falso encuentro que no dice nada (los dibujos de cuadritos a veces se le parecen), no hay QR. */
const leer = (p: Pixeles): string | null => jsQR(p.datos, p.w, p.h)?.data || null;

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

describe("el logo de la comunidad se ve sobre el fondo oscuro de la foto", () => {
  const NOCHE = [23, 17, 38], BLANCO = [255, 255, 255];
  /** Un logo con una cruz de ese color, sin fondo, o sobre una placa. */
  function cruz(color: string, placa = "", w = 120, h = 60): LienzoDePrueba {
    const l = new LienzoDePrueba();
    l.width = w;
    l.height = h;
    const c = l.getContext() as { fillStyle: string; fillRect: (x: number, y: number, w: number, h: number) => void };
    if (placa) {
      c.fillStyle = placa;
      c.fillRect(0, 0, w, h);
    }
    c.fillStyle = color;
    c.fillRect(10, h / 2 - 6, w - 20, 12);
    c.fillRect(w / 2 - 6, 5, 12, h - 10);
    return l;
  }
  /** El logo como viaja en un sorteo: un PNG con su cabecera, que el navegador abre como ese lienzo. */
  function guardado(l: LienzoDePrueba): Extras["logo"] {
    const b = new Uint8Array(40), v = new DataView(b.buffer);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    v.setUint32(16, l.width);
    v.setUint32(20, l.height);
    // Un byte distinto por logo: el que ya se abrió se recuerda por su huella.
    b[39] = ++abiertos;
    vi.stubGlobal("createImageBitmap", async () => Object.assign(l, { close: () => undefined }));
    return { t: "image/png", b: btoa(String.fromCharCode(...b)) };
  }
  let abiertos = 0;
  const punto = (p: Pixeles, x: number, y: number): number[] => [...p.datos.subarray((y * p.w + x) * 4, (y * p.w + x) * 4 + 3)];
  /** Lo que se ve en la esquina del logo y en su centro, en la que se baja y en la vertical. */
  async function enCadaFoto(l: LienzoDePrueba, prop: number): Promise<Array<{ esquina: number[]; centro: number[] }>> {
    const uno = casosDeResultado("es", { ...EXTRAS, logo: guardado(l) })["logo"];
    if (!uno) throw new Error("sin caso");
    // Donde nadie ganó, como en un orden de turnos, no hay pancarta y el logo va abajo.
    const foto = { ...uno.foto, enCrema: true };
    const fotos = [[await fotoParaBajar(foto), logoEnLaCuadrada(prop)], [await fotoParaHistoria(foto), logoEnLaVertical(prop, PIE_DE_LA_VERTICAL)]] as const;
    return Promise.all(fotos.map(async ([png, en]) => {
      if (!png) throw new Error("no salió la foto");
      const p = await pixelesDe(png);
      return { esquina: punto(p, en.x + 3, en.y + 3), centro: punto(p, en.x + (en.w >> 1), en.y + (en.h >> 1)) };
    }));
  }

  it("uno negro sin fondo lleva su placa clara debajo, y se ve", async () => {
    for (const f of await enCadaFoto(cruz("#000000"), proporcionLibre(2))) expect(f).toEqual({ esquina: BLANCO, centro: [0, 0, 0] });
  });

  it("uno blanco sin fondo va directo sobre el oscuro: en una placa blanca se perdería", async () => {
    for (const f of await enCadaFoto(cruz("#ffffff"), 2)) expect(f).toEqual({ esquina: NOCHE, centro: BLANCO });
  });

  it("uno que ya trae su placa va tal cual", async () => {
    for (const f of await enCadaFoto(cruz("#000000", "#ffd24d"), 2)) expect(f).toEqual({ esquina: [255, 210, 77], centro: [0, 0, 0] });
  });

  it("con quien ganó va en su pancarta, en grande y arriba, y abajo no se repite. Uno cuadrado, que ahí quedaría más chico, sigue abajo", async () => {
    const VERDE = [10, 122, 60], cuantos = (p: Pixeles, desde: number, hasta: number): number => {
      let n = 0;
      for (let y = desde; y < hasta; y += 2) for (let x = 0; x < p.w; x += 2) if (punto(p, x, y).every((v, i) => Math.abs(v - (VERDE[i] ?? 0)) < 3)) n++;
      return n;
    };
    for (const [logo, enLaTela] of [[cruz("#0a7a3c", "", 180), true], [cruz("#0a7a3c", "", 60), false]] as const) {
      const uno = casosDeResultado("es", { ...EXTRAS, logo: guardado(logo) })["logo"];
      if (!uno) throw new Error("sin caso");
      for (const [png, corte] of [[await fotoParaBajar(uno.foto), 540], [await fotoParaHistoria(uno.foto), 960]].slice(0, enLaTela ? 2 : 1) as [Blob | null, number][]) {
        if (!png) throw new Error("no salió la foto");
        const p = await pixelesDe(png), [va, noVa] = enLaTela ? [cuantos(p, 0, corte), cuantos(p, corte, p.h)] : [cuantos(p, corte, p.h), cuantos(p, 0, corte)];
        expect(va, `${enLaTela ? "ancho" : "cuadrado"}, corte en ${corte}, del otro lado ${noVa}`).toBeGreaterThan(400);
        expect(noVa).toBe(0);
      }
    }
  });

  it("si la pancarta no termina de bajar, la foto sale igual, con el logo en su lugar y con su placa, aunque la placa tarde más", async () => {
    vi.resetModules();
    const pedidas: string[] = [], plazos: number[] = [], deVerdad = setTimeout;
    let placa: Promise<unknown> = new Promise((r) => deVerdad(r, 150));
    vi.doMock("../foto/pancarta", () => (pedidas.push("pancarta"), new Promise(() => undefined)));
    vi.doMock("../foto/logo-de-comunidad", async (de) => (pedidas.push("placa"), await placa, de()));
    // Los mismos plazos, sin esperarlos de verdad: el de la pancarta vence antes de que llegue la placa.
    vi.stubGlobal("setTimeout", (f: () => void, ms: number, ...a: unknown[]) => (plazos.push(ms), deVerdad(f, ms === 4_000 ? 60 : ms === 20_000 ? 600 : ms, ...(a as []))));
    try {
      for (const llega of [true, false]) {
        if (!llega) placa = new Promise(() => undefined);
        const uno = casosDeResultado("es", { ...EXTRAS, logo: guardado(cruz("#000000")) })["logo"], png = await (await import("./foto")).fotoParaBajar(uno!.foto);
        if (!png) throw new Error("no salió la foto");
        const p = await pixelesDe(png), en = logoEnLaCuadrada(llega ? proporcionLibre(2) : 2);
        expect(punto(p, en.x + (en.w >> 1), en.y + (en.h >> 1))).toEqual([0, 0, 0]);
        // Uno negro se ve por su placa. Solo si ella no llega nunca va como vino.
        if (llega) expect(punto(p, en.x + 3, en.y + 3)).toEqual(BLANCO);
        vi.resetModules();
      }
      expect(new Set(pedidas)).toEqual(new Set(["pancarta", "placa"]));
      expect(plazos).toEqual(expect.arrayContaining([4_000, 20_000]));
    } finally {
      for (const cual of ["../foto/pancarta", "../foto/logo-de-comunidad"]) vi.doUnmock(cual);
      vi.resetModules();
    }
  }, 20_000);

  it("si la pancarta falla al armarse, al medir la foto o al pintarse, la foto sale igual, con el logo en su lugar", async () => {
    vi.resetModules();
    const avisa = vi.spyOn(console, "warn").mockImplementation(() => undefined), falla = (): never => {
      throw new Error("rota");
    }, tela = { ancho: 2.9, logo: 0.5, tinta: 60, pintar: () => undefined };
    try {
      for (const rota of [falla, () => ({ ...tela, pintar: falla }), () => Object.defineProperty({ ...tela }, "ancho", { get: falla })]) {
        vi.doMock("../foto/pancarta", () => ({ telaDeLaFoto: rota }));
        const { fotoParaBajar: baja, fotoParaHistoria: historia, fotoParaMandar: manda } = await import("./foto");
        const uno = casosDeResultado("es", { ...EXTRAS, logo: guardado(cruz("#ffffff")) })["logo"]!, cuadrada = logoEnLaCuadrada(2), vertical = logoEnLaVertical(2, PIE_DE_LA_VERTICAL);
        for (const [png, en] of [[await manda(uno.foto, ""), cuadrada], [await baja(uno.foto), cuadrada], [await historia(uno.foto), vertical]] as const) {
          if (!png) throw new Error("no salió la foto");
          expect(punto(await pixelesDe(png), en.x + (en.w >> 1), en.y + (en.h >> 1))).toEqual(BLANCO);
        }
        vi.doUnmock("../foto/pancarta");
        vi.resetModules();
      }
    } finally {
      vi.doUnmock("../foto/pancarta");
      vi.resetModules();
      avisa.mockRestore();
    }
  }, 30_000);

  it("la muestra de la ventana Tu logo es la misma foto, y sin logo deja el lugar vacío", async () => {
    const uno = casosDeResultado("es", EXTRAS)["uno"];
    if (!uno) throw new Error("sin caso");
    const muestra = async (l: LienzoDePrueba): Promise<Pixeles> => {
      const { cuadrada } = await fotosDeMuestra({ ...uno.foto, enCrema: true }, l as unknown as HTMLCanvasElement, "");
      const c = cuadrada as unknown as LienzoDePrueba;
      return { w: c.width, h: c.height, datos: c.datos };
    };
    const en = logoEnLaCuadrada(proporcionLibre(2));
    expect(punto(await muestra(cruz("#000000")), en.x + 3, en.y + 3)).toEqual(BLANCO);
    const vacio = new LienzoDePrueba();
    vacio.width = 174;
    vacio.height = 100;
    const hueco = logoEnLaCuadrada(1.74);
    expect(punto(await muestra(vacio), hueco.x + 3, hueco.y + 3)).toEqual(NOCHE);
  });
});

describe("el logo de la empresa se suelta en cuanto la foto está pintada", () => {
  /** Un logo abierto que anota si se cerró, y si se pintó después de cerrarlo. */
  function conLogos(): { width: number; height: number; cerrado: number }[] {
    const abiertos: { width: number; height: number; cerrado: number; datos: Uint8ClampedArray; close: () => void }[] = [];
    vi.stubGlobal("createImageBitmap", async () => {
      const b = {
        width: 30, height: 10, cerrado: 0, close: () => void b.cerrado++,
        // Como en el navegador: pintar uno ya cerrado falla, y la foto no sale.
        get datos(): Uint8ClampedArray {
          if (b.cerrado) throw new Error("el logo ya estaba cerrado");
          return new Uint8ClampedArray(30 * 10 * 4);
        },
      };
      abiertos.push(b);
      return b;
    });
    return abiertos;
  }
  const deEmpresa: Extras = { ...EXTRAS, deEmpresa: { tipo: "image/png", datos: "AAAA" } };

  it("en las tres fotos de un resultado y en las dos de la campaña, una vez cada uno", async () => {
    const abiertos = conLogos();
    const resultado = casosDeResultado("es", deEmpresa)["empresa-con-logo"], campana = casosDeCampana("es", deEmpresa)["campana-con-logo"];
    if (!resultado || !campana) throw new Error("sin casos");
    for (const png of [await fotoParaMandar(resultado.foto, CORTO), await fotoParaBajar(resultado.foto), await fotoParaHistoria(resultado.foto), await fotoDeCampanaPng(campana, "cuadrada"), await fotoDeCampanaPng(campana, "vertical")]) {
      expect(png).not.toBeNull();
    }
    expect(abiertos.map((b) => b.cerrado)).toEqual([1, 1, 1, 1, 1]);
  });

  it("también si la foto no se pudo pintar", async () => {
    const abiertos = conLogos();
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
    const resultado = casosDeResultado("es", deEmpresa)["empresa-con-logo"], campana = casosDeCampana("es", deEmpresa)["campana-con-logo"];
    if (!resultado || !campana) throw new Error("sin casos");
    expect([await fotoParaBajar(resultado.foto), await fotoDeCampanaPng(campana, "vertical")]).toEqual([null, null]);
    expect(abiertos.map((b) => b.cerrado)).toEqual([1, 1]);
  });
});

describe("las imágenes de los premios no hacen esperar a quien manda", () => {
  afterEach(() => vi.useRealTimers());
  const uno = (casos[0] as (typeof casos)[number])[1].foto;

  it("si no llegan, la foto las suelta en menos de un segundo", async () => {
    vi.stubGlobal("Image", class { src = ""; decode(): Promise<void> { return new Promise(() => undefined); } });
    // Los personajes ya están acá: lo único que falta son las imágenes.
    expect(await traerFigurantes("es")).not.toBeNull();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const listo = vi.fn();
    void traerDibujos(uno).then(listo);
    await vi.advanceTimersByTimeAsync(700);
    expect(listo).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(listo).toHaveBeenCalledTimes(1);
  });

  it("tampoco la de una campaña: si quien levanta el premio no llega en tres segundos, sale igual", async () => {
    vi.stubGlobal("Image", class { src = ""; decode(): Promise<void> { return new Promise(() => undefined); } });
    const campana = casosDeCampana("es", EXTRAS).campana, listo = vi.fn();
    if (!campana) throw new Error("sin casos");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const foto = fotoDeCampanaPng(campana, "vertical");
    void foto.then(listo);
    await vi.advanceTimersByTimeAsync(2_900);
    expect(listo).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    vi.useRealTimers();
    expect(await foto).not.toBeNull();
  });

  it("con los personajes tardando, entre las dos cosas no pasa de lo que ya se esperaba por ellos", async () => {
    vi.resetModules();
    let bajo = (): void => undefined, pedidas = (): void => undefined;
    const llego = new Promise<void>((r) => (bajo = r)), sePidieron = new Promise<void>((r) => (pedidas = r));
    vi.doMock("../foto/figurantes", async () => {
      await llego;
      return { crearFigurantes: () => ({ premios: () => (pedidas(), new Promise(() => undefined)) }) };
    });
    try {
      const { traerDibujos: traer } = await import("./foto"), listo = vi.fn();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
      void traer(uno).then(listo);
      await vi.advanceTimersByTimeAsync(3_700);
      bajo();
      await sePidieron;
      expect(listo).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(300);
      expect(listo).toHaveBeenCalledTimes(1);
    } finally {
      vi.doUnmock("../foto/figurantes");
      vi.resetModules();
    }
  });
});

describe("si algo falla", () => {
  it("un logo que no abre no frena la foto", async () => {
    const logo = casos.find(([n]) => n === "logo")?.[1];
    expect(await fotoParaBajar((logo as (typeof casos)[number][1]).foto)).not.toBeNull();
  });

  it("si los personajes no bajan, la foto sale igual, con la llama en el lugar de quien ganó", async () => {
    vi.resetModules();
    vi.doMock("../foto/figurantes", () => {
      throw new Error("sin red");
    });
    try {
      const sin = await import("./foto");
      const [, uno] = casos[0] as (typeof casos)[number];
      expect(await sin.traerFigurantes("es")).toBeNull();
      const png = await sin.fotoParaBajar(uno.foto);
      if (!png) throw new Error("no salió la foto");
      const p = await pixelesDe(png), amarillos = (hasta: number): number => {
        let n = 0;
        for (let i = 0; i < hasta * p.w * 4; i += 4) if (p.datos[i] === 0xff && p.datos[i + 1] === 0xd2 && p.datos[i + 2] === 0x4d) n++;
        return n;
      };
      // Arriba de la placa, lo único amarillo y grande es la llama.
      expect(amarillos(500)).toBeGreaterThan(20_000);
    } finally {
      vi.doUnmock("../foto/figurantes");
      vi.resetModules();
    }
  });

  it("sin lienzo no hay foto, y no lanza", async () => {
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
    expect(await fotoParaHistoria((casos[0] as (typeof casos)[number])[1].foto)).toBeNull();
  });
});

describe("los premios que llegan después de la foto", () => {
  it("dice si alguno salió en silueta, recién cuando llegaron todos, y sin ninguno no hay nada que esperar", async () => {
    vi.resetModules();
    const f = await import("./foto"), lugar = {} as Node, con = casos.find(([, c]) => c.foto.premio)?.[1].foto;
    if (!con) throw new Error("sin casos");
    // Una foto que nadie dibujó todavía no tiene nada pendiente.
    expect(await f.premiosTarde(con, lugar)).toBe(false);
    await f.fotoParaBajar(con);
    const bajan: (() => void)[] = [], listo = vi.fn();
    vi.stubGlobal("Image", class { src = ""; decode = (): Promise<void> => new Promise((r) => void bajan.push(r)); });
    void f.premiosTarde(con, lugar).then(listo);
    await new Promise((r) => setTimeout(r));
    expect([bajan.length > 0, listo.mock.calls.length]).toEqual([true, 0]);
    for (const baja of bajan) baja();
    await vi.waitFor(() => expect(listo).toHaveBeenCalledWith(true));
  });

  it("un premio que no llega nunca no deja en silueta a los que sí: se espera un rato a los demás y la foto se rehace", async () => {
    vi.useFakeTimers();
    try {
      const f = await import("./foto"), nunca = new Promise<void>(() => undefined), listo = vi.fn();
      let llega: () => void = () => undefined;
      const tarde = [new Promise<void>((r) => (llega = r)), nunca];
      void f.cuandoAlcance(tarde).then(listo);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(listo).not.toHaveBeenCalled();
      llega();
      await vi.advanceTimersByTimeAsync(19_000);
      expect(listo).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(listo).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
