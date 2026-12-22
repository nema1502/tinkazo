import { describe, expect, it } from "vitest";
import { leerMp4 } from "../../scripts/lib/mp4-leer.mjs";
import { armarMp4, POR_PAQUETE, type PistaDeImagen, type PistaDeSonido } from "./mp4";

/** Cuadros de mentira, cada uno lleno de su número, para encontrarlos después en el archivo. */
const lleno = (n: number, largo: number): Uint8Array => new Uint8Array(largo).fill(n % 251);
const imagen = (cuantos: number): PistaDeImagen => ({
  ancho: 720, alto: 1280, porSegundo: 30, ajuste: Uint8Array.of(1, 0x42, 0xe0, 31, 0xff, 0xe0, 0),
  muestras: Array.from({ length: cuantos }, (_, i) => ({ datos: lleno(i, 100 + (i % 7)), clave: i % 60 === 0 })),
});
/** El sonido de tantos segundos, con lo que el codificador suma al principio. */
function sonido(segundos: number, relleno = 2112): PistaDeSonido {
  const paquetes = Math.ceil((segundos * 48_000 + relleno) / POR_PAQUETE);
  return { frecuencia: 48_000, canales: 2, ajuste: Uint8Array.of(0x11, 0x90), relleno: paquetes * POR_PAQUETE - segundos * 48_000, muestras: Array.from({ length: paquetes }, (_, i) => lleno(i + 100, 40 + (i % 5))) };
}

describe("el archivo del video", () => {
  it("dice cuánto dura, cuánto mide y qué trae", () => {
    const v = leerMp4(armarMp4(imagen(414), sonido(13.8)));
    expect(v.segundos).toBeCloseTo(13.8, 3);
    expect(v.pistas.map((p) => [p.tipo, p.codec, p.ancho, p.alto])).toEqual([["vide", "avc1", 720, 1280], ["soun", "mp4a", 0, 0]]);
    expect(v.pistas[0]?.claves).toBe(7);
  });

  it("la imagen y el sonido terminan juntos, sin contar lo que el codificador puso adelante", () => {
    for (const cuadros of [360, 414, 479]) {
      const [a, b] = leerMp4(armarMp4(imagen(cuadros), sonido(cuadros / 30))).pistas;
      expect(b?.segundos).toBe(a?.segundos);
      expect(b?.alcanza).toBeCloseTo(cuadros / 30, 3);
      expect(b?.saltea).toBeGreaterThan(0);
    }
  });

  it("el índice va antes que los datos, así se empieza a ver sin bajarlo entero", () => {
    expect(leerMp4(armarMp4(imagen(40), sonido(4 / 3))).orden).toEqual(["ftyp", "moov", "mdat"]);
  });

  it("cada cuadro está justo donde el índice dice", () => {
    const i = imagen(95), s = sonido(95 / 30), d = armarMp4(i, s), { pistas } = leerMp4(d);
    const datos = [i.muestras.map((x) => x.datos), s.muestras];
    pistas.forEach((p, k) => p.lugares.forEach(([a, b], n) => expect([...d.subarray(a, b)]).toEqual([...(datos[k]?.[n] ?? [])])));
  });

  it("sin sonido trae una sola pista", () => {
    expect(leerMp4(armarMp4(imagen(30), null)).pistas.map((p) => p.tipo)).toEqual(["vide"]);
  });

  it("quien lo lee se da cuenta de un archivo cortado", () => {
    const d = armarMp4(imagen(30), null);
    expect(() => leerMp4(d.slice(0, d.length - 50))).toThrow();
  });
});
