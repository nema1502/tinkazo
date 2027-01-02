/**
 * Dónde va cada cosa en la escena de quien ganó (#773): la placa con el nombre, la tarima, el QR y el lugar de los botones. Puro,
 * para medirlo en cualquier pantalla sin abrir ninguna: el celular parado y acostado, la tableta, la laptop, el televisor y 4K.
 *
 * El nombre va siempre entero, en los renglones que haga falta y tan grande como entre. Lo que se lleva, también: si no entra al lado
 * de Ganó, baja a su propio renglón.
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
  /** El margen de la pantalla, donde empiezan los botones. */
  readonly lado: number;
  /** Las letras de los dos renglones: qué ganó y quién. */
  readonly g1: number;
  readonly g2: number;
  readonly renglones: readonly string[];
  /** La línea de base del primer renglón del nombre. */
  readonly nombreY: number;
  /** El renglón chico de abajo del nombre, en el celular parado. Que quedó sin sello, en cualquier pantalla y en los renglones que haga falta. `y`, la línea de base del primero. */
  readonly pie: { readonly renglones: readonly string[]; readonly y: number; readonly px: number } | null;
  /** Lo que tiene el texto, sin el lugar del QR. */
  readonly anchoLibre: number;
  /** Lo que se lleva, debajo de Ganó y arriba del nombre, si no entraba al lado. `y`, la línea de base del primer renglón. */
  readonly premio: { readonly renglones: readonly string[]; readonly px: number; readonly y: number } | null;
  /** El QR en la placa, con su borde blanco. En el celular parado va aparte y acá no hay. */
  readonly qr: Caja | null;
  /** Donde está parada la gente. Su piso es el borde de la placa. */
  readonly tarima: Caja;
  /**
   * En el mundo del juego, hasta dónde llega cada cosa que tapa arriba a la izquierda. Parada, el QR. Acostada, el aviso del ejemplo, el logo y el
   * nombre del evento. En un celular acostado van aparte el aviso, y lo que va debajo de él, que es mucho más angosto.
   */
  readonly esquinas: readonly { readonly w: number; readonly h: number }[];
  /** Cuánto mide una celda de quien ganó. */
  readonly figura: number;
  /** Lo que se le dice en grande a quien mira, si ganó: el medio y la línea de base. */
  readonly titular: { readonly x: number; readonly y: number; readonly px: number } | null;
  /** Desde dónde va el nombre del evento. Afuera de la pantalla si no hay, o si la persona se quedaría sin lugar. */
  readonly evento: number;
  /** Desde dónde van los botones, y el alto de cada uno. */
  readonly botones: { readonly y: number; readonly alto: number };
}

const acotar = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Las letras como las ve una persona: una tilde suelta o un emoji compuesto no se parten. */
export const letras = (texto: string): string[] => {
  const S = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  return S ? [...new S(undefined, { granularity: "grapheme" }).segment(texto)].map((x) => x.segment) : [...texto];
};

/** Dónde sigue una palabra cortada: el pedazo de al lado va sin espacio, y en la pantalla no se ve ninguna marca. */
const CORTE = "\u2060";
const sinCortes = (s: string): string => s.split(`${CORTE} `).join("").split(CORTE).join("");

/** Una palabra en `n` pedazos parejos, cortada donde ya tiene un guion o un punto si hay uno cerca. */
function enPedazos(palabra: string, n: number): string[] {
  const l = letras(palabra), parte = l.length / n, cortes = [0];
  for (let i = 1; i < n; i++) {
    const justo = Math.round(i * parte);
    let mejor = justo, lejos = parte * 0.4;
    for (let j = 1; j < l.length; j++) {
      if (!/[-_.@/]/.test(l[j - 1] as string) || Math.abs(j - justo) >= lejos) continue;
      mejor = j;
      lejos = Math.abs(j - justo);
    }
    cortes.push(mejor);
  }
  return cortes.map((c, i) => l.slice(c, cortes[i + 1]).join("")).filter(Boolean).map((p, i, todos) => (i < todos.length - 1 ? p + CORTE : p));
}

/** Todas las maneras de partir un nombre en hasta `n` renglones, sin cortar las palabras que recibe. */
function particiones(palabras: readonly string[], n: number): string[][] {
  if (n === 1 || palabras.length === 1) return [[palabras.join(" ")]];
  const salida = particiones(palabras, 1);
  for (let i = 1; i < palabras.length; i++) for (const resto of particiones(palabras.slice(i), n - 1)) salida.push([palabras.slice(0, i).join(" "), ...resto]);
  return salida;
}

/** Cuánto queda de la letra más grande cuando el nombre va en un renglón menos: con esto o más, se prefiere el renglón menos. */
const OTRO_RENGLON = 0.84;
/**
 * El nombre en renglones: los que lo dejan más grande. Con la misma letra gana el que usa menos renglones y los deja más parejos.
 * `alto` es lo que hay para todos juntos y `tope` la letra más grande de un renglón.
 *
 * Ninguna palabra se corta, salvo una tan larga que dejaría el nombre ilegible desde el fondo: esa sigue en el renglón de abajo. Un
 * usuario de más de veinte letras se corta también antes de eso, si así el nombre queda bastante más grande.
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
  let mejor = { renglones: [nombre], px: 0, vale: -Infinity };
  const probar = (suyas: readonly string[]): void => {
    const porCantidad: (typeof mejor)[] = [];
    for (const partido of particiones(suyas, Math.min(maximo, suyas.length))) {
      const renglones = partido.map(sinCortes), anchos = renglones.map(de), mayor = Math.max(...anchos, 1);
      const px = Math.floor(Math.min(tope, (ancho / mayor) * 100, alto / (renglones.length * 0.97)));
      // Con cuatro palabras, los nombres van arriba y los apellidos abajo aunque otro corte dé una letra apenas más grande.
      const deAPares = suyas.length === 4 && renglones.length === 2 && renglones[0]?.split(" ").length === 2 ? px * 60 : 0;
      const vale = px * 1000 + deAPares - (mayor - Math.min(...anchos)) / 10, hay = porCantidad[renglones.length];
      if (!hay || vale > hay.vale) porCantidad[renglones.length] = { renglones, px, vale };
    }
    // Un renglón más tiene que agrandar la letra de verdad: si no, el nombre se lee mejor junto.
    for (const corte of porCantidad) if (corte && corte.px * OTRO_RENGLON > mejor.px) mejor = corte;
  };
  probar(palabras);
  const piso = Math.max(16, tope * 0.4), enteras = palabras, entero = mejor;
  const pisoDe = (p: string): number => (!p.includes(" ") && letras(p).length > 20 ? Math.max(piso, tope * 0.7) : piso);
  const cortables = new Set(enteras.filter((p) => (de(p) * pisoDe(p)) / 100 > ancho));
  if (cortables.size) for (let n = 2; n <= maximo; n++) probar(enteras.flatMap((p) => (cortables.has(p) ? enPedazos(p, n) : [p])));
  // Cortar una palabra que ya se leía, solo si vale la pena.
  if (entero.px >= piso && mejor.px < entero.px * 1.25) mejor = entero;
  return { renglones: mejor.renglones, px: mejor.px };
}

/** Un texto chico en los renglones que haga falta para que entre a `px`, parejos y sin cortar palabras. Tres como mucho. Si son dos frases y entran, una en cada renglón. */
function renglonesDelPie(texto: string, ancho: number, px: number, medir: Medir): string[] {
  const mayor = (r: readonly string[]): number => Math.max(...r.map((x) => medir(x, px)));
  const todas = particiones(texto.split(" "), 3).sort((a, b) => a.length - b.length || mayor(a) - mayor(b));
  const entran = todas.filter((r) => mayor(r) <= ancho), porFrase = entran.find((r) => r.length === entran[0]?.length && r.slice(0, -1).every((x) => x.endsWith(".")));
  return porFrase ?? entran[0] ?? (todas[todas.length - 1] as string[]);
}

/** Lo que baja cada renglón del pie, contra su letra. */
export const ENTRE_RENGLONES_DEL_PIE = 1.2;

/** La pantalla está parada, como un celular. */
export const esRetrato = (W: number, H: number): boolean => H > W * 1.05;

/** Lo que se lleva, en `maximo` renglones como mucho y con letra que se lea. Si ni así entra, pierde el medio. */
function renglonesDelPremio(escrito: string, ancho: number, g1: number, medir: Medir, maximo: number): { renglones: string[]; px: number } {
  // Un premio solo se sella como se escribió, también con dos espacios seguidos o uno duro: acá se corta contando uno entre palabra y palabra.
  const nombre = escrito.trim().replace(/\s+/g, " ");
  const tope = g1 * 0.95, uno = Math.floor(Math.min(tope, (ancho / medir(nombre, 100)) * 100));
  if (uno >= Math.max(16, g1 * 0.72)) return { renglones: [nombre], px: uno };
  // Un renglón más recién cuando en dos no se lee.
  for (let en = 2; en <= Math.min(3, maximo); en++) {
    const r = renglonesDelNombre(nombre, ancho, g1 * 3, tope, medir, en);
    if (r.px >= 16) return r;
  }
  // En el último renglón va el final: ahí suele estar el monto, y lo que se corta es el medio.
  const renglones: string[] = [], sobra = (x: string): boolean => medir(x, 16) > ancho && x.includes(" ");
  let queda = nombre;
  while (renglones.length < maximo - 1 && sobra(queda)) {
    let r = queda;
    while (sobra(r)) r = r.slice(0, r.lastIndexOf(" "));
    renglones.push(r);
    queda = queda.slice(r.length + 1);
  }
  while (sobra(queda)) queda = queda.replace(/^\S+ /, "…");
  renglones.push(queda);
  return { renglones, px: 16 };
}

/** Lo que mide Ganó con el dibujo del premio y el aire de los dos, antes de decir cuál es: lo mismo que pinta la placa. */
export const ANTES_DEL_PREMIO = { trasElRotulo: 0.36, dibujo: 1.5, trasElDibujo: 0.24 } as const;

/** El alto del logo de quien organiza. En la pantalla grande es más grande que nuestra firma. En el celular parado le deja su lugar a la persona. */
export const altoDelLogo = (H: number, parado = false): number => Math.max(28, H * (parado ? 0.07 : 0.1));
/** Lo que ocupa nuestra firma, debajo del logo. */
const FIRMA = 26;
/**
 * Lo más ancho que es un logo (`LOGO_PROPORCION`), con su placa y con lugar para la firma, contra su alto. Hasta dónde llega el aviso
 * de arriba de él. Y lo más a la derecha que empieza en un celular acostado, con la muesca de
 * ese lado: los que la tienen son más del doble de anchos que altos.
 */
const LOGO_A_LO_ANCHO = 3.6, AVISO = 72, TRAS_LA_MUESCA = 62;
/** Hasta dónde llega el botón de cerrar en el celular parado, con su aire. */
const CERRAR = 64;
/** La letra de al lado del QR, y cuántas veces ella hace falta a lo ancho para que se lea. */
export const letraDelQr = (H: number): number => Math.max(16, H * 0.027);
export const LETRA_DEL_QR = 11;

export interface QueSeDispone {
  readonly nombre: string;
  readonly conQr: boolean;
  readonly pie?: string;
  /** El pie dice que el sorteo quedó sin sello: no se calla nunca. */
  readonly sinSello?: boolean | undefined;
  readonly ejemplo?: boolean;
  /** Con el logo de quien organiza: en el celular parado va arriba, y la persona con su premio le deja lugar. */
  readonly logo?: boolean;
  /** El nombre del evento, que va arriba (`../../evento-ahora/cinta.css`). */
  readonly evento?: string | undefined;
  /** El primer renglón de la placa: Ganó, lo que se lleva y cuál de los iguales es. */
  readonly premio?: { readonly rotulo: string; readonly nombre: string; readonly cual: string } | null;
  /** Arriba de todo y en grande, para quien mira y ganó. */
  readonly titular?: string | undefined;
  /** Cómo está la pantalla de verdad, si la escena ocupa solo una parte. */
  readonly retrato?: boolean | undefined;
  /** Atrás sigue el mundo del juego: acostada, la placa mide lo que ocupa y baja un poco, para que se lo vea. */
  readonly enElMundo?: boolean | undefined;
  /** Cuánto ocupa desde abajo lo que la página pone encima, si ya lo midió. */
  readonly abajo?: number | undefined;
  /** Lo que ocupa arriba la muesca del teléfono, si la página llega hasta ahí: Cerrar, el QR y el logo empiezan debajo. */
  readonly muesca?: number | undefined;
}

/** El renglón de arriba del celular de quien mira: el cartel de en vivo, si entra, a la izquierda, y el parlante a la derecha (vivo.css). */
const RENGLON = 62, EN_VIVO = 126, PARLANTE = 72;
/** Lo menos que se le deja a la persona con su premio, para que lo de arriba vaya en su propio renglón. */
const LA_PERSONA = 170;
/** Y lo menos en un celular parado, entre las dos cosas de arriba. Con menos no va: Ganaste ya lo dice la placa, y la fiesta es de ella. */
const LO_MENOS = 110;
/** Al costado de ella y no arriba, la letra más chica que se lee de un vistazo y el aire con lo que tiene al lado. */
const AL_LADO = 26, AIRE = 12;
/** `baja`: lo que la muesca corre para abajo a ese renglón. */
function dondeVaElTitular(texto: string, W: number, piso: number, retrato: boolean, medir: Medir, baja: number): { x: number; y: number; px: number; hasta: number } | null {
  const renglon = RENGLON + baja, de100 = medir(texto, 100), solo = Math.floor(Math.min(((W * 0.88) / de100) * 100, 96, piso * 0.2));
  if (retrato && piso - renglon - solo * 1.1 >= LA_PERSONA) return { x: W / 2, y: renglon + solo * 0.86, px: solo, hasta: renglon + solo * 1.1 };
  if (retrato ? piso - renglon < LO_MENOS : piso - renglon < LA_PERSONA) {
    if (retrato) return null;
    // Acostado sobra ancho y falta alto: va a la derecha de ella, que se queda con todo. Debajo del parlante si hay lugar, o a su izquierda.
    const desde = W / 2 + (piso * 0.97 * 76) / 92 / 2 + AIRE, cabe = (hasta: number, alto: number): number => Math.floor(Math.min(((hasta - desde) / de100) * 100, alto * 0.8, 64));
    const abajo = cabe(W - AIRE, piso - renglon), arriba = cabe(W - PARLANTE - AIRE, piso - AIRE), deAbajo = abajo >= arriba, px = Math.max(abajo, arriba);
    if (px < AL_LADO) return null;
    const medio = deAbajo ? (renglon + piso) / 2 : (AIRE + piso) / 2;
    return { x: (desde + W - AIRE - (deAbajo ? 0 : PARLANTE)) / 2, y: medio + px * 0.36, px, hasta: 0 };
  }
  // No hay tanto alto: entre las dos cosas de arriba. En uno muy angosto el cartel de en vivo no está.
  const izq = W < 380 ? 14 : EN_VIVO, der = retrato ? PARLANTE : EN_VIVO, px = Math.floor(Math.min(((W - izq - der) / de100) * 100, 46));
  return { x: retrato ? izq + (W - izq - der) / 2 : W / 2, y: baja + RENGLON / 2 + 5 + px * 0.34, px, hasta: renglon };
}

export function disponer(d: QueSeDispone, W: number, H: number, medir: Medir): Disposicion {
  const retrato = d.retrato ?? esRetrato(W, H), bajo = !retrato && H <= 520;
  const escala = retrato ? acotar(Math.min(W / 390, H / 760), 0.8, 4) : acotar(Math.min(H / 768, W / 1100), 0.55, 4);
  const lado = retrato ? Math.max(14, W * 0.036) : W * 0.05;
  const padX = retrato ? 18 * escala : bajo ? 18 : H * 0.036, padY = retrato ? 12 * escala : bajo ? 7 : H * 0.014, padAbajo = retrato ? 16 * escala : bajo ? 9 : H * 0.02;
  const g1 = retrato ? 22 * escala : bajo ? 18 : H * 0.037, canto = (bajo ? 6 : 10) * Math.min(escala, 2.4);
  const w = W - 2 * lado;
  // Con el zoom al doble queda a la vista solo la tecla, y lo demás debajo (despues.css): el lugar es de lo que ganó.
  const agrandada = retrato && W <= 260 && H <= 480;
  const alto = agrandada ? 46 : retrato ? acotar(60 * escala, 52, 96) : bajo ? 46 : Math.max(52, H * 0.075);
  // En el celular parado los botones van en dos renglones.
  const reservado = agrandada ? 62 : retrato ? alto + Math.max(58, alto * 0.95) + 26 * escala : alto + Math.max(8, H * 0.026);
  // Si lo de abajo ya se midió y ocupa más, la placa sube.
  const abajo = Math.max(reservado, d.abajo ?? 0);
  const paraElNombre = retrato ? H * 0.17 : H * (bajo ? 0.215 : 0.185);
  // El renglón de abajo del nombre, con la letra más grande que entra y nunca menos de 14. Si ni así entra, no va: el lugar es de ella. Que
  // quedó sin sello va siempre, y donde no entra baja a otro renglón: con el zoom al doble, apretado en uno no se leía.
  const pie = d.pie && (d.sinSello || (retrato && !agrandada && medir(d.pie, 14) <= w - 2 * padX)) ? acotar(17 * escala, 14, ((w - 2 * padX) / medir(d.pie, 100)) * 100) : 0;
  const delPie = pie ? renglonesDelPie(d.pie as string, w - 2 * padX + 0.5, pie, medir) : [], bajaElPie = Math.max(0, delPie.length - 1) * ENTRE_RENGLONES_DEL_PIE * pie, altoPie = pie * 1.5 + bajaElPie;
  const armar = (altoDelNombre: number, delPremio: number): Omit<Disposicion, "tarima" | "figura" | "titular" | "esquinas" | "evento"> => {
    const base = padY + g1 * 1.2 + altoPie + padAbajo, altoDePlaca = base + altoDelNombre;
    // El QR mide el alto de la placa, así el nombre se queda con todo lo demás.
    const ladoQr = d.conQr && !retrato ? altoDePlaca - 2 * H * 0.018 : 0, delQr = ladoQr ? ladoQr + H * 0.03 : 0;
    const anchoLibre = w - 2 * padX - delQr;
    const p = d.premio, { trasElRotulo, dibujo, trasElDibujo } = ANTES_DEL_PREMIO;
    const alLado = p ? medir(p.rotulo, g1) + g1 * (trasElRotulo + dibujo + trasElDibujo) + medir(p.cual ? `${p.nombre} ${p.cual}` : p.nombre, g1) : 0;
    const suyos = p && alLado > anchoLibre ? renglonesDelPremio(p.nombre, anchoLibre, g1, medir, delPremio) : null;
    const altoPremio = suyos ? (suyos.renglones.length * 1.15 + 0.15) * suyos.px : 0;
    const { renglones, px } = renglonesDelNombre(d.nombre, anchoLibre, altoDelNombre, retrato ? 64 * escala : H * (bajo ? 0.14 : 0.13), medir, retrato ? 3 : 2);
    // La tilde de Óscar sube más que sus letras: sin este aire pisaba el renglón de Ganó.
    const tilde = /[À-Ý]/.test(d.nombre) ? px * 0.16 : 0;
    // Un nombre corto no deja la placa vacía: se achica a lo que ocupa, salvo que el QR pida su lugar.
    const bloque = renglones.length * px * 0.97, ocupa = Math.max(bloque + tilde, ladoQr ? altoDelNombre : 0), h = base + altoPremio + ocupa;
    const y = Math.min(retrato ? H * (H < 700 ? 0.5 : 0.56) : H * (bajo ? (d.enElMundo ? 0.58 : 0.5) : d.enElMundo ? 0.7 : 0.6), H - abajo - canto - h - (retrato ? 16 * escala : H * 0.02));
    const primero = p && !suyos ? alLado : p ? medir(p.rotulo, g1) + g1 * (trasElRotulo + dibujo) + medir(p.cual, g1) : g1 * 4;
    const dice = Math.max(0, ...delPie.map((r) => medir(r, pie)), ...renglones.map((r) => medir(r, px)), ...(suyos ? suyos.renglones.map((r) => medir(r, suyos.px)) : []));
    // Al lado del QR van Comprobalo y entre cuántos salió, y acostada no se leen en ningún otro lugar.
    const suLetra = ladoQr ? LETRA_DEL_QR * letraDelQr(H) + 1 : 0;
    const suya = d.enElMundo && !retrato ? Math.min(w, Math.max(H * 0.62, primero, dice + suLetra) + 2 * padX + delQr) : w, x = lado + (w - suya) / 2;
    const placa = { x, y, w: suya, h };
    return {
      retrato, escala, placa, radio: (bajo ? 13 : 18) * Math.min(escala, 2.4), canto, padX, padY, lado, g1, g2: px, renglones, anchoLibre: suya - 2 * padX - delQr,
      pie: pie ? { renglones: delPie, y: y + h - padAbajo * 0.9 - bajaElPie, px: pie } : null,
      premio: suyos && { ...suyos, y: y + padY + g1 * 1.2 + suyos.px * 0.95 },
      nombreY: y + padY + g1 * 1.2 + altoPremio + (ocupa - bloque + tilde) / 2 + px * 0.8,
      qr: ladoQr ? { x: x + suya - ladoQr - H * 0.018, y: y + (h - ladoQr) / 2, w: ladoQr, h: ladoQr } : null,
      botones: { y: H - abajo, alto },
    };
  };
  // Parado, un premio que no entra en dos renglones usa hasta cuatro y la placa crece hacia arriba, pero no hasta quedar debajo del QR. Menos
  // de dos, nunca: en uno quedaba solo el final, y no se sabía qué se ganó.
  const baja = Math.max(0, (d.muesca ?? 0) - 12);
  let n = retrato ? 4 : 2, base = armar(paraElNombre, n);
  while (d.conQr && n > 2 && base.placa.y < baja + 12 + 92 * escala) base = armar(paraElNombre, --n);
  const { y } = base.placa;
  // La tarima ocupa todo lo de arriba, con un poco de aire: ahí la persona levanta su premio.
  // Parado, Cerrar está siempre arriba a la derecha: en el mundo del juego la gente empieza debajo.
  const titular = d.titular ? dondeVaElTitular(d.titular, W, y, retrato, medir, baja) : null;
  // Las medidas del QR del celular parado, del logo y del aviso, en dos renglones, son las de show.css, y la del nombre del evento, 1,9 veces
  // su letra, la de su hoja. Parado va en su renglón, debajo del QR y del logo, y la persona empieza debajo de él. Si así no se la ve, no va.
  // En cuadritos ella, con su premio en alto, llega a dos tercios de la tarima: se agranda, y queda igual debajo de él. Acostado va a la
  // izquierda, y su hoja lo corta antes de donde empieza ella.
  const alQr = 20 + 92 * escala, logo = d.logo ? 14 + altoDelLogo(H, retrato) + (retrato ? FIRMA : Math.max(FIRMA, H * 0.032)) : 0, bajoElAviso = (d.ejemplo ? AVISO : 0) + logo;
  const ey = retrato ? baja + alQr : Math.max(14, logo + 4), letra = acotar(W * 0.015, 16, 30), eh = 1.9 * letra, conEvento = d.evento && (!retrato || y - ey - eh > LO_MENOS);
  const arriba = titular ? titular.hasta : retrato ? Math.max(conEvento ? y - (y - ey - eh - 4) * (d.enElMundo ? 1 : 1.35) : 0, baja + Math.max(d.enElMundo ? CERRAR : 0, bajoElAviso)) : 0;
  const altoTarima = Math.max(0, Math.min(y - Math.max(arriba, H * 0.012), H * (retrato ? 0.5 : d.enElMundo ? 0.7 : 0.6))), tarima = { x: retrato ? 0 : W * 0.02, y: y + 2 - altoTarima, w: retrato ? W : W * 0.96, h: altoTarima };
  const figura = Math.min((altoTarima * 0.97) / 92, (tarima.w * (retrato ? 0.92 : 0.44)) / 76);
  // En un celular acostado el alto es poco: contar el logo tan ancho como el aviso dejaba un solo renglón de gente de ese lado, y cinco del otro.
  // El nombre del evento va debajo y a veces es más ancho: lo que mide su letra, hasta donde lo corta su hoja. Si falta uno, su parte da menos.
  const deLado = W > 2 * H ? TRAS_LA_MUESCA : 14, ancho = 14 + W * (d.ejemplo ? 0.38 : 0.34);
  const h = conEvento ? ey + eh : logo ? bajoElAviso : 14 + 3.4 * acotar(W * 0.016, 16, H * 0.024);
  const esquinas = !d.enElMundo ? []
    : retrato ? (d.conQr && !titular ? [{ w: alQr, h: alQr + baja }] : [])
    : bajo && (logo || conEvento) ? [...(d.ejemplo ? [{ w: ancho, h: AVISO }] : []), { w: Math.max(deLado + (logo - 14 - FIRMA) * LOGO_A_LO_ANCHO, Math.min(W / 2 - H * 0.29 - 12, deLado + medir(d.evento || "", letra) + 1.8 * letra + 0.2)), h }]
    : d.ejemplo || logo || conEvento ? [{ w: ancho, h }] : [];
  return { ...base, tarima, esquinas, evento: conEvento ? ey : -99, titular, figura };
}
