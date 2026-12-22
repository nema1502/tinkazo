/**
 * Un MP4 con imagen H.264 y sonido AAC, que es lo que aceptan WhatsApp y todos los teléfonos.
 *
 * Los codificadores del navegador devuelven los cuadros sueltos: acá se escriben las cajas del archivo (ISO/IEC 14496-12, -14 y -15).
 * El índice va adelante, así se empieza a ver antes de terminar de bajar. Es puro y se prueba leyendo lo que escribe.
 */

export interface Muestra {
  readonly datos: Uint8Array;
  /** Un cuadro entero, desde donde se puede empezar a ver. */
  readonly clave: boolean;
}

export interface PistaDeImagen {
  readonly ancho: number;
  readonly alto: number;
  readonly porSegundo: number;
  /** Cómo se decodifica (`avcC`), tal como lo da el codificador. */
  readonly ajuste: Uint8Array;
  readonly muestras: readonly Muestra[];
}

export interface PistaDeSonido {
  readonly frecuencia: number;
  readonly canales: number;
  /** Cómo se decodifica (`AudioSpecificConfig`), tal como lo da el codificador. */
  readonly ajuste: Uint8Array;
  readonly muestras: readonly Uint8Array[];
  /** Cuánto silencio pone el codificador antes de lo que se le dio, en muestras de sonido. El archivo dice que se saltee. */
  readonly relleno: number;
}

/** Las muestras de sonido de cada paquete de AAC. */
export const POR_PAQUETE = 1024;
/** El reloj del archivo entero: milésimas. */
const MILES = 1000;

type Parte = Uint8Array | number[];

const u16 = (n: number): number[] => [(n >>> 8) & 255, n & 255];
const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const letras = (s: string): number[] => [...s].map((l) => l.charCodeAt(0));
const ceros = (n: number): number[] => Array<number>(n).fill(0);
const largo = (partes: readonly Parte[]): number => partes.reduce((a, p) => a + p.length, 0);

function unir(partes: readonly Parte[]): Uint8Array<ArrayBuffer> {
  const salida = new Uint8Array(largo(partes));
  let va = 0;
  for (const p of partes) {
    salida.set(p, va);
    va += p.length;
  }
  return salida;
}
const caja = (tipo: string, ...partes: Parte[]): Uint8Array => unir([u32(8 + largo(partes)), letras(tipo), ...partes]);
/** Una caja con versión y banderas. */
const llena = (tipo: string, version: number, banderas: number, ...partes: Parte[]): Uint8Array => caja(tipo, [version, ...u32(banderas).slice(1)], ...partes);
const MATRIZ = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

/** Un descriptor de MPEG-4: el tipo, su largo y lo que lleva. */
const descriptor = (tipo: number, ...partes: Parte[]): Uint8Array => unir([[tipo, 0x80, 0x80, 0x80, largo(partes)], ...partes]);

interface Pista {
  readonly numero: number;
  /** El reloj propio de la pista, por segundo. */
  readonly reloj: number;
  /** Cuánto dura cada muestra en ese reloj. */
  readonly paso: number;
  readonly pesos: readonly number[];
  readonly saltea: number;
  /** Las muestras que van en cada tramo del archivo. */
  readonly tramos: readonly number[];
  readonly claves: readonly number[] | null;
  readonly describe: Uint8Array;
  readonly medida: readonly [ancho: number, alto: number] | null;
}

/** Agrupa números iguales seguidos: la cantidad y el valor. */
function seguidos(ns: readonly number[]): [cuantos: number, valor: number][] {
  const salida: [number, number][] = [];
  for (const n of ns) {
    const ultimo = salida[salida.length - 1];
    if (ultimo?.[1] === n) ultimo[0]++;
    else salida.push([1, n]);
  }
  return salida;
}

function trak(p: Pista, duracion: number, desplazos: readonly number[]): Uint8Array {
  const dura = p.pesos.length * p.paso, imagen = p.medida !== null;
  const tabla = caja("stbl",
    llena("stsd", 0, 0, u32(1), p.describe),
    llena("stts", 0, 0, u32(1), u32(p.pesos.length), u32(p.paso)),
    ...(p.claves ? [llena("stss", 0, 0, u32(p.claves.length), p.claves.flatMap(u32))] : []),
    llena("stsc", 0, 0, ...((): Parte[] => {
      let tramo = 1;
      const filas = seguidos(p.tramos).map(([cuantos, valor]) => {
        const fila = [...u32(tramo), ...u32(valor), ...u32(1)];
        tramo += cuantos;
        return fila;
      });
      return [u32(filas.length), ...filas];
    })()),
    llena("stsz", 0, 0, u32(0), u32(p.pesos.length), p.pesos.flatMap(u32)),
    llena("stco", 0, 0, u32(desplazos.length), desplazos.flatMap(u32)));
  return caja("trak",
    llena("tkhd", 0, 3, u32(0), u32(0), u32(p.numero), u32(0), u32(duracion), ceros(8), u16(0), u16(0), u16(imagen ? 0 : 0x100), u16(0), MATRIZ, u32((p.medida?.[0] ?? 0) << 16), u32((p.medida?.[1] ?? 0) << 16)),
    // Las dos pistas terminan juntas: cada una dice qué parte suya se ve, y es la misma.
    caja("edts", llena("elst", 0, 0, u32(1), u32(duracion), u32(p.saltea), u16(1), u16(0))),
    caja("mdia",
      llena("mdhd", 0, 0, u32(0), u32(0), u32(p.reloj), u32(dura), u16(0x55c4), u16(0)),
      llena("hdlr", 0, 0, u32(0), letras(imagen ? "vide" : "soun"), ceros(12), letras(imagen ? "Imagen" : "Sonido"), [0]),
      caja("minf", imagen ? llena("vmhd", 0, 1, ceros(8)) : llena("smhd", 0, 0, ceros(4)), caja("dinf", llena("dref", 0, 0, u32(1), llena("url ", 0, 1))), tabla)));
}

/** Parte `total` muestras en tramos de medio segundo, para que imagen y sonido viajen a la par. */
const enTramos = (total: number, cada: number): number[] => Array.from({ length: Math.ceil(total / cada) }, (_, i) => Math.min(cada, total - i * cada));

/** El archivo entero. */
export function armarMp4(imagen: PistaDeImagen, sonido: PistaDeSonido | null): Uint8Array<ArrayBuffer> {
  const { ancho, alto, porSegundo } = imagen, duracion = Math.round((imagen.muestras.length / porSegundo) * MILES);
  const claves = imagen.muestras.flatMap((x, i) => (x.clave ? [i + 1] : []));
  const pistas: { pista: Pista; datos: readonly Uint8Array[] }[] = [{
    datos: imagen.muestras.map((x) => x.datos),
    pista: {
      numero: 1, reloj: porSegundo * 512, paso: 512, pesos: imagen.muestras.map((x) => x.datos.length), saltea: 0, tramos: enTramos(imagen.muestras.length, Math.round(porSegundo / 2)), claves, medida: [ancho, alto],
      describe: caja("avc1", ceros(6), u16(1), ceros(16), u16(ancho), u16(alto), u32(0x480000), u32(0x480000), u32(0), u16(1), ceros(32), u16(0x18), u16(0xffff), caja("avcC", imagen.ajuste), caja("pasp", u32(1), u32(1))),
    },
  }];
  if (sonido) pistas.push({
    datos: sonido.muestras,
    pista: {
      numero: 2, reloj: sonido.frecuencia, paso: POR_PAQUETE, pesos: sonido.muestras.map((x) => x.length), saltea: sonido.relleno, tramos: enTramos(sonido.muestras.length, Math.round(sonido.frecuencia / POR_PAQUETE / 2)), claves: null, medida: null,
      describe: caja("mp4a", ceros(6), u16(1), ceros(8), u16(sonido.canales), u16(16), ceros(4), u32(sonido.frecuencia * 65536),
        llena("esds", 0, 0, descriptor(3, u16(2), [0], descriptor(4, [0x40, 0x15], [0, 0, 0], u32(128_000), u32(128_000), descriptor(5, sonido.ajuste)), descriptor(6, [2])))),
    },
  });

  // Cada tramo, en el orden en que va en el archivo: medio segundo de imagen, medio de sonido.
  const orden: { pista: number; datos: Uint8Array[] }[] = [], va = pistas.map(() => 0), mas = Math.max(...pistas.map((p) => p.pista.tramos.length));
  for (let i = 0; i < mas; i++) pistas.forEach(({ pista, datos }, k) => {
    const n = pista.tramos[i];
    if (n === undefined) return;
    const desde = va[k] ?? 0;
    orden.push({ pista: k, datos: datos.slice(desde, desde + n) });
    va[k] = desde + n;
  });
  const cabeza = caja("ftyp", letras("isom"), u32(0x200), letras("isomiso2avc1mp41"));
  const indice = (empieza: number): Uint8Array => {
    const lugares: number[][] = pistas.map(() => []);
    let aca = empieza;
    for (const t of orden) {
      (lugares[t.pista] as number[]).push(aca);
      aca += largo(t.datos);
    }
    return caja("moov",
      llena("mvhd", 0, 0, u32(0), u32(0), u32(MILES), u32(duracion), u32(0x10000), u16(0x100), ceros(10), MATRIZ, ceros(24), u32(pistas.length + 1)),
      ...pistas.map(({ pista }, k) => trak(pista, duracion, lugares[k] as number[])));
  };
  // El índice mide lo mismo con cualquier número adentro: primero se mide y después se escribe.
  const empieza = cabeza.length + indice(0).length + 8, cuerpo = orden.flatMap((t) => t.datos);
  return unir([cabeza, indice(empieza), u32(8 + largo(cuerpo)), letras("mdat"), ...cuerpo]);
}
