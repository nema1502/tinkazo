import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOGO_MAX_BYTES, aBase64, deBase64, huellaLogo, medidasDeCabecera, validarLogo, type Logo } from "./logo";
import { LOGO_DE_PRUEBA } from "./logo-guardado";

/* ------------------------------------------------- imágenes armadas a mano (solo la cabecera) */

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/** Un PNG con la cabecera de verdad y un relleno detrás. */
function png(w: number, h: number, relleno = 40): Logo {
  const b = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(w), ...u32(h), 8, 2, 0, 0, 0, 0, 0, 0, 0, ...new Array(relleno).fill(7)]);
  return { t: "image/png", b: aBase64(b) };
}

const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const le32 = (n: number): number[] => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

/** Un WebP de cada clase: `VP8 ` (con pérdida), `VP8L` (sin pérdida) o `VP8X` (extendido). */
function webp(clase: "VP8 " | "VP8L" | "VP8X", w: number, h: number, relleno = 40): Logo {
  let cuerpo: number[];
  if (clase === "VP8 ") cuerpo = [0, 0, 0, 0x9d, 0x01, 0x2a, w & 255, (w >>> 8) & 0x3f, h & 255, (h >>> 8) & 0x3f];
  else if (clase === "VP8L") {
    const bits = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14);
    cuerpo = [0x2f, ...le32(bits >>> 0)];
  } else cuerpo = [0, 0, 0, 0, (w - 1) & 255, ((w - 1) >>> 8) & 255, ((w - 1) >>> 16) & 255, (h - 1) & 255, ((h - 1) >>> 8) & 255, ((h - 1) >>> 16) & 255];
  const dentro = [...cuerpo, ...new Array(relleno).fill(9)];
  const total = [...ascii("WEBP"), ...ascii(clase), ...le32(dentro.length), ...dentro];
  return { t: "image/webp", b: aBase64(new Uint8Array([...ascii("RIFF"), ...le32(total.length), ...total])) };
}

describe("validarLogo: lo que llega de un enlace no es de fiar", () => {
  it("acepta un PNG y un WebP de cada clase, con sus medidas", () => {
    expect(validarLogo(png(256, 128))).toMatchObject({ w: 256, h: 128 });
    expect(validarLogo(png(130, 256))).toMatchObject({ w: 130, h: 256 });
    expect(validarLogo(png(512, 171))).toMatchObject({ w: 512, h: 171 });
    expect(validarLogo(webp("VP8 ", 200, 100))).toMatchObject({ w: 200, h: 100 });
    expect(validarLogo(webp("VP8L", 256, 256))).toMatchObject({ w: 256, h: 256 });
    expect(validarLogo(webp("VP8X", 40, 77))).toMatchObject({ w: 40, h: 77 });
  });

  it("acepta el logo de prueba y devuelve solo t y b", () => {
    const r = validarLogo({ ...LOGO_DE_PRUEBA, extra: "<script>", onerror: "x" });
    expect(r?.logo).toEqual(LOGO_DE_PRUEBA);
    expect(Object.keys(r?.logo ?? {}).sort()).toEqual(["b", "t"]);
    expect(r).toMatchObject({ w: 128, h: 64 });
  });

  it("rechaza lo que no es un objeto, y los tipos que no son webp ni png", () => {
    for (const x of [null, undefined, 3, "x", [], true]) expect(validarLogo(x)).toBeNull();
    expect(validarLogo({ t: "image/svg+xml", b: png(10, 10).b })).toBeNull();
    expect(validarLogo({ t: "image/jpeg", b: png(10, 10).b })).toBeNull();
    expect(validarLogo({ t: "image/gif", b: png(10, 10).b })).toBeNull();
    expect(validarLogo({ t: "text/html", b: aBase64(new TextEncoder().encode("<svg onload=alert(1)>")) })).toBeNull();
    expect(validarLogo({ b: png(10, 10).b })).toBeNull();
  });

  it("rechaza una base64 inválida o que no es texto", () => {
    expect(validarLogo({ t: "image/png", b: "no es base64!!" })).toBeNull();
    expect(validarLogo({ t: "image/png", b: png(10, 10).b + "=" })).toBeNull();
    expect(validarLogo({ t: "image/png", b: "" })).toBeNull();
    expect(validarLogo({ t: "image/png", b: 42 })).toBeNull();
    expect(validarLogo({ t: "image/png", b: { toString: () => "x" } })).toBeNull();
  });

  it("rechaza lo que pesa más de 48 KB, justo en el borde", () => {
    // La cabecera de un PNG de 33 bytes más el relleno: 48 KB justos entran, un byte más no.
    const justo = png(10, 10, LOGO_MAX_BYTES - 33);
    expect(deBase64(justo.b)?.length).toBe(LOGO_MAX_BYTES);
    expect(validarLogo(justo)).not.toBeNull();
    const pasado = png(10, 10, LOGO_MAX_BYTES - 33 + 1);
    expect(validarLogo(pasado)).toBeNull();
    // Y mucho más, sin siquiera decodificarlo.
    expect(validarLogo({ t: "image/png", b: "A".repeat(10_000_000) })).toBeNull();
  });

  it("rechaza si los primeros bytes no coinciden con el tipo", () => {
    expect(validarLogo({ t: "image/png", b: webp("VP8 ", 10, 10).b })).toBeNull();
    expect(validarLogo({ t: "image/webp", b: png(10, 10).b })).toBeNull();
    const roto = png(10, 10);
    const bytes = deBase64(roto.b) as Uint8Array;
    bytes[1] = 0x51;
    expect(validarLogo({ t: "image/png", b: aBase64(bytes) })).toBeNull();
  });

  it("rechaza lo que mide más de 512 píxeles, cero o no se puede leer (la bomba de descompresión)", () => {
    expect(validarLogo(png(512, 512))).not.toBeNull();
    expect(validarLogo(png(513, 300))).toBeNull();
    expect(validarLogo(png(300, 513))).toBeNull();
    expect(validarLogo(png(65535, 65535))).toBeNull();
    expect(validarLogo(png(0, 10))).toBeNull();
    expect(validarLogo(webp("VP8L", 513, 300))).toBeNull();
    expect(validarLogo(webp("VP8X", 16384, 16384))).toBeNull();
    // Cabecera cortada o de un trozo que no conocemos.
    expect(validarLogo({ t: "image/png", b: aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) })).toBeNull();
    const raro = deBase64(webp("VP8X", 10, 10).b) as Uint8Array;
    raro.set(ascii("ZZZZ"), 12);
    expect(validarLogo({ t: "image/webp", b: aBase64(raro) })).toBeNull();
    const sinFirma = deBase64(webp("VP8L", 10, 10).b) as Uint8Array;
    sinFirma[20] = 0;
    expect(validarLogo({ t: "image/webp", b: aBase64(sinFirma) })).toBeNull();
  });

  it("acepta hasta 3 a 1 en los dos sentidos, con un píxel de redondeo, y nada más estirado", () => {
    // La placa de la ventana va de 1 a 3 a 3 a 1. Una tira de 512 x 1 es un logo armado a mano: estira la foto y tapa la marca.
    expect(validarLogo(png(512, 171))).not.toBeNull();
    expect(validarLogo(png(171, 512))).not.toBeNull();
    expect(validarLogo(png(301, 100))).not.toBeNull();
    expect(validarLogo(png(512, 165))).toBeNull();
    expect(validarLogo(png(165, 512))).toBeNull();
    expect(validarLogo(png(302, 100))).toBeNull();
    expect(validarLogo(png(512, 1))).toBeNull();
    expect(validarLogo(webp("VP8L", 512, 128))).toBeNull();
    expect(validarLogo(webp("VP8 ", 300, 10))).toBeNull();
  });

  it("los logos de antes (256 de lado y 2 a 1) siguen valiendo: los enlaces viejos abren con su logo", () => {
    expect(validarLogo(png(256, 128))).not.toBeNull();
    expect(validarLogo(webp("VP8L", 256, 256))).not.toBeNull();
    expect(validarLogo(LOGO_DE_PRUEBA)).not.toBeNull();
  });

  it("las medidas salen de la cabecera", () => {
    expect(medidasDeCabecera(deBase64(png(17, 23).b) as Uint8Array, "image/png")).toEqual({ w: 17, h: 23 });
    expect(medidasDeCabecera(deBase64(webp("VP8L", 17, 23).b) as Uint8Array, "image/webp")).toEqual({ w: 17, h: 23 });
  });
});

describe("huella del logo", () => {
  it("es de 22 letras, estable, y cambia con un solo byte", () => {
    const a = huellaLogo(LOGO_DE_PRUEBA);
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(huellaLogo({ ...LOGO_DE_PRUEBA })).toBe(a);
    const bytes = deBase64(LOGO_DE_PRUEBA.b) as Uint8Array;
    bytes[bytes.length - 20] = (bytes[bytes.length - 20] ?? 0) ^ 1;
    expect(huellaLogo({ t: "image/png", b: aBase64(bytes) })).not.toBe(a);
  });
});

/* ------------------------------------------------- el guardado en este navegador */

class Almacen {
  m = new Map<string, string>();
  roto = false;
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.roto) throw new Error("lleno");
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  get length(): number {
    return this.m.size;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
}

let alm: Almacen;
/** El módulo de cero en cada prueba: lo que quedó en memoria de la anterior no se cuela. */
let G: typeof import("./logo-guardado");
beforeEach(async () => {
  alm = new Almacen();
  vi.stubGlobal("localStorage", alm);
  vi.stubGlobal("location", { search: "", origin: "https://tinkazo.app" });
  vi.resetModules();
  G = await import("./logo-guardado");
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Un logo distinto por número, para llenar el mapa. */
const logoN = (n: number): Logo => png(10 + n, 20, 40 + n);

describe("guardado del logo", () => {
  const leido = (n: number) => validarLogo(logoN(n)) as NonNullable<ReturnType<typeof validarLogo>>;

  it("sin logo no hay nada: ni actual ni para sellar", () => {
    expect(G.logoActual()).toBeNull();
    expect(G.logoParaSellar()).toBeUndefined();
    expect(G.logoPorHuella("inexistente")).toBeNull();
    expect(G.logoPorHuella(undefined)).toBeNull();
  });

  it("guardar lo deja como actual, y se puede pedir por su huella", () => {
    const l = leido(1);
    const r = G.guardarLogo(l);
    expect(r.guardado).toBe(true);
    expect(G.logoActual()?.huella).toBe(r.huella);
    expect(G.logoParaSellar()).toBe(r.huella);
    expect(G.logoPorHuella(r.huella)).toEqual(l.logo);
    expect(alm.getItem("tinkazo.logos")).toContain(r.huella);
  });

  it("un logo nuevo pasa a ser el actual, pero el viejo se sigue encontrando por su huella", () => {
    const a = G.guardarLogo(leido(1));
    const b = G.guardarLogo(leido(2));
    expect(G.logoActual()?.huella).toBe(b.huella);
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
  });

  it("guarda hasta ocho y descarta el de uso más viejo, nunca el recién puesto", () => {
    const ahora = vi.spyOn(Date, "now");
    const huellas: string[] = [];
    for (let n = 1; n <= 9; n++) {
      ahora.mockReturnValue(1000 + n);
      huellas.push(G.guardarLogo(leido(n)).huella);
    }
    expect(G.logoPorHuella(huellas[0])).toBeNull();
    for (const h of huellas.slice(1)) expect(G.logoPorHuella(h)).not.toBeNull();
    expect(G.logoActual()?.huella).toBe(huellas[8]);
    ahora.mockRestore();
  });

  it("lo que usa un sorteo de Mis sorteos no se descarta: sale el siguiente más viejo", () => {
    const ahora = vi.spyOn(Date, "now");
    const huellas: string[] = [];
    for (let n = 1; n <= 8; n++) {
      ahora.mockReturnValue(1000 + n);
      huellas.push(G.guardarLogo(leido(n)).huella);
    }
    alm.setItem("tinkazo.history.testnet", JSON.stringify([{ hash: "x", logo: huellas[0] }]));
    ahora.mockReturnValue(2000);
    G.guardarLogo(leido(9));
    expect(G.logoPorHuella(huellas[0])).not.toBeNull();
    expect(G.logoPorHuella(huellas[1])).toBeNull();
    ahora.mockRestore();
  });

  it("quitar saca solo el del próximo sorteo: el archivo queda y Deshacer lo vuelve a poner", () => {
    const a = G.guardarLogo(leido(1));
    G.quitarLogo();
    expect(G.logoActual()).toBeNull();
    expect(G.logoParaSellar()).toBeUndefined();
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
    expect(G.ponerGuardado(a.huella)).toBe(true);
    expect(G.logoActual()?.huella).toBe(a.huella);
    expect(G.ponerGuardado("no-esta")).toBe(false);
  });

  it("guardar sin poner devuelve el archivo y deja puesto el que estaba (Deshacer de Tus logos)", () => {
    const a = G.guardarLogo(leido(1));
    const b = G.guardarLogo(leido(2));
    G.ponerGuardado(a.huella);
    G.olvidarArchivo(b.huella);
    expect(G.logoPorHuella(b.huella)).toBeNull();
    const vuelta = G.guardarLogo(leido(2), false);
    expect(vuelta.huella).toBe(b.huella);
    expect(G.logoPorHuella(b.huella)).not.toBeNull();
    expect(G.logoActual()?.huella).toBe(a.huella);
    // Sin ninguno puesto, sigue sin ninguno.
    G.quitarLogo();
    G.guardarLogo(leido(3), false);
    expect(G.logoActual()).toBeNull();
  });

  it("olvidar un archivo lo borra, salvo que esté puesto o lo use un sorteo", () => {
    const a = G.guardarLogo(leido(1));
    const b = G.guardarLogo(leido(2));
    const c = G.guardarLogo(leido(3));
    G.olvidarArchivo(c.huella);
    expect(G.logoPorHuella(c.huella)).not.toBeNull();
    alm.setItem("tinkazo.history.mainnet", JSON.stringify([{ logo: a.huella }]));
    G.olvidarArchivo(a.huella);
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
    G.olvidarArchivo(b.huella);
    expect(G.logoPorHuella(b.huella)).toBeNull();
    expect(G.huellasDeSorteos()).toEqual(new Set([a.huella]));
  });

  it("sin almacenamiento, vale hasta recargar y lo dice", () => {
    alm.roto = true;
    const r = G.guardarLogo(leido(1));
    expect(r.guardado).toBe(false);
    expect(G.soloEnMemoria(r.huella)).toBe(true);
    expect(G.logoPorHuella(r.huella)).not.toBeNull();
    expect(G.logoActual()?.huella).toBe(r.huella);
  });

  it("con el almacenamiento lleno, el logo nuevo manda y no vuelve el viejo", () => {
    const a = G.guardarLogo(leido(1));
    expect(G.soloEnMemoria(a.huella)).toBe(false);
    alm.roto = true;
    const b = G.guardarLogo(leido(2));
    expect(b.guardado).toBe(false);
    expect(G.logoActual()?.huella).toBe(b.huella);
    expect(G.logoParaSellar()).toBe(b.huella);
    expect(G.logoPorHuella(a.huella)).not.toBeNull();
    alm.roto = false;
    G.quitarLogo();
    expect(G.logoActual()).toBeNull();
  });

  it("una huella heredada del objeto (constructor, __proto__) no es un logo", () => {
    expect(G.logoPorHuella("constructor")).toBeNull();
    expect(G.logoPorHuella("__proto__")).toBeNull();
    alm.setItem("tinkazo.logos", JSON.stringify({ actual: "constructor", m: {} }));
    expect(G.logoActual()).toBeNull();
  });

  it("un almacén con datos rotos, o con una imagen cambiada, no da error ni logo", () => {
    alm.setItem("tinkazo.logos", "{no es json");
    expect(G.logoActual()).toBeNull();
    const l = leido(1);
    const h = huellaLogo(l.logo);
    // Una entrada cuya huella no coincide con sus bytes se descarta.
    alm.setItem("tinkazo.logos", JSON.stringify({ actual: h, m: { [h]: { ...logoN(2), w: 1, h: 1, u: 1 } } }));
    expect(G.logoActual()).toBeNull();
    expect(G.logoPorHuella(h)).toBeNull();
    // Y una entrada que no es un logo.
    alm.setItem("tinkazo.logos", JSON.stringify({ actual: "x", m: { x: { t: "image/svg+xml", b: "AAAA" } } }));
    expect(G.logoActual()).toBeNull();
  });

  it("lo guardado antes de la ventana (256 de lado, 2 a 1) sigue puesto", () => {
    const viejo = png(256, 128);
    const h = huellaLogo(viejo);
    alm.setItem("tinkazo.logos", JSON.stringify({ actual: h, m: { [h]: { ...viejo, w: 256, h: 128, u: 5 } } }));
    expect(G.logoActual()?.huella).toBe(h);
    expect(G.logoParaSellar()).toBe(h);
  });

  it("avisa cada vez que cambia", () => {
    const fn = vi.fn();
    G.alCambiarLogo(fn);
    G.guardarLogo(leido(1));
    G.quitarLogo();
    expect(fn.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("la demo nunca lleva logo, aunque haya uno guardado; el ensayo sí", () => {
    const r = G.guardarLogo(leido(1));
    vi.stubGlobal("location", { search: "?demo=wheel", origin: "https://tinkazo.app" });
    expect(G.logoParaSellar()).toBeUndefined();
    vi.stubGlobal("location", { search: "", origin: "https://tinkazo.app" });
    expect(G.logoParaSellar()).toBe(r.huella);
  });

  it("?logo=prueba pone el logo de prueba, también con la demo, y no toca lo guardado", () => {
    vi.stubGlobal("location", { search: "?demo=wheel&logo=prueba", origin: "https://tinkazo.app" });
    const h = G.logoParaSellar();
    expect(h).toBe(huellaLogo(LOGO_DE_PRUEBA));
    expect(G.logoPorHuella(h)).toEqual(LOGO_DE_PRUEBA);
    expect(alm.getItem("tinkazo.logos")).toBeNull();
    vi.stubGlobal("location", { search: "?demo=wheel", origin: "https://tinkazo.app" });
    expect(G.logoPorHuella(h)).toBeNull();
  });
});
