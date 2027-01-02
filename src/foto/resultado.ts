import {
  type Corte, type Figura, type Medidor, type Pieza, type Plan,
  base, CHICA, COLOR, DIRECCION, encajar, NOMBRE, partir, PREMIO, renglones, suelto, tinkazo, TITULO,
} from "./medir";
import { altoDeLaGente, type Caja, CARA, MARCO, noche, ponerGente, ponerPublico, type Quien } from "./escena";
import { BANDA, FIN, LADO, logoEnLaCuadrada, logoEnLaVertical, M, MV, PIE_DE_LA_VERTICAL } from "./lugar-del-logo";
import { marcaSobreLaNoche, type MarcaDeEmpresa } from "./marca";
import { cajaDeLaTela, type PiezaTela, telaEntre, type ZonaDeLaTela } from "./tela";

/**
 * La foto de un resultado, sin pintarla: qué dice, con qué letra y dónde va cada cosa.
 *
 * Son dos. La cuadrada, de 1080 por 1080, va al chat: ahí una foto alta se achica. La vertical, de 1080 por 1920, va a las historias,
 * con todo lo que importa entre 250 y 1670, donde ninguna aplicación pone sus botones encima.
 *
 * Es de noche siempre, con cualquier tema y en cualquier aparato. En el medio está quien ganó, levantando su premio, y debajo su
 * nombre enorme en una placa. El amarillo es solo de quien ganó: un orden de turnos y un Amigo secreto van en crema.
 *
 * Un nombre nunca se corta. Con una sola persona va completo, como se anotó. Con varias, si no entran, el primer nombre y el primer
 * apellido, y si alguno tampoco entra, más chico. Hasta diez van todas, y con más, las primeras y cuántas más.
 *
 * El QR no es parte de los datos: lo pide quien manda la foto (`conQr`), y solo en la cuadrada. La que se baja y la vertical las
 * ve cualquiera, y el enlace de hoy abre la lista entera.
 */

/** Un renglón de la foto: una persona, o un sorteo de un evento. */
export interface Fila {
  nombre: string;
  /** Formas más cortas del nombre, de la más larga a la más corta, para cuando no entra. Nunca un nombre cortado. */
  breves: string[];
  /** Más cortas todavía, para un grupo: solo si sin ellas no se ven todos los que ganaron. */
  deApuro?: string[];
  /** Su premio, debajo del nombre. */
  premio?: string;
  /** El dibujo que va adelante del renglón, si no es lo que levanta su persona: quien ganó dos premios levanta el mayor en los dos. */
  icono?: string;
  /** Adelante de su premio, en una caja: Sin sello, en el sorteo de un evento que no se selló. */
  etiqueta?: string;
  /** Las personas de este renglón que se dibujan. */
  quienes?: Quien[];
}

export interface Foto {
  /** Ganó, Ganaron, el nombre de un evento o de un orden de turnos. */
  titulo: string;
  /** Lo que dice el título cuando no se ven todos: Ganaron 24 personas. */
  tituloDeMuchos?: string;
  /** Con una sola persona, el título y su premio en una frase: Ganó una mochila. */
  frase?: string;
  /** Arriba a la derecha: De prueba, o Sin sello. */
  etiqueta?: string;
  /** El nombre del evento de este sorteo: va arriba de todo, entero. */
  evento?: string;
  /** Arriba del nombre: Ganaron, o Ganó. Lo lleva la foto de un evento, cuyo título es el nombre del evento y va arriba de todo. */
  rotulo?: string;
  filas: Fila[];
  /** En un evento con un renglón por persona, los mismos sorteos con uno cada uno: van si no se ven todas (`mas` cuenta sorteos). */
  porSorteo?: Fila[];
  /** Cada fila lleva adelante su número: los turnos, y los premios que no se sabe de quién son. */
  numeradas?: boolean;
  /** Es un orden de turnos: se ven los primeros ocho aunque entren más. */
  turnos?: boolean;
  /** Nadie ganó: un orden de turnos o un Amigo secreto. La placa y los personajes van en crema. */
  enCrema?: boolean;
  /** El premio de todos: Una mochila para cada uno. */
  premio?: string;
  /** Para los que no entran: y {n} más. */
  mas: string;
  /** El mismo cuando falta uno solo, si se dice distinto: y 1 sorteo más. */
  masDeUno?: string;
  /** 16 dic 2026 */
  fecha: string;
  /** Entre 60 personas. */
  entre: string;
  /** Las personas de la lista, en su orden: de ahí sale el público de los costados. */
  gente?: readonly string[];
  /** El premio son dólares digitales: la noche es un cielo con estrellas. */
  cielo?: boolean;
  /** La empresa que sortea: su marca arriba y su color en los rayos. */
  empresa?: MarcaDeEmpresa;
  /** El logo de una comunidad, abajo: cuánto mide de ancho por cada alto. */
  logo?: number;
  /**
   * Con un logo, la pancarta que va atrás de quienes ganaron. Si entra, el logo va ahí y no abajo ni arriba. `ancho`, cuánto mide por cada alto, y
   * `logo`, qué parte de ese alto es el logo. `enSuLugar`, qué parte del alto de su dibujo es logo en el lugar de siempre, sin el aire del archivo.
   */
  tela?: { readonly ancho: number; readonly logo: number; readonly enSuLugar: number };
}

/** Lo que se lee al pie mientras el resultado no tiene una dirección corta para escribir a mano. */
const SITIO = "tinkazo.app";

/** La letra más chica de un nombre que comparte la foto con otros. El celular muestra la foto a un tercio. */
export const PISO_DEL_NOMBRE = 50;
/** La de un nombre tan largo que ni en su forma breve entra en su renglón: se achica solo él. */
export const PISO_DE_UNO_LARGO = 30;
/** La letra más chica de lo demás. */
export const PISO = 38;
/** La letra más chica de lo que se ganó. */
export const PISO_DEL_PREMIO = 36;
/** Hasta cuántas personas van todas. Con más, esas menos una y cuántas más. */
export const A_LA_VISTA = 10;
/** Cuántos turnos se ven. */
const TURNOS_A_LA_VISTA = 8;

/** La letra de la etiqueta: la del premio, más gruesa. */
const FUERTE = { ...PREMIO, peso: 900 } as const;
const RENGLON = 0.96;
const RENGLON_DE_ARRIBA = 1.1;
const RENGLON_DEL_PREMIO = 1.14;
/** Entre lo de arriba y el primero de la lista. */
const AIRE_DE_LA_LISTA = 12;
/** El canto de la placa. */
const CANTO = 14;

/** "y 4 más", o "y 1 sorteo más". */
const cuantosMas = (f: Pick<Foto, "mas" | "masDeUno">, n: number): string => (n === 1 && f.masDeUno ? f.masDeUno : f.mas.replace("{n}", String(n)));

/** Lo que cambia entre las dos fotos. */
interface Medidas {
  /** El margen de los costados y el ancho que queda para el texto. */
  x: number;
  w: number;
  /** La letra de Ganó una mochila, y la más grande de un nombre solo. */
  arriba: number;
  nombre: number;
  /** El aire adentro de la placa. */
  aire: number;
  abajo: number;
  /** Cuánto más grande va todo que en la cuadrada, cuando son varios. */
  escala: number;
}

/** Algo ya medido: su alto y sus piezas una vez que se sabe dónde empieza. */
interface Bloque {
  alto: number;
  piezas: (y: number) => Pieza[];
}

/* ------------------------------------------------------------- la placa */

/** Hasta cuánto se achica la gente para que entre escrito lo que se lleva cada una. */
const MAS_CHICA = [0.85, 0.7, 0.55, 0.4, 0.3] as const;

/** Lo que va arriba de los nombres: la frase, o el título con el premio de todos al lado (o debajo, si no entra). */
function loDeArriba(medir: Medidor, frase: string, premio: string, { x, w, arriba }: Medidas): Bloque {
  const cortar = (texto: string, letra: typeof TITULO, tope: number): Corte => {
    const c = encajar(medir, texto, w, Infinity, { tope, piso: 44, maximo: 2, alto: 1, letra });
    // Un premio larguísimo usa los renglones que hagan falta, siempre con una letra que se lea.
    return c.renglones.length <= 2 ? c : { tam: 44, renglones: partir(medir, texto, w, 44, letra) };
  };
  const a = cortar(frase, TITULO, arriba);
  const tinta = COLOR.tinta;
  if (!premio) return { alto: a.renglones.length * a.tam * RENGLON_DE_ARRIBA, piezas: (y) => renglones(medir, "titulo", a, x, y, RENGLON_DE_ARRIBA, TITULO, tinta) };
  const tam = Math.max(44, Math.round(arriba * 0.88)), corrido = medir(frase, TITULO) * a.tam + a.tam * 0.36;
  if (a.renglones.length === 1 && corrido + medir(premio, PREMIO) * tam <= w) {
    return {
      alto: a.tam * RENGLON_DE_ARRIBA,
      piezas: (y) => [...renglones(medir, "titulo", a, x, y, RENGLON_DE_ARRIBA, TITULO, tinta), suelto(medir, "premio", premio, x + corrido, base(y, a.tam, RENGLON_DE_ARRIBA), tam, PREMIO, tinta)],
    };
  }
  const b = cortar(premio, PREMIO, tam), hasta = a.renglones.length * a.tam * RENGLON_DE_ARRIBA;
  return {
    alto: hasta + b.renglones.length * b.tam * RENGLON_DE_ARRIBA,
    piezas: (y) => [...renglones(medir, "titulo", a, x, y, RENGLON_DE_ARRIBA, TITULO, tinta), ...renglones(medir, "premio", b, x, y + hasta, RENGLON_DE_ARRIBA, PREMIO, tinta)],
  };
}

/** El nombre de una sola persona, lo más grande que entre en `h`: completo, o en su forma breve si ni con la letra más chica. */
function unNombre(medir: Medidor, fila: Fila, h: number, { x, w, nombre }: Medidas): Bloque & { tam: number } {
  const cortes = [fila.nombre, ...fila.breves].map((n) => encajar(medir, n, w, h, { tope: nombre, piso: PISO_DEL_NOMBRE, maximo: 6, alto: RENGLON, letra: NOMBRE }));
  const c = cortes.find((k) => k.tam >= PISO_DEL_NOMBRE && k.renglones.length * k.tam * RENGLON <= h + 1) ?? (cortes[cortes.length - 1] as Corte);
  return { tam: c.tam, alto: c.renglones.length * c.tam * RENGLON, piezas: (y) => renglones(medir, "nombre", c, x, y, RENGLON, NOMBRE, COLOR.tinta) };
}

/** Cómo va el premio de cada fila: escrito al lado del nombre, debajo, o solo su dibujo. */
type Modo = "al-lado" | "debajo" | "dibujo" | "sin";

interface Lista extends Bloque {
  tam: number;
  /** Cuántas filas se ven. */
  vistas: number;
  /** Lo que se lleva cada una va solo con su dibujo: escrito no entraba. */
  sinEscribir: boolean;
  /** Algún premio perdió palabras. */
  recortada: boolean;
}

/** Hasta dónde se cede para que entre un nombre: ninguno, su forma breve, o que se achique solo el que ni así entra. */
type Como = "completos" | "breves" | "achicados";
/** La letra más chica con la que se busca de cada manera, antes de ceder más. */
const PISO_DE: Readonly<Record<Como, number>> = { completos: PISO_DEL_NOMBRE + 4, breves: PISO_DEL_NOMBRE + 2, achicados: PISO_DEL_NOMBRE };

/** Desde qué letra los nombres completos ganan siempre. */
const BIEN_LEIDO = 60;

/** Los premios que pueden perder lo que repiten, y en cuántos renglones entra cada uno. */
interface Cortos {
  de: ReadonlyMap<string, Cortable>;
  renglones: 1 | 2;
}

/** La letra del premio de cada fila, que acompaña a la del nombre. */
const tamDelPremio = (tam: number, columnas: number): number => Math.max(columnas > 1 ? PISO_DEL_PREMIO : 44, Math.round(tam * 0.68));

/** Los pedazos de un premio: cada palabra, y un número con la de antes y la de después («de 500 Bs», «2 500 Bs»), que solo no dice qué es. */
const pedazos = (premio: string): string[] => premio.trim().replace(/\s+/gu, " ").match(/(?:\S+ (?=\S*\d))*\S*\d\S*(?: \S+)?|\S+/gu) ?? [];

/** Las palabras que solas no dicen qué es: «la playa» y «el salar» se apartan en «la» y «el», y lo que se gana es lo que sigue. */
const SOLA_NO_DICE = /^(?:el|la|los|las|lo|un|una|unos|unas|de|del|al?|en|con|por|para|y|e|o|su|tu|the|an|of|in|at|on|to|for|with|and|or|your)$/iu;

/** Un premio en pedazos, y los que no se le pueden sacar: el primero y donde se aparta de cada uno de los otros premios de la foto, hasta la palabra que lo dice. */
interface Cortable {
  dice: string[];
  quedan: ReadonlySet<number>;
  /** Cómo termina también lo distingue de otro. Si todos terminan igual, ese lugar es de lo que se gana. */
  final: boolean;
}
function cortables(filas: readonly Fila[]): Map<string, Cortable> {
  const todos = new Map(filas.flatMap(({ premio }) => (premio ? [[premio, pedazos(premio)] as const] : [])));
  return new Map([...todos].map(([premio, dice]) => {
    const quedan = new Set([0]);
    for (const otro of todos.values()) {
      let i = dice.findIndex((p, k) => p.toLowerCase() !== otro[k]?.toLowerCase());
      if (i < 0) continue;
      quedan.add(i);
      while (SOLA_NO_DICE.test(dice[i] ?? "") && i < dice.length - 1) quedan.add(++i);
    }
    const final = [...todos.values()].some((otro) => otro[otro.length - 1]?.toLowerCase() !== dice[dice.length - 1]?.toLowerCase());
    return [premio, { dice, quedan, final }];
  }));
}

/**
 * Un premio que no entra entero en `maximo` renglones: pierde lo que repite de los demás, y los puntos dicen dónde. Quedan siempre su comienzo
 * y lo que lo distingue («Un fin de semana… lago Titicaca», «Vale… de 500 Bs…»), así dos premios distintos nunca se leen iguales. En lo que
 * sobra entran sus números, cómo termina si no es igual en todos, y las palabras que siguen al comienzo. Null si ni lo que lo distingue entra.
 */
function sinLoQueRepite(medir: Medidor, { dice, quedan, final }: Cortable, w: number, tam: number, maximo: number): string[] | null {
  const escribir = (van: ReadonlySet<number>): string[] | null => {
    const texto = dice.map((p, i) => (van.has(i) ? (van.has(i + 1) || i === dice.length - 1 ? p : `${p.replace(/[.,:;]$/, "")}…`) : "")).filter(Boolean).join(" ");
    const corte = partir(medir, texto, w, tam, PREMIO);
    return corte.length <= maximo && corte.join(" ") === texto ? corte : null;
  };
  let van = new Set(quedan), mejor = escribir(van);
  const sumar = (i: number): boolean => {
    const mas = new Set([...van, i]), corte = mejor && escribir(mas);
    if (corte) [van, mejor] = [mas, corte];
    return !!corte;
  };
  dice.forEach((p, i) => void (/\d/.test(p) && sumar(i)));
  if (final) sumar(dice.length - 1);
  dice.every((_p, i) => van.has(i) || sumar(i));
  return mejor;
}

/**
 * Los nombres en una o dos columnas, todos con la letra `tam`, cada uno en la forma más larga que entre en su renglón. Null si no
 * entran en `h`, o si alguno no entra como dice `como`. Con `cortos`, el premio que no entra entero en `cortos.renglones` pierde lo que repite.
 */
function enColumnas(medir: Medidor, f: Foto, vistas: number, columnas: number, modo: Modo, tam: number, h: number, como: Como, { x, w }: Medidas, cortos?: Cortos): Lista | null {
  const filas = f.filas.slice(0, vistas), resto = f.filas.length - vistas;
  const calle = 40, ancho = (w - (columnas - 1) * calle) / columnas;
  const conDibujo = modo !== "sin" && !f.numeradas, sangria = f.numeradas ? Math.ceil(medir(String(vistas), NOMBRE) * tam + tam * 0.34) : conDibujo ? Math.round(tam * 1.34) : 0;
  const libre = ancho - sangria, suyo = tamDelPremio(tam, columnas), altoNombre = tam * RENGLON;
  let recortada = false;
  const celdas: Array<{ nombre: Corte; premio: string[]; etiqueta: string; ancho: number }> = [];
  for (const fila of filas) {
    const formas = [fila.nombre, ...fila.breves], anchos = formas.map((n) => medir(n, NOMBRE) * tam);
    const cual = anchos.findIndex((a) => a <= libre);
    if ((como === "completos" && cual !== 0) || (como === "breves" && cual < 0)) return null;
    const corta = formas[formas.length - 1] ?? "";
    let nombre: Corte;
    if (cual >= 0) nombre = { tam, renglones: [formas[cual] ?? ""] };
    else {
      const solo = Math.floor(libre / medir(corta, NOMBRE));
      nombre = solo >= PISO_DE_UNO_LARGO ? { tam: solo, renglones: [corta] } : encajar(medir, corta, libre, Math.max(altoNombre + 8, 2.1 * PISO_DE_UNO_LARGO), { tope: tam, piso: PISO_DE_UNO_LARGO, maximo: 2, alto: 1, letra: NOMBRE });
    }
    const suAncho = medir(nombre.renglones[0] ?? "", NOMBRE) * nombre.tam;
    const etiqueta = modo === "dibujo" || modo === "sin" ? "" : (fila.etiqueta ?? ""), deEtiqueta = etiqueta ? medir(etiqueta, FUERTE) * suyo * 0.86 + suyo * 1.1 : 0;
    let premio: string[] = [];
    if (fila.premio && modo === "al-lado") {
      if (suAncho + tam * 0.5 + deEtiqueta + medir(fila.premio, PREMIO) * suyo > libre) return null;
      premio = [fila.premio];
    } else if (fila.premio && modo === "debajo") {
      premio = partir(medir, fila.premio, libre - deEtiqueta, suyo, PREMIO);
      // Hasta dos renglones, y sin partir ninguna palabra.
      if (premio.length > (cortos?.renglones ?? 2) || premio.join(" ") !== fila.premio.trim().split(/\s+/u).join(" ")) {
        const cortable = cortos?.de.get(fila.premio), suyos = cortos && cortable && sinLoQueRepite(medir, cortable, libre - deEtiqueta, suyo, cortos.renglones);
        if (!suyos) return null;
        premio = suyos;
        recortada = true;
      }
    }
    celdas.push({ nombre, premio, etiqueta, ancho: suAncho });
  }
  // Uno larguísimo se achica solo. Si serían más de un tercio, baja la letra de todos.
  if (tam > PISO_DEL_NOMBRE && celdas.filter((c) => c.nombre.tam < tam).length > vistas / 3) return null;
  // Cuántos más va en el lugar que sigue al último, como uno más de la lista.
  const lugares = vistas + (resto ? 1 : 0), porColumna = Math.ceil(lugares / columnas), hueco = Math.round(tam * (modo === "debajo" && cortos?.renglones !== 1 ? 0.3 : 0.2));
  const altos = celdas.map((c) => Math.max(altoNombre, c.nombre.renglones.length * c.nombre.tam) + (modo === "debajo" ? c.premio.length * suyo * RENGLON_DEL_PREMIO : 0));
  // Los renglones de las dos columnas van a la misma altura: cada uno mide lo del más alto de los dos.
  const deFila = Array.from({ length: porColumna }, (_, i) => Math.max(altoNombre, ...altos.filter((_a, k) => k % porColumna === i)));
  const alto = deFila.reduce((n, a) => n + a, 0) + (porColumna - 1) * hueco;
  if (alto > h) return null;
  const piezas = (y0: number): Pieza[] => {
    const salida: Pieza[] = [], donde = (i: number): [number, number] => {
      const j = i % porColumna;
      return [x + Math.floor(i / porColumna) * (ancho + calle), y0 + deFila.slice(0, j).reduce((n, a) => n + a, 0) + j * hueco];
    };
    celdas.forEach((c, i) => {
      const [cx, y] = donde(i), nx = cx + sangria, linea = base(y, tam, RENGLON);
      const fila = filas[i] as Fila;
      if (f.numeradas) salida.push(suelto(medir, "numero", String(i + 1), cx, linea, tam, NOMBRE, COLOR.tinta));
      else if (conDibujo && fila.premio) salida.push({ tipo: "premio", x: cx - Math.round(tam * 0.06), y: Math.round(y - tam * 0.12), lado: Math.round(tam * 1.24), premio: fila.icono ?? fila.quienes?.[0]?.premio ?? fila.premio });
      if (c.nombre.renglones.length === 1) salida.push(suelto(medir, "nombre", c.nombre.renglones[0] ?? "", nx, linea, c.nombre.tam, NOMBRE, COLOR.tinta));
      else salida.push(...renglones(medir, "nombre", c.nombre, nx, y, 1, NOMBRE, COLOR.tinta));
      if (!c.premio.length && !c.etiqueta) return;
      const alLado = modo === "al-lado", py = y + Math.max(altoNombre, c.nombre.renglones.length * c.nombre.tam);
      let px = alLado ? nx + c.ancho + tam * 0.36 : nx;
      const suLinea = alLado ? linea : base(py, suyo, RENGLON_DEL_PREMIO);
      if (c.etiqueta) {
        const chica = Math.round(suyo * 0.86), alta = Math.round(suyo * 1.12), larga = Math.round(medir(c.etiqueta, FUERTE) * chica + chica * 0.8);
        salida.push({ tipo: "caja", x: Math.round(px), y: Math.round(suLinea - suyo * 0.36 - alta / 2), w: larga, h: alta, color: COLOR.tinta, radio: 8 }, suelto(medir, "etiqueta", c.etiqueta, Math.round(px + chica * 0.4), Math.round(suLinea - chica * 0.02), chica, FUERTE, COLOR.oro));
        px += larga + suyo * 0.3;
      }
      c.premio.forEach((texto, k) => salida.push(suelto(medir, "premio", texto, px, Math.round(suLinea + k * suyo * RENGLON_DEL_PREMIO), suyo, PREMIO, COLOR.tinta)));
    });
    if (resto) {
      const [cx, y] = donde(vistas);
      salida.push(suelto(medir, "mas", cuantosMas(f, resto), cx, base(y, tam, RENGLON), Math.max(44, Math.round(tam * 0.8)), PREMIO, COLOR.tinta, ancho));
    }
    return salida;
  };
  return { tam, vistas, alto, piezas, sinEscribir: modo === "dibujo", recortada };
}

/**
 * La mejor lista que entra en `h`. Primero todas con lo que se lleva cada una escrito, entero o sin lo que repite de los
 * demás (en dos renglones o en uno), después con su dibujo solo, y recién entonces menos personas. Cada una prueba la letra de más grande a más chica, y prefiere los nombres completos mientras se lean bien.
 */
function buscarLaLista(medir: Medidor, f: Foto, h: number, m: Medidas): Lista | null {
  const n = f.filas.length, tope = f.turnos ? TURNOS_A_LA_VISTA : A_LA_VISTA;
  const conPremio = f.filas.some((x) => x.premio), de = cortables(f.filas);
  const modos: readonly (readonly [Modo, Cortos?])[] = conPremio ? [["al-lado"], ["debajo"], ["debajo", { de, renglones: 2 }], ["debajo", { de, renglones: 1 }], ["dibujo"]] : [["sin"]];
  const grande = Math.round((n <= 2 ? 92 : n === 3 ? 80 : n <= 6 ? 70 : 64) * m.escala);
  const desde = n <= tope ? n : tope - (f.turnos ? 0 : 1);
  for (let vistas = desde; vistas >= 1; vistas--) {
    const columnas = vistas <= 3 ? [1] : vistas <= 5 ? [2, 1] : [2];
    let mejor: Lista | null = null;
    for (const [modo, cortos] of modos) {
      // Un sorteo de un evento sin su premio entero no se entiende: ahí ni cortado ni con su dibujo solo alcanza.
      if ((cortos || modo === "dibujo") && f.rotulo) continue;
      for (const c of columnas) for (const como of ["completos", "breves", "achicados"] as const) {
        for (let tam = grande; tam >= PISO_DE[como]; tam -= 2) {
          const l = enColumnas(medir, f, vistas, c, modo, tam, h, como, m, cortos);
          if (!l) continue;
          if (!mejor || l.tam > mejor.tam * 1.12) mejor = l;
          break;
        }
        // Completos y con una letra que se lee bien, no hace falta acortar a nadie. Y si entran acortados, no se achica a ninguno.
        if (mejor && (como === "breves" || (como === "completos" && mejor.tam >= BIEN_LEIDO))) break;
      }
      if (mejor && modo !== "al-lado") return mejor;
    }
    if (mejor) return mejor;
  }
  return null;
}

/** Las listas que ya se buscaron para una foto, que tiene sus propias medidas: de qué filas, con cuánto alto y cuál salió. */
const BUSCADAS = new WeakMap<Medidas, { readonly filas: readonly Fila[]; readonly h: number; readonly lista: Lista | null }[]>();
/** La mejor lista que entra en `h`. La que ganó con más alto, si también entra en este, sigue siendo la mejor: buscarla es lo que más tarda de la foto, y para ponerle la pancarta se pregunta varias veces. */
function laLista(medir: Medidor, f: Foto, h: number, m: Medidas): Lista | null {
  const antes = BUSCADAS.get(m) ?? [], ya = antes.find((x) => x.filas === f.filas && x.h >= h && (x.lista?.alto ?? 0) <= h);
  if (ya) return ya.lista;
  const lista = buscarLaLista(medir, f, h, m);
  BUSCADAS.set(m, [...antes, { filas: f.filas, h, lista }]);
  return lista;
}

/* ------------------------------------------------------------- la foto */

/** Entre dónde va todo: el techo de la gente y el final de la placa, con su canto. */
interface Alturas {
  techo: number;
  piso: number;
}

/** Las personas de las filas que se ven, sin repetir a nadie. */
function losQueSeVen(f: Foto, vistas: number): Quien[] {
  const ya = new Set<string>();
  return f.filas
    .slice(0, vistas)
    .flatMap((x) => x.quienes ?? [])
    .filter((q) => !ya.has(q.nombre) && ya.add(q.nombre))
    .slice(0, A_LA_VISTA);
}

/** El medio de la foto: la gente y la placa. Las dos se reparten el alto, así el nombre se lee de lejos y quien ganó se ve grande. */
function elMedio(medir: Medidor, f: Foto, m: Medidas, W: number, { techo, piso }: Alturas): { figuras: Figura[]; placa: Pieza[]; arriba: number; vistas: number } {
  const una = f.filas.length === 1, todo = piso - techo - CANTO;
  const conPremio = losQueSeVen(f, f.filas.length).every((q) => q.premio);
  const cerrar = (dentro: Bloque[], vistas: number): { figuras: Figura[]; placa: Pieza[]; arriba: number; vistas: number } => {
    const alto = Math.ceil(m.aire + dentro.reduce((n, b) => n + b.alto, 0) + m.abajo), arriba = piso - CANTO - alto;
    const [color, canto] = f.enCrema ? [COLOR.crema, COLOR.cantoCrema] : [COLOR.oro, COLOR.cantoOro];
    let y = arriba + m.aire;
    const textos = dentro.flatMap((b) => {
      const ps = b.piezas(y);
      y += b.alto;
      return ps;
    });
    return {
      arriba,
      vistas,
      figuras: ponerGente(losQueSeVen(f, vistas), { x0: 10, x1: W - 10, techo, base: arriba }, f.enCrema ? "claro" : "gana"),
      placa: [{ tipo: "caja", x: 0, y: arriba, w: W, h: alto + CANTO, color: canto }, { tipo: "caja", x: 0, y: arriba, w: W, h: alto, color }, ...textos],
    };
  };
  const dice = f.rotulo ?? f.titulo;
  if (una) {
    const fila = f.filas[0] as Fila;
    const arriba = loDeArriba(medir, f.frase ?? dice, f.frase ? "" : (f.premio ?? fila.premio ?? ""), m), quien = losQueSeVen(f, 1);
    const marco = quien.length > 1 ? null : conPremio ? MARCO.grande.gana.alto - 5 : MARCO.grande.quieta.alto - 2;
    // Con cada tamaño del personaje queda un alto para el nombre. Se elige el que deja a los dos lo más grandes posible.
    let mejor: { nombre: Bloque; vale: number } | null = null;
    for (let celda = 13; celda >= 3; celda--) {
      const libre = todo - (marco === null ? altoDeLaGente(quien.length, conPremio) : marco * celda) - m.aire - m.abajo - arriba.alto;
      if (libre < PISO_DEL_NOMBRE) continue;
      const nombre = unNombre(medir, { ...fila, breves: [] }, libre, m);
      if (nombre.alto > libre + 2) continue;
      // El nombre se lee antes que lo que ganó: si le queda una letra parecida, ese tamaño vale la mitad.
      const vale = celda ** (m.escala > 1 ? 1.1 : 1.5) * Math.min(nombre.tam, m.nombre) * (nombre.tam < 1.35 * m.arriba ? 0.5 : 1);
      if (!mejor || vale > mejor.vale) mejor = { nombre, vale };
    }
    return cerrar([arriba, mejor?.nombre ?? unNombre(medir, fila, todo * 0.5, m)], 1);
  }
  const armar = (titulo: string, vistas?: number): { arriba: Bloque; lista: Lista | null } => {
    const arriba = loDeArriba(medir, titulo, f.premio ?? "", m);
    const gente = altoDeLaGente(Math.min(vistas ?? f.filas.length, A_LA_VISTA), conPremio) * m.escala;
    // Quién ganó qué se lee antes de que la gente se vea grande: si los premios no entran enteros, ella se achica. Si ni así, van sin lo que
    // repiten, y si tampoco, queda como estaba.
    let lista: Lista | null = null;
    for (const cuanto of [1, ...MAS_CHICA]) {
      const otra = laLista(medir, f, todo - gente * cuanto - m.aire - m.abajo - arriba.alto - AIRE_DE_LA_LISTA, m);
      if (!lista || (otra && otra.vistas >= lista.vistas && (lista.sinEscribir ? !otra.sinEscribir : !otra.recortada && !otra.sinEscribir))) lista = otra;
      if (!lista?.sinEscribir && !lista?.recortada) break;
    }
    return { arriba, lista };
  };
  let hecho = armar(dice);
  if (hecho.lista && hecho.lista.vistas < f.filas.length && f.tituloDeMuchos) hecho = armar(f.tituloDeMuchos, hecho.lista.vistas);
  const { arriba, lista } = hecho;
  if (lista) return cerrar([arriba, { ...lista, alto: lista.alto + AIRE_DE_LA_LISTA, piezas: (y) => lista.piezas(y + AIRE_DE_LA_LISTA) }], lista.vistas);
  // Ni una sola entra en su renglón: la primera, en los que hagan falta, y cuántas más.
  const primera = unNombre(medir, f.filas[0] ?? { nombre: "", breves: [] }, todo * 0.4, m);
  const mas: Bloque = { alto: 60, piezas: (y) => [suelto(medir, "mas", cuantosMas(f, f.filas.length - 1), m.x, base(y, 48, 1.2), 48, PREMIO, COLOR.tinta, m.w)] };
  return cerrar([arriba, primera, mas], 1);
}

/** Lo que queda libre a cada lado del medio, arriba: ahí van las manos y el premio de una sola persona. */
const LIBRE_AL_MEDIO = 150;

/** Lo de arriba de todo, sobre la noche: la marca de la empresa o el nombre del evento, y la etiqueta. */
function encabezado(medir: Medidor, f: Foto, x: number, w: number, y: number, lado: number): Pieza[] {
  const piezas: Pieza[] = [];
  let libre = w;
  if (f.etiqueta) {
    const tam = Math.round(lado * 0.52), larga = Math.round(medir(f.etiqueta, FUERTE) * tam + tam * 0.9), alta = Math.round(tam * 1.5);
    piezas.push(
      { tipo: "caja", x: x + w - larga, y, w: larga, h: alta, color: COLOR.naranja, radio: 16 },
      suelto(medir, "etiqueta", f.etiqueta, Math.round(x + w - larga + tam * 0.45), base(y, tam, 1.5), tam, FUERTE, COLOR.tinta),
    );
    libre -= larga + 36;
  }
  if (f.empresa) {
    const marca = (alto: number): Pieza[] => marcaSobreLaNoche(medir, f.empresa as MarcaDeEmpresa, x, y, libre, alto, lado, Math.round(lado * 0.62));
    const suya = marca(lado);
    // Un nombre largo al lado de la etiqueta usa un renglón más antes que una letra que no se lee.
    piezas.push(...(suya.some((p) => p.tipo === "texto" && p.que === "marca" && p.tam < PISO) ? marca(Math.round(lado * 1.8)) : suya));
  } else if (f.evento || f.rotulo) {
    const c = encajar(medir, f.evento || f.titulo, libre, Infinity, { tope: Math.round(lado * 0.6), piso: 40, maximo: 2, alto: 1.04, letra: TITULO });
    piezas.push(...renglones(medir, "titulo", c, x, y, 1.04, TITULO, COLOR.crema));
  }
  return piezas;
}

/** El lugar que ocupan estos textos, con aire, para que ningún papelito les caiga encima. */
const cajasDe = (piezas: readonly Pieza[]): Caja[] =>
  piezas.flatMap((p): Caja[] =>
    p.tipo === "texto" ? [{ x: p.x - 14, y: p.y - p.tam, w: p.ancho + 28, h: p.tam * 1.35 }] : p.tipo === "caja" || p.tipo === "logo" || p.tipo === "muesca" ? [{ x: p.x - 14, y: p.y - 14, w: p.w + 28, h: p.h + 28 }] : [],
  );

/** Todo menos el pie, para las dos fotos: la noche, el público, quienes ganaron y la placa. */
function escenaEntera(medir: Medidor, f: Foto, m: Medidas, W: number, H: number, a: Alturas, cabeza: readonly Pieza[], tela: PiezaTela | null = null): Pieza[] {
  // Lo de arriba entra a los costados del premio que levanta una sola persona, si es angosto. Con varias, van debajo.
  const cajas = cajasDe(cabeza), cerca = Math.min(...cajas.map((c) => Math.max(c.x - W / 2, W / 2 - c.x - c.w)));
  const entra = !cajas.length || (losQueSeVen(f, f.filas.length).length === 1 && cerca >= LIBRE_AL_MEDIO);
  const techo = entra ? a.techo : Math.max(a.techo, ...cajas.map((c) => c.y + c.h));
  let medioDeLaFoto = elMedio(medir, f, m, W, { ...a, techo });
  if (medioDeLaFoto.vistas < f.filas.length && f.filas.some((x) => x.deApuro)) {
    const otro = elMedio(medir, { ...f, filas: f.filas.map((x) => ({ ...x, breves: [...x.breves, ...(x.deApuro ?? [])] })) }, m, W, { ...a, techo });
    if (otro.vistas > medioDeLaFoto.vistas) medioDeLaFoto = otro;
  }
  const { figuras, placa, arriba, vistas } = medioDeLaFoto;
  // Un renglón por persona vale si se ven todas: contar a las que faltan como sorteos diría que hubo más sorteos.
  if (f.porSorteo && vistas < f.filas.length) {
    const { porSorteo: filas, ...resto } = f;
    return escenaEntera(medir, { ...resto, filas }, m, W, H, a, cabeza, tela);
  }
  const [primera] = figuras, sola = figuras.length === 1 && primera?.nivel === "grande" ? primera : null;
  const marco = primera ? MARCO[primera.nivel][primera.gesto === "gana" ? "gana" : "quieta"] : null;
  const medio = primera && marco ? Math.round(primera.y - marco.alto * primera.celda * 0.62) : arriba - 200;
  // El público entra a los costados de una sola persona. Con varias, el lugar es de ellas.
  const publico = sola && !f.enCrema && f.gente ? ponerPublico(f.gente, new Set(f.filas.flatMap((x) => (x.quienes ?? []).map((q) => q.nombre))), (sola.gesto === "gana" ? 35 : 25) * sola.celda, W, arriba, Math.max(5, Math.min(8, sola.celda))) : [];
  const luz = f.cielo ? COLOR.celeste : (f.empresa?.color ?? COLOR.oro);
  // Un papelito que asoma detrás de alguien parece una mancha suya: van solo donde no hay nadie.
  const deLaGente = [...figuras, ...publico].map((g): Caja => {
    const { ancho: a, alto: b } = MARCO[g.nivel][g.gesto === "saluda" ? "quieta" : "gana"], w = a * g.celda, h = (typeof g.gesto === "number" ? 22 : b) * g.celda;
    return { x: g.x - w / 2, y: g.y - h, w, h };
  });
  return [...noche(W, H, W / 2, medio, arriba - 20, luz, !!f.cielo, [...cajas, ...deLaGente, ...(tela ? [cajaDeLaTela(tela)] : [])]), ...(tela ? [tela] : []), ...publico, ...figuras, ...cabeza, ...placa];
}

/**
 * La escena con la pancarta atrás de quienes ganaron. Va en el lugar que ya hay arriba de ellos, o en el que queda si bajan sin
 * achicarse: la gente y los nombres miden lo mismo que sin ella, y no falta nada de lo escrito. `siempre`, la foto entera sin pancarta: contra ella se mide todo.
 * `null` si no entra, o si en la tela el logo quedaría más chico que ahí: entonces va esa.
 */
function escenaConTela(medir: Medidor, f: Foto, m: Medidas, W: number, H: number, a: Alturas, cabeza: readonly Pieza[], siempre: readonly Pieza[], zona: ZonaDeLaTela): Pieza[] | null {
  if (!f.tela || f.enCrema) return null;
  const { ancho: r, logo, enSuLugar } = f.tela, suLogo = Math.max(0, ...siempre.map((p) => (p.tipo === "logo" ? p.h : 0))), z = { ...zona, minimo: Math.max(zona.minimo, (suLogo * enSuLugar) / logo) };
  // Si ni la más grande llega, no se prueba ninguna.
  if (z.minimo > z.tope) return null;
  const queSeVe = (piezas: readonly Pieza[]): { figuras: Figura[]; alto: number; letra: number; dice: string } => {
    const figuras = piezas.filter((p): p is Figura => p.tipo === "figura" && p.tono === "gana"), textos = piezas.flatMap((p) => (p.tipo === "texto" ? [p] : []));
    return {
      figuras, alto: Math.min(...figuras.map((g) => MARCO[g.nivel].quieta.alto * g.celda)), letra: Math.min(...textos.filter((t) => t.que === "nombre").map((t) => t.tam)),
      dice: textos.filter((t) => t.que === "nombre" || t.que === "premio" || t.que === "titulo" || t.que === "mas" || t.que === "numero").map((t) => t.texto).join(" "),
    };
  };
  const sin = queSeVe(siempre), cajas = cajasDe(cabeza);
  let mejor: { readonly tela: PiezaTela; readonly suyas: Alturas } | null = null;
  if (!sin.figuras.length) return null;
  for (let baja = 0; baja <= z.tope + 60; baja += 24) {
    const suyas = { ...a, techo: a.techo + baja }, piezas = escenaEntera(medir, f, m, W, H, suyas, cabeza), { figuras, alto, letra, dice } = queSeVe(piezas);
    // Bajando más, la gente solo se achica. Con una lista tampoco vuelve lo que ya no entró escrito, y armarla de nuevo es lo que más tarda.
    const cambia = letra < sin.letra || figuras.length < sin.figuras.length || dice !== sin.dice;
    if (alto < 0.999 * sin.alto || (cambia && f.filas.length > 1)) break;
    if (cambia) continue;
    const piso = Math.max(...figuras.map((g) => g.hasta ?? 0), ...piezas.flatMap((p) => (p.tipo === "caja" && p.w === W && p.color === COLOR.oro ? [p.y] : [])));
    const publico = Math.min(...piezas.flatMap((p) => (p.tipo === "figura" && p.tono !== "gana" ? [p.y - MARCO[p.nivel].quieta.alto * p.celda] : []))), tela = telaEntre(r, W, figuras, piso, cajas, z, publico);
    if (tela && tela.h > (mejor?.tela.h ?? 0) * 1.06) mejor = { tela, suyas };
    if (tela && tela.h >= z.alcanza) break;
  }
  return mejor && escenaEntera(medir, f, m, W, H, mejor.suyas, cabeza, mejor.tela);
}
/** La foto sin su logo en los lugares de siempre: ya está en la pancarta. De una empresa queda su nombre, al pie. */
function yaEnLaTela({ logo: _logo, empresa, ...f }: Foto): Foto & { deQuien?: string } {
  return empresa ? { ...f, deQuien: empresa.nombre } : f;
}

/** Dónde está la cara de una figura: ninguna otra la puede tapar. */
export function caraDe(g: Figura): Caja {
  const c = CARA[g.nivel];
  return { x: g.x - c.medio * g.celda, y: g.y - c.hasta * g.celda, w: 2 * c.medio * g.celda, h: (c.hasta - c.desde) * g.celda };
}

/* ------------------------------------------------------------- las dos fotos */

/** El lado de la placa blanca del QR: lo que llega a medir con sus cuadritos de 6 px. */
export const LADO_DEL_QR = 234;

/**
 * El pie de la cuadrada: el logo de la comunidad o la llama, Tinkazo, la dirección, la fecha con entre cuántos, y el QR si va. En la
 * de una empresa no va la dirección: dos veces la marca seguidas se leen de relleno.
 */
function pieDeLaCuadrada(medir: Medidor, f: Foto & { deQuien?: string }, conQr: boolean): Pieza[] {
  const y = LADO - BANDA, hasta = LADO - M - (conQr ? LADO_DEL_QR + 28 : 0), piezas: Pieza[] = [];
  let x = M;
  if (f.logo) {
    // La fecha y entre cuántos no bajan de su piso: si no entran al lado de un logo apaisado, cede el logo.
    const texto = Math.ceil(Math.max(medir(f.fecha, CHICA), medir(f.entre, CHICA)) * PISO);
    const l = logoEnLaCuadrada(f.logo, hasta - x - 28 - texto);
    piezas.push({ tipo: "logo", ...l });
    x += l.w + 28;
  } else {
    piezas.push({ tipo: "llama", x, y: y + (BANDA - 128) / 2, lado: 128 });
    x += 128 + 28;
  }
  const w = hasta - x, junto = [f.fecha, f.entre].filter(Boolean).join(", ");
  // La fecha y entre cuántos van juntas en un renglón, o cada una en el suyo si no entran.
  const fechas = f.fecha && f.entre && medir(junto, CHICA) * PISO > w ? [f.fecha, f.entre] : [junto];
  // De quién es la marca de la pancarta, en los renglones que haga falta.
  const suNombre = f.deQuien ? encajar(medir, f.deQuien, w, Infinity, { tope: 42, piso: PISO, maximo: 2, alto: 1, letra: TITULO }) : null;
  const altos = [56, ...(suNombre ? suNombre.renglones.map(() => 44) : f.empresa ? [] : [48]), ...fechas.map(() => 46)], total = altos.reduce((n, a) => n + a, 0);
  let abajo = y + Math.round((BANDA - total) / 2);
  piezas.push(...tinkazo(medir, x, abajo + 44, 50, COLOR.crema, COLOR.rosa));
  abajo += 56;
  for (const texto of suNombre?.renglones ?? []) {
    piezas.push(suelto(medir, "marca", texto, x, abajo + 34, suNombre!.tam, TITULO, COLOR.crema, w));
    abajo += 44;
  }
  if (!f.empresa && !suNombre) {
    piezas.push(suelto(medir, "direccion", SITIO, x, abajo + 36, 42, DIRECCION, COLOR.crema, w));
    abajo += 48;
  }
  for (const texto of fechas) {
    piezas.push(suelto(medir, "fecha", texto, x, abajo + 36, PISO, CHICA, COLOR.apagado, w));
    abajo += 46;
  }
  if (conQr) piezas.push({ tipo: "qr", x: LADO - M - LADO_DEL_QR, y: LADO - LADO_DEL_QR - 14, lado: LADO_DEL_QR });
  return piezas;
}

/** La foto para el chat. */
export function planCuadrada(medir: Medidor, f: Foto, conQr: boolean): Plan {
  const m: Medidas = { x: M, w: LADO - 2 * M, arriba: 50, nombre: 168, aire: 22, abajo: 30, escala: 1 };
  const a = { techo: 12, piso: LADO - BANDA }, siempre = [...escenaEntera(medir, f, m, LADO, LADO, a, encabezado(medir, f, M, LADO - 2 * M, 34, 92)), ...pieDeLaCuadrada(medir, f, conQr)];
  if (f.tela) {
    const sola = yaEnLaTela(f), conTela = escenaConTela(medir, f, m, LADO, LADO, a, encabezado(medir, sola, M, LADO - 2 * M, 34, 92), siempre, { y0: 16, ancho: 0.5, tope: 230, alcanza: 150, minimo: 88 });
    if (conTela) return { w: LADO, h: LADO, piezas: [...conTela, ...pieDeLaCuadrada(medir, sola, conQr)] };
  }
  return { w: LADO, h: LADO, piezas: siempre };
}

const ALTO = 1920;
/** Lo que suma de alto el pie de la vertical cuando la fecha y entre cuántos van en dos renglones. */
const OTRO_RENGLON = 50;

/** Lo que mide la llama al pie de la vertical. */
const LLAMA = 148;

/**
 * El pie de la vertical, que termina en `FIN`: el logo de la comunidad o la llama, Tinkazo, la dirección y la fecha. `llama`, lo que mide: con el
 * logo en la pancarta no ocupa más alto que él, y la gente queda igual de grande.
 */
function pieDeLaVertical(medir: Medidor, f: Foto & { deQuien?: string }, llama = LLAMA): { arriba: number; piezas: Pieza[] } {
  const junto = [f.fecha, f.entre].filter(Boolean).join(", ");
  const suyo = f.logo ? logoEnLaVertical(f.logo, 0).w : llama;
  const x = MV + suyo + 34, w = LADO - MV - x;
  const enDos = !!f.fecha && !!f.entre && medir(junto, CHICA) * 40 > w;
  const corrido = medir("TINKAZO", { peso: 900, familia: "sans", espacio: 0.06 }) * 60 + 26;
  // De quién es la marca de la pancarta: al lado de Tinkazo o, si no entra, en sus propios renglones.
  const suNombre = f.deQuien && corrido + medir(f.deQuien, TITULO) * 42 > w ? encajar(medir, f.deQuien, w, Infinity, { tope: 42, piso: PISO, maximo: 2, alto: 1, letra: TITULO }) : null, baja = (suNombre?.renglones.length ?? 0) * OTRO_RENGLON;
  const alto = PIE_DE_LA_VERTICAL + (enDos ? OTRO_RENGLON : 0) + baja;
  const l = f.logo ? logoEnLaVertical(f.logo, alto) : null, mide = l?.h ?? llama;
  const arriba = FIN - Math.max(alto, mide), y = FIN - alto - Math.max(0, (mide - alto) / 2);
  const fechas = enDos ? [f.fecha, f.entre] : [junto];
  const [dice, letra, que] = f.deQuien ? [f.deQuien, TITULO, "marca" as const] : [SITIO, DIRECCION, "direccion" as const], conDireccion = !f.empresa && !suNombre && corrido + medir(dice, letra) * 42 <= w;
  return {
    arriba,
    piezas: [
      l ? { tipo: "logo", ...l } : { tipo: "llama", x: MV, y: Math.round(FIN - Math.max(alto, llama)), lado: llama },
      ...tinkazo(medir, x, Math.round(y + 50), 60, COLOR.crema, COLOR.rosa),
      ...(conDireccion ? [suelto(medir, que, dice, x + corrido, Math.round(y + 50), 42, letra, COLOR.crema)] : []),
      ...(suNombre?.renglones ?? []).map((texto, i) => suelto(medir, "marca", texto, x, Math.round(y + 106 + i * OTRO_RENGLON), suNombre!.tam, TITULO, COLOR.crema, w)),
      ...fechas.map((texto, i) => suelto(medir, "fecha", texto, x, Math.round(y + 108 + baja + i * OTRO_RENGLON), 40, CHICA, COLOR.apagado, w)),
    ],
  };
}

/** La foto para historias. Sin QR: la ve cualquiera, y quien la mira la tiene en su propia pantalla. */
export function planVertical(medir: Medidor, f: Foto): Plan {
  const m: Medidas = { x: MV, w: LADO - 2 * MV, arriba: 60, nombre: 200, aire: 32, abajo: 40, escala: 1.4 };
  const abajo = pieDeLaVertical(medir, f), siempre = [...escenaEntera(medir, f, m, LADO, ALTO, { techo: 252, piso: abajo.arriba - 40 }, encabezado(medir, f, MV, LADO - 2 * MV, 256, 112)), ...abajo.piezas];
  if (f.tela) {
    const sola = yaEnLaTela(f), pie = pieDeLaVertical(medir, sola, Math.min(LLAMA, FIN - abajo.arriba)), conTela = escenaConTela(medir, f, m, LADO, ALTO, { techo: 252, piso: pie.arriba - 40 }, encabezado(medir, sola, MV, LADO - 2 * MV, 256, 112), siempre, { y0: 254, ancho: 0.66, tope: 310, alcanza: 215, minimo: 120 });
    if (conTela) return { w: LADO, h: ALTO, piezas: [...conTela, ...pie.piezas] };
  }
  return { w: LADO, h: ALTO, piezas: siempre };
}
