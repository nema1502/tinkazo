/**
 * Dónde va cada cosa en la escena de quien ganó (#773): la placa con el nombre, la tarima, el QR y el lugar de los botones. Puro,
 * para medirlo en cualquier pantalla sin abrir ninguna: el celular parado y acostado, la tableta, la laptop, el televisor y 4K.
 *
 * El nombre va siempre entero, en los renglones que haga falta y tan grande como entre.
 */

export interface Caja {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Cuánto mide un texto de ancho, en píxeles, con la letra más gruesa a `px`. */
export type Medir = (texto: string, px: number) => number;

export interface Disposicion {
  readonly retrato: boolean;
  /** Cuánto se agranda lo que se dibuja: 1 en la laptop y en un celular común. */
  readonly escala: number;
  readonly placa: Caja;
  readonly radio: number;
  /** El borde de abajo de la placa. */
  readonly canto: number;
  readonly padX: number;
  readonly padY: number;
  /** Las letras de los dos renglones: qué ganó y quién. */
  readonly g1: number;
  readonly g2: number;
  readonly renglones: readonly string[];
  /** La línea de base del primer renglón del nombre. */
  readonly nombreY: number;
  /** El renglón chico de abajo del nombre, en el celular parado. */
  readonly pie: { readonly y: number; readonly px: number } | null;
  /** Lo que tiene el texto, sin el lugar del QR. */
  readonly anchoLibre: number;
  /** El QR en la placa, con su borde blanco. En el celular parado va aparte y acá no hay. */
  readonly qr: Caja | null;
  /** Donde está parada la gente. Su piso es el borde de la placa. */
  readonly tarima: Caja;
  /** Cuánto mide una celda de quien ganó. */
  readonly figura: number;
  /** Desde dónde van los botones, y el alto de cada uno. */
  readonly botones: { readonly y: number; readonly alto: number };
}

const acotar = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Todas las maneras de partir un nombre en hasta `n` renglones, sin cortar palabras. */
function particiones(palabras: readonly string[], n: number): string[][] {
  if (n === 1 || palabras.length === 1) return [[palabras.join(" ")]];
  const salida = particiones(palabras, 1);
  for (let i = 1; i < palabras.length; i++) for (const resto of particiones(palabras.slice(i), n - 1)) salida.push([palabras.slice(0, i).join(" "), ...resto]);
  return salida;
}

/**
 * El nombre en renglones: los que lo dejan más grande. Con la misma letra gana el que usa menos renglones y los deja más parejos.
 * `alto` es lo que hay para todos juntos y `tope` la letra más grande de un renglón.
 */
export function renglonesDelNombre(nombre: string, ancho: number, alto: number, tope: number, medir: Medir, maximo = 3): { renglones: string[]; px: number } {
  // Un nombre de muchas palabras se junta en hasta ocho pedazos: probar todas las particiones no puede tardar.
  let palabras = nombre.trim().split(/\s+/).filter(Boolean);
  while (palabras.length > 8) {
    const i = palabras.reduce((m, p, j) => (j < palabras.length - 1 && (p + palabras[j + 1]).length < (palabras[m] as string).length + (palabras[m + 1] as string).length ? j : m), 0);
    palabras = [...palabras.slice(0, i), `${palabras[i]} ${palabras[i + 1]}`, ...palabras.slice(i + 2)];
  }
  if (!palabras.length) return { renglones: [""], px: Math.min(tope, alto) };
  const mide = new Map<string, number>(), de = (s: string): number => {
    const hay = mide.get(s) ?? medir(s, 100);
    mide.set(s, hay);
    return hay;
  };
  let mejor: { renglones: string[]; px: number; vale: number } | null = null;
  for (const renglones of particiones(palabras, Math.min(maximo, palabras.length))) {
    const anchos = renglones.map(de), mayor = Math.max(...anchos, 1);
    const px = Math.floor(Math.min(tope, (ancho / mayor) * 100, alto / (renglones.length * 0.97)));
    const vale = px * 1000 - renglones.length * 40 - (mayor - Math.min(...anchos)) / 10;
    if (!mejor || vale > mejor.vale) mejor = { renglones, px, vale };
  }
  return mejor ?? { renglones: [nombre], px: tope };
}

/** La pantalla está parada, como un celular. */
export const esRetrato = (W: number, H: number): boolean => H > W * 1.05;

/** `retrato`: cómo está la pantalla de verdad, si la escena ocupa solo una parte. */
export function disponer(d: { nombre: string; conQr: boolean; pie?: string; ejemplo?: boolean; retrato?: boolean | undefined }, W: number, H: number, medir: Medir): Disposicion {
  const retrato = d.retrato ?? esRetrato(W, H), bajo = !retrato && H <= 520;
  const escala = retrato ? acotar(Math.min(W / 390, H / 760), 0.8, 4) : acotar(Math.min(H / 768, W / 1100), 0.55, 4);
  const lado = retrato ? Math.max(14, W * 0.036) : W * 0.05;
  const padX = retrato ? 18 * escala : bajo ? 18 : H * 0.036, padY = retrato ? 12 * escala : bajo ? 7 : H * 0.014, padAbajo = retrato ? 16 * escala : bajo ? 9 : H * 0.02;
  const g1 = retrato ? 22 * escala : bajo ? 18 : H * 0.037, canto = (bajo ? 6 : 10) * Math.min(escala, 2.4);
  const w = W - 2 * lado;
  const alto = retrato ? acotar(60 * escala, 52, 96) : bajo ? 46 : Math.max(52, H * 0.075);
  // En el celular parado los botones van en dos renglones.
  const abajo = retrato ? alto + Math.max(58, alto * 0.95) + 12 * escala + 14 * escala : alto + Math.max(8, H * 0.026);
  const paraElNombre = retrato ? H * 0.17 : H * (bajo ? 0.215 : 0.185);
  // El renglón de abajo del nombre, con la letra más grande que entra y nunca menos de 14.
  const pie = retrato && d.pie ? Math.max(14, Math.min(17 * escala, ((w - 2 * padX) / medir(d.pie, 100)) * 100)) : 0, altoPie = pie * 1.5;
  const armar = (altoDelNombre: number): Omit<Disposicion, "tarima" | "figura"> => {
    const altoDePlaca = padY + g1 * 1.2 + altoDelNombre + altoPie + padAbajo;
    // El QR mide el alto de la placa, así el nombre se queda con todo lo demás.
    const ladoQr = d.conQr && !retrato ? altoDePlaca - 2 * H * 0.018 : 0, delQr = ladoQr ? ladoQr + H * 0.03 : 0;
    const anchoLibre = w - 2 * padX - delQr;
    const { renglones, px } = renglonesDelNombre(d.nombre, anchoLibre, altoDelNombre, retrato ? 64 * escala : H * (bajo ? 0.14 : 0.13), medir, retrato ? 3 : 2);
    // Un nombre corto no deja la placa vacía: se achica a lo que ocupa, salvo que el QR pida su lugar.
    const ocupa = Math.max(renglones.length * px * 0.97, ladoQr ? altoDelNombre : 0), h = padY + g1 * 1.2 + ocupa + altoPie + padAbajo;
    const y = Math.min(retrato ? H * (H < 700 ? 0.5 : 0.56) : H * (bajo ? 0.5 : 0.6), H - abajo - canto - h - (retrato ? 16 * escala : H * 0.02));
    const placa = { x: lado, y, w, h }, bloque = renglones.length * px * 0.97;
    return {
      retrato, escala, placa, radio: (bajo ? 13 : 18) * Math.min(escala, 2.4), canto, padX, padY, g1, g2: px, renglones, anchoLibre,
      pie: pie ? { y: y + h - padAbajo * 0.9, px: pie } : null,
      nombreY: y + padY + g1 * 1.2 + (ocupa - bloque) / 2 + px * 0.8,
      qr: ladoQr ? { x: lado + w - ladoQr - H * 0.018, y: y + H * 0.018, w: ladoQr, h: ladoQr } : null,
      botones: { y: H - abajo, alto },
    };
  };
  const base = armar(paraElNombre), { y } = base.placa;
  // La tarima ocupa todo lo de arriba, con un poco de aire: ahí la persona levanta su premio.
  const altoTarima = Math.min(y - (retrato && d.ejemplo ? 72 : H * 0.012), H * (retrato ? 0.5 : 0.6)), tarima = { x: retrato ? 0 : W * 0.02, y: y + 2 - altoTarima, w: retrato ? W : W * 0.96, h: altoTarima };
  return { ...base, tarima, figura: Math.min((altoTarima * 0.97) / 92, (tarima.w * (retrato ? 0.92 : 0.44)) / 76) };
}
