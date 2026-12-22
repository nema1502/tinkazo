import {
  type Corte, type Medidor, type Pieza, type Plan, type Que,
  base, CHICA, COLOR, DIRECCION, encajar, letraSobre, NOMBRE, partir, PREMIO, renglones, suelto, tinkazo, TITULO,
} from "./medir";
import { BANDA, FIN, LADO, logoEnLaCuadrada, logoEnLaVertical, M, MV, PIE_DE_LA_VERTICAL } from "./lugar-del-logo";
import { franjaDeLaMarca, marcaSobreElColor, type MarcaDeEmpresa } from "./marca";

/**
 * La foto de un resultado, sin pintarla: qué dice, con qué letra y dónde va cada cosa.
 *
 * Son dos. La cuadrada, de 1080 por 1080, va al chat: ahí una foto alta se achica, y la cuadrada deja el nombre lo más grande
 * posible. La vertical, de 1080 por 1920, va a las historias, con todo lo que importa entre 250 y 1670, donde ninguna aplicación
 * pone sus botones encima.
 *
 * El orden de lectura es quién ganó, qué se lleva y de quién es el sorteo. El premio se mide primero y lo que queda es para el
 * nombre. Va el nombre completo, como se anotó: cuando son varios y no entran, el primer nombre y el primer apellido de todos, y
 * si tampoco, los primeros y cuántos más. Un nombre nunca se corta.
 *
 * El QR no es parte de los datos: lo pide quien manda la foto (`conQr`), y solo en la cuadrada. La que se baja y la vertical las
 * ve cualquiera, y el enlace de hoy abre la lista entera.
 */

/** Un renglón de la foto: una persona, o un sorteo de un evento. */
export interface Fila {
  nombre: string;
  /** Formas más cortas del nombre, de la más larga a la más corta, para cuando no entra. Nunca un nombre cortado. */
  breves: string[];
  /** Su premio, debajo del nombre. */
  premio?: string;
  /** Adelante de su premio, en una caja como la del título: Sin sello, en el sorteo de un evento que no se selló. */
  etiqueta?: string;
}

export interface Foto {
  /** Ganó, Ganaron, el nombre de un evento o de un orden de turnos. */
  titulo: string;
  /** Lo que dice el título cuando no se ven todos: Ganaron 24 personas. */
  tituloDeMuchos?: string;
  /** Al lado del título: De prueba, o Sin sello. Con un rótulo, al lado del rótulo. */
  etiqueta?: string;
  /**
   * Debajo del título, con su misma letra: Ganaron, o Ganó. Lo lleva la foto de un evento, cuyo título es el nombre del evento: así
   * dice quién ganó aunque llegue sola, sin el mensaje.
   */
  rotulo?: string;
  filas: Fila[];
  /** Cada fila lleva adelante su número: los turnos, y los premios que no se sabe de quién son. */
  numeradas?: boolean;
  /** Es un orden de turnos: se ven los primeros ocho aunque entren más. En los demás van todos los que entran. */
  turnos?: boolean;
  /** Abajo de los nombres: Se lleva una mochila. */
  premio?: string;
  /** Para los que no entran: y {n} más. */
  mas: string;
  /** El mismo cuando falta uno solo, si se dice distinto: y 1 sorteo más. */
  masDeUno?: string;
  /** 16 dic 2026 */
  fecha: string;
  /** Entre 60 personas. */
  entre: string;
  /** La empresa que sortea: su marca arriba y su color de fondo. */
  empresa?: MarcaDeEmpresa;
  /** El logo de una comunidad, en la banda de abajo: cuánto mide de ancho por cada alto. */
  logo?: number;
}

/** Lo que se lee al pie mientras el resultado no tiene una dirección corta para escribir a mano. */
const SITIO = "tinkazo.app";

/** La letra más chica de un nombre. El celular muestra la foto a un tercio: son unos 18 px. */
export const PISO_DEL_NOMBRE = 56;
/** La letra más chica de lo demás. */
export const PISO = 38;
/** La letra más chica de un premio, también el de cada fila de un evento: lo que se lleva cada uno tiene que leerse en chiquito. */
export const PISO_DEL_PREMIO = 44;
/** Cuántas personas se nombran cuando no entran todas. */
const A_LA_VISTA = 6;
/** Cuántos turnos se ven. */
const TURNOS_A_LA_VISTA = 8;
/** Cuánto se puede achicar el nombre de una persona para que no se vaya la que ganó: un poco, nunca mucho. */
const ACHICAR_POR_LA_PERSONA = 0.85;

/** "y 4 más", o "y 1 sorteo más". */
const cuantosMas = (f: Pick<Foto, "mas" | "masDeUno">, n: number): string => (n === 1 && f.masDeUno ? f.masDeUno : f.mas.replace("{n}", String(n)));

/**
 * El lugar de la persona que ganó, en un solo lugar para las dos fotos: cuánto mide de alto y cuánto ancho se le guarda al lado
 * del premio. Se para sobre el borde de abajo, a la derecha. Si un texto le llega cerca se achica, y si no queda lugar no va.
 */
const PERSONA = {
  cuadrada: { alto: 168, reserva: 200 },
  vertical: { alto: 210, reserva: 230 },
  /** Cuánto mide de ancho por cada alto. */
  proporcion: 0.79,
  minimo: 130,
  aire: 18,
} as const;

/* ------------------------------------------------------------- los nombres */

interface Medidas {
  /** La letra del título con una persona, y con varias: ahí lo grande son los nombres. */
  titulo: number;
  tituloDeVarios: number;
  nombre: number;
  premio: number;
  /** Entre los nombres y el premio. */
  aire: number;
  /** Entre el título y los nombres: menos, porque se leen juntos. */
  junto: number;
  juntoDeVarios: number;
  /** El ancho que se le guarda a la persona al lado del premio. Sin él, no va. */
  reserva: number;
}

/** Los nombres ya cortados: todos con la misma letra. */
interface Lista {
  tam: number;
  filas: Array<{ renglones: string[]; premio: string[]; numero: string; etiqueta?: string }>;
  hueco: number;
  /** "y 18 más", debajo del último. */
  mas: string;
  alto: number;
}

const RENGLON = 0.96;
const RENGLON_DEL_PREMIO = 1.2;
/** Lo que corre el número a su nombre, en partes de la letra. */
const SANGRIA = 1.5;
/** Lo que ocupa de alto "y 18 más", en partes de su letra. */
const ALTO_DEL_MAS = 1.3;

const tamDelPremioDeFila = (tam: number): number => Math.max(PISO_DEL_PREMIO, Math.round(tam / 2));

/** La caja de la etiqueta de una fila, adelante de su premio: su letra, su ancho y el aire hasta el premio. */
function etiquetaDeFila(medir: Medidor, texto: string, suyo: number): { chica: number; ancho: number; aire: number } {
  const chica = Math.max(PISO, Math.round(suyo * 0.86));
  return { chica, ancho: medir(texto, PREMIO_FUERTE) * chica + chica * 0.84, aire: Math.round(suyo * 0.3) };
}

/**
 * La letra más grande, la misma para todos, con la que entran estas filas. `lineas` es en cuántos renglones se puede partir un
 * nombre, y con `breve` van las formas cortas. `mas` va debajo con la letra `tamDelMas`, la del premio. Null si no entran ni con
 * la letra más chica.
 */
function probar(medir: Medidor, filas: readonly Fila[], f: Pick<Foto, "numeradas">, w: number, h: number, tope: number, lineas: number, breve: boolean, mas: string, tamDelMas: number): Lista | null {
  const sangria = f.numeradas ? SANGRIA : 0;
  const conPremio = filas.some((x) => x.premio);
  const hueco = conPremio ? 0.42 : lineas > 1 && filas.length < 4 ? 0.28 : filas.length > 6 ? 0.2 : 0.26;
  // Con el número adelante, al nombre le queda menos ancho cuanto más grande la letra: la sangría cuenta como parte del texto.
  const conSangria: Medidor = (t, l) => medir(t, l) + sangria;
  // De cada forma de cada nombre, el corte en uno y en dos renglones, con la letra más grande que admite cada uno. La letra es la
  // misma para todos: acá un renglón prolijo de uno no puede achicar a los demás.
  const cortes = filas.map((fila) =>
    (breve && fila.breves.length ? fila.breves : [fila.nombre]).map((nombre) =>
      Array.from({ length: lineas }, (_, i) => encajar(conSangria, nombre, w, Infinity, { tope, piso: PISO_DEL_NOMBRE, maximo: i + 1, alto: RENGLON, letra: NOMBRE, sinColgar: 0.95 })),
    ),
  );
  // Primero con la forma más larga de cada uno, y de a una más corta: antes que una letra enorme, que se lea a más gente.
  const formas = Math.max(...cortes.map((c) => c.length));
  for (let k = 1; k <= formas; k++) for (let tam = Math.floor(tope); tam >= PISO_DEL_NOMBRE; tam--) {
    const elegidos = cortes.map((c) => c.slice(0, k).flat().find((x) => x.tam >= tam));
    if (elegidos.some((c) => !c)) continue;
    const suyo = tamDelPremioDeFila(tam);
    const puestas = elegidos.map((c, i) => {
      const { premio, etiqueta } = filas[i] ?? {};
      // La etiqueta va adelante del premio: el premio se corta en lo que queda al lado.
      const corrido = etiqueta ? (({ ancho, aire }) => ancho + aire)(etiquetaDeFila(medir, etiqueta, suyo)) : 0;
      const suyos = premio ? partir(medir, premio, w - sangria * tam - corrido, suyo, PREMIO) : etiqueta ? [""] : [];
      return { renglones: c?.renglones ?? [], premio: suyos, numero: f.numeradas ? String(i + 1) : "", ...(etiqueta ? { etiqueta } : {}) };
    });
    const alto = puestas.reduce((n, x) => n + x.renglones.length * RENGLON * tam + x.premio.length * RENGLON_DEL_PREMIO * suyo, 0) + (puestas.length - 1) * hueco * tam + (mas ? ALTO_DEL_MAS * tamDelMas : 0);
    if (alto <= h) return { tam, filas: puestas, hueco, mas, alto };
  }
  return null;
}

/**
 * Las filas que se ven y con qué letra, de la mejor manera a la última. `masAbajo` es cuando "y 4 más" va en el lugar del premio.
 * Si no, va debajo de los nombres con la letra `tamDelMas`.
 */
function nombres(medir: Medidor, f: Foto, w: number, h: number, tope: number, masAbajo: boolean, tamDelMas: number): { lista: Lista; resto: number } {
  const todas = f.filas;
  const corta = f.turnos && todas.length > TURNOS_A_LA_VISTA;
  const queMas = (n: number): string => cuantosMas(f, n);
  if (!corta) {
    const uno = probar(medir, todas, f, w, h, tope, 1, false, "", tamDelMas);
    const dos = probar(medir, todas, f, w, h, tope, 2, false, "", tamDelMas);
    // Dos renglones por persona solo si la letra crece de verdad.
    const vale = todas.length < 4 ? 1.15 : 1.43;
    const entero = uno && (!dos || uno.tam * vale >= dos.tam) ? uno : dos;
    const lista = entero ?? probar(medir, todas, f, w, h, tope, 1, true, "", tamDelMas);
    if (lista) return { lista, resto: 0 };
  }
  // No entran todas: las primeras y cuántas más.
  for (let n = Math.min(todas.length - 1, corta ? TURNOS_A_LA_VISTA : A_LA_VISTA); n >= 1; n--) {
    const vistas = todas.slice(0, n), resto = todas.length - n;
    const mas = masAbajo ? "" : queMas(resto);
    const lista = probar(medir, vistas, f, w, h, tope, 1, false, mas, tamDelMas) ?? probar(medir, vistas, f, w, h, tope, n < 4 ? 2 : 1, true, mas, tamDelMas);
    if (lista) return { lista, resto };
  }
  // Ni una sola entra en su renglón: la primera, en los que hagan falta.
  const unica = todas[0] ?? { nombre: "", breves: [] };
  const c = encajar(medir, unica.nombre, w, h, { tope, piso: PISO_DEL_NOMBRE, maximo: 6, alto: RENGLON, letra: NOMBRE });
  const mas = masAbajo || todas.length < 2 ? "" : queMas(todas.length - 1);
  return { lista: { tam: c.tam, filas: [{ renglones: c.renglones, premio: [], numero: "" }], hueco: 0, mas, alto: c.renglones.length * RENGLON * c.tam + (mas ? ALTO_DEL_MAS * tamDelMas : 0) }, resto: todas.length - 1 };
}

/* ------------------------------------------------------------- el medio: título, nombres y premio */

/**
 * El premio: hasta dos renglones, de `tope` a 44 px. El segundo se usa solo si en uno la letra baja mucho. Uno larguísimo usa
 * los renglones que hagan falta, siempre a 44.
 */
function medirPremio(medir: Medidor, texto: string, w: number, tope: number): Corte {
  if (!texto) return { tam: 0, renglones: [] };
  const uno = encajar(medir, texto, w, Infinity, { tope, piso: 1, maximo: 1, alto: 1, letra: PREMIO });
  if (uno.tam >= Math.max(tope * 0.8, PISO_DEL_PREMIO)) return uno;
  const dos = encajar(medir, texto, w, Infinity, { tope, piso: PISO_DEL_PREMIO, maximo: 2, alto: 1, letra: PREMIO });
  return dos.renglones.length <= 2 ? dos : { tam: Math.min(dos.tam, PISO_DEL_PREMIO), renglones: partir(medir, texto, w, Math.min(dos.tam, PISO_DEL_PREMIO), PREMIO) };
}

const RENGLON_DE_ABAJO = 1.12;

/** El título con su etiqueta al lado, si la lleva. Uno largo (el nombre de un evento) va en dos renglones. */
function titulo(medir: Medidor, etiqueta: string | undefined, texto: string, x: number, w: number, tam: number, color: string, fondo: string): { alto: number; piezas: (arriba: number) => Pieza[] } {
  const ALTO = 0.98;
  const chica = Math.round(Math.max(PISO, tam * 0.5));
  const anchoEtiqueta = etiqueta ? medir(etiqueta, PREMIO_FUERTE) * chica + chica * 0.84 : 0;
  const aire = tam * 0.3;
  const c = encajar(medir, texto, w - (etiqueta ? anchoEtiqueta + aire : 0), Infinity, { tope: tam, piso: PISO_DEL_PREMIO, maximo: 2, alto: ALTO, letra: TITULO });
  return {
    alto: c.renglones.length * c.tam * ALTO,
    piezas: (arriba) => {
      const ps = renglones(medir, "titulo", c, x, arriba, ALTO, TITULO, color);
      const ultimo = ps[ps.length - 1];
      if (!etiqueta || ultimo?.tipo !== "texto") return ps;
      // La etiqueta, centrada con el último renglón del título.
      const ex = Math.round(x + ultimo.ancho + aire), eh = Math.round(chica * 1.5);
      const ey = Math.round(ultimo.y - ultimo.tam * 0.36 - eh / 2);
      return [
        ...ps,
        { tipo: "caja", x: ex, y: ey, w: Math.round(anchoEtiqueta), h: eh, color },
        suelto(medir, "etiqueta", etiqueta, Math.round(ex + chica * 0.42), base(ey + chica * 0.22, chica, 1), chica, PREMIO_FUERTE, fondo),
      ];
    },
  };
}
/** La letra de la etiqueta: la del premio, más gruesa. */
const PREMIO_FUERTE = { ...PREMIO, peso: 900 } as const;

interface Cuerpo {
  piezas: Pieza[];
  /** Si queda lugar para la persona que ganó, al lado del premio. */
  persona: boolean;
  /** La letra de los nombres. */
  tam: number;
}

/**
 * Todo lo que va entre `arriba` y `abajo`: el título pegado a los nombres, en el medio de lo que queda, y el premio al pie. Con
 * `estrecho`, el nombre de una sola persona deja libre el ancho de la que ganó, en todos sus renglones. Sin premio, `dejar` es el
 * alto que queda libre abajo para la persona que ganó: el nombre se mide y se centra arriba de eso.
 */
function cuerpo(medir: Medidor, f: Foto, x: number, w: number, arriba: number, abajo: number, o: Medidas, color: string, fondo: string, estrecho = false, dejar = 0): Cuerpo {
  const una = f.filas.length === 1;
  const tam = una ? o.titulo : o.tituloDeVarios, junto = una ? o.junto : o.juntoDeVarios;
  // Con una sola fila su premio va al pie, como el de cualquier sorteo.
  let dice = f.premio || (una ? f.filas[0]?.premio : "") || "";
  const armar = (): { premio: Corte; persona: boolean } => {
    const angosto = medirPremio(medir, dice, w - o.reserva, o.premio);
    // Si el premio necesita el ancho entero, la persona le deja su lugar.
    const entero = medirPremio(medir, dice, w, o.premio);
    return o.reserva && dice && angosto.tam < 52 && (entero.tam > angosto.tam || entero.renglones.length < angosto.renglones.length)
      ? { premio: entero, persona: false }
      : { premio: angosto, persona: o.reserva > 0 };
  };
  let { premio, persona } = armar();
  const altoDelPremio = (): number => Math.ceil(premio.tam * RENGLON_DE_ABAJO * premio.renglones.length);
  // Con un rótulo, el título (el nombre de un evento) es el contexto y va más chico: lo grande es Ganaron y quiénes. La etiqueta va
  // al lado del rótulo: De prueba al lado de Ganaron, como al lado de Ganó.
  const tamDelTitulo = f.rotulo ? Math.max(PISO_DEL_PREMIO, Math.round(tam * 0.75)) : tam;
  let t = titulo(medir, f.rotulo ? undefined : f.etiqueta, f.titulo, x, w, tamDelTitulo, color, fondo);
  const r = f.rotulo ? titulo(medir, f.etiqueta, f.rotulo, x, w, tam, color, fondo) : null;
  // Entre el título y el rótulo hay un poco más de aire: el rótulo se lee con los nombres.
  const entre = r ? junto + Math.round(tam * 0.25) : 0;
  const altoDeArriba = (): number => t.alto + junto + (r ? entre + r.alto : 0);
  const reservado = (): number => (premio.tam ? 0 : dejar);
  const libre = (): number => abajo - arriba - altoDeArriba() - altoDelPremio() - reservado() - o.aire * (premio.tam ? 1.5 : 0.5);

  let lista: Lista;
  if (una) {
    const fila = f.filas[0] as Fila;
    const ancho = estrecho ? w - o.reserva : w;
    const opciones = [fila.nombre, ...fila.breves].map((n) => encajar(medir, n, ancho, libre(), { tope: o.nombre, piso: PISO_DEL_NOMBRE, maximo: 6, alto: RENGLON, letra: NOMBRE }));
    const c = opciones.find((x) => x.tam >= PISO_DEL_NOMBRE) ?? (opciones[opciones.length - 1] as Corte);
    lista = { tam: c.tam, filas: [{ renglones: c.renglones, premio: [], numero: "" }], hueco: 0, mas: "", alto: c.renglones.length * RENGLON * c.tam };
  } else {
    const tope = o.nombre * 0.5;
    // "y 18 más" con la letra del premio, como en los turnos: nunca más chico que lo que se lleva.
    const tamDelMas = Math.max(PISO_DEL_PREMIO, premio.tam || o.premio);
    const n = nombres(medir, f, w, libre(), tope, !dice, tamDelMas);
    lista = n.lista;
    if (n.resto && f.tituloDeMuchos) t = titulo(medir, f.rotulo ? undefined : f.etiqueta, f.tituloDeMuchos, x, w, tamDelTitulo, color, fondo);
    if (n.resto && !dice) {
      // Sin premio al pie, ahí va cuántos más: se vuelve a medir con ese renglón ocupado.
      dice = cuantosMas(f, n.resto);
      ({ premio, persona } = armar());
      const otra = nombres(medir, f, w, libre(), tope, true, tamDelMas);
      lista = otra.lista;
      dice = cuantosMas(f, otra.resto);
      ({ premio, persona } = armar());
    }
  }

  const piezas: Pieza[] = [];
  const bloque = altoDeArriba() + lista.alto;
  const techoDelPremio = abajo - altoDelPremio();
  // En el medio de lo que queda, un poco más arriba si hay premio: así el premio no se lee como un renglón más del nombre.
  let y = arriba + Math.max(0, (techoDelPremio - reservado() - arriba - bloque - (premio.tam ? o.aire : 0)) / 2);
  piezas.push(...t.piezas(y));
  y += t.alto + junto;
  if (r) {
    y += entre - junto;
    piezas.push(...r.piezas(y));
    y += r.alto + junto;
  }
  for (const fila of lista.filas) {
    const nx = fila.numero ? x + SANGRIA * lista.tam : x;
    if (fila.numero) piezas.push(suelto(medir, "numero", fila.numero, x, base(y, lista.tam, RENGLON), lista.tam, NOMBRE, color));
    piezas.push(...renglones(medir, "nombre", { tam: lista.tam, renglones: fila.renglones }, nx, y, RENGLON, NOMBRE, color));
    y += fila.renglones.length * RENGLON * lista.tam;
    const suyo = tamDelPremioDeFila(lista.tam);
    let px = nx;
    if (fila.etiqueta) {
      // La caja centrada con el primer renglón del premio, y el premio a su lado.
      const e = etiquetaDeFila(medir, fila.etiqueta, suyo);
      const eh = Math.round(e.chica * 1.3), ey = Math.round(y + (RENGLON_DEL_PREMIO * suyo - eh) / 2);
      piezas.push(
        { tipo: "caja", x: Math.round(nx), y: ey, w: Math.round(e.ancho), h: eh, color },
        suelto(medir, "etiqueta", fila.etiqueta, Math.round(nx + e.chica * 0.42), Math.round(ey + e.chica * 1.01), e.chica, PREMIO_FUERTE, fondo),
      );
      px = nx + e.ancho + e.aire;
    }
    piezas.push(...renglones(medir, "premio", { tam: suyo, renglones: fila.premio.filter(Boolean) }, px, y, RENGLON_DEL_PREMIO, PREMIO, color));
    y += fila.premio.length * RENGLON_DEL_PREMIO * suyo + lista.hueco * lista.tam;
  }
  if (lista.mas) {
    const suyo = Math.max(PISO_DEL_PREMIO, premio.tam || o.premio);
    piezas.push(suelto(medir, "mas", lista.mas, x, base(y, suyo, 1), suyo, PREMIO, color));
  }
  const alPie: Que = f.premio || una ? "premio" : "mas";
  piezas.push(...renglones(medir, alPie, premio, x, techoDelPremio, RENGLON_DE_ABAJO, PREMIO, color));
  return { piezas, persona, tam: lista.tam };
}

/**
 * El medio con la persona que ganó, si entra. Si el nombre de una sola persona le quita el lugar, se prueban dos maneras de
 * dejárselo: el nombre un poco más angosto, o, sin premio, más arriba y con el alto de ella libre abajo. Gana la que deja el nombre
 * más grande, y la persona se va solo si las dos lo achican demasiado. `poner` la ubica sobre lo que ya se dibujó, y `alto` es lo
 * que mide parada.
 */
function conPersona(f: Foto, armar: (estrecho: boolean, dejar: number) => Cuerpo, poner: (piezas: readonly Pieza[]) => Pieza[], alto: number): Pieza[] {
  const c = armar(false, 0);
  const suya = c.persona ? poner(c.piezas) : [];
  if (!c.persona || suya.length || f.filas.length !== 1) return [...c.piezas, ...suya];
  const otras = [armar(true, 0), armar(false, alto + PERSONA.aire)]
    .map((e) => ({ e, esta: e.persona ? poner(e.piezas) : [] }))
    .filter(({ e, esta }) => esta.length && e.tam >= c.tam * ACHICAR_POR_LA_PERSONA)
    .sort((a, b) => b.e.tam - a.e.tam);
  const mejor = otras[0];
  return mejor ? [...mejor.e.piezas, ...mejor.esta] : c.piezas;
}

/** La persona, parada en `y` y pegada a la derecha en `x`: del alto que dejan los textos, o nada si no queda lugar. */
function persona(piezas: readonly Pieza[], x: number, y: number, alto: number, color: string): Pieza[] {
  const izquierda = x - alto * PERSONA.proporcion - PERSONA.aire;
  let techo = y - alto;
  for (const p of piezas) if (p.tipo === "texto" && p.x + p.ancho > izquierda) techo = Math.max(techo, p.y + p.tam * 0.24 + PERSONA.aire);
  const queda = Math.round(y - techo);
  return queda < PERSONA.minimo ? [] : [{ tipo: "persona", x, y, alto: queda, color }];
}

/* ------------------------------------------------------------- las dos fotos */

/** El lado de la placa blanca del QR: lo que llega a medir con sus cuadritos de 6 px. */
export const LADO_DEL_QR = 234;

/**
 * La banda oscura de abajo: Tinkazo, la dirección, la fecha con entre cuántos, y el QR si va. En la de una empresa no va la
 * dirección: abajo ya dice Tinkazo, y dos veces la marca seguidas se leen de relleno. Vuelve cuando el resultado tenga un código
 * propio para escribir a mano.
 */
function banda(medir: Medidor, f: Foto, conQr: boolean): Pieza[] {
  const y = LADO - BANDA;
  const piezas: Pieza[] = [{ tipo: "caja", x: 0, y, w: LADO, h: BANDA, color: COLOR.noche }];
  const hasta = LADO - M - (conQr ? LADO_DEL_QR + 30 : 0);
  let x = M;
  if (f.logo) {
    // La fecha y entre cuántos no bajan de su piso: si no entran al lado de un logo apaisado, cede el logo.
    const texto = Math.ceil(Math.max(medir(f.fecha, CHICA), medir(f.entre, CHICA)) * PISO);
    const l = logoEnLaCuadrada(f.logo, hasta - x - 30 - texto);
    piezas.push({ tipo: "logo", ...l });
    x += l.w + 30;
  }
  const w = hasta - x;
  const chico = (texto: string, abajo: number): Pieza => suelto(medir, "fecha", texto, x, y + abajo, PISO, CHICA, COLOR.apagado, w);
  const junto = [f.fecha, f.entre].filter(Boolean).join(", ");
  // La fecha y entre cuántos van juntas en un renglón, o cada una en el suyo si no entran.
  const enDos = !!f.fecha && !!f.entre && medir(junto, CHICA) * PISO > w;
  const direccion = (abajo: number, tam: number): Pieza => suelto(medir, "direccion", SITIO, x, y + abajo, tam, DIRECCION, COLOR.crema, w);
  if (f.empresa && enDos) piezas.push(chico(f.fecha, 84), chico(f.entre, 132), ...tinkazo(medir, x, y + 200, 44, COLOR.crema, COLOR.rosa));
  else if (f.empresa) piezas.push(chico(junto, 108), ...tinkazo(medir, x, y + 180, 44, COLOR.crema, COLOR.rosa));
  else if (enDos) piezas.push(...tinkazo(medir, x, y + 68, 46, COLOR.crema, COLOR.rosa), direccion(127, 45), chico(f.fecha, 187), chico(f.entre, 229));
  else piezas.push(...tinkazo(medir, x, y + 81, 54, COLOR.crema, COLOR.rosa), direccion(155, 52), chico(junto, 222));
  if (conQr) piezas.push({ tipo: "qr", x: LADO - M - LADO_DEL_QR, y: y + (BANDA - LADO_DEL_QR) / 2, lado: LADO_DEL_QR });
  return piezas;
}

/** La foto para el chat. */
export function planCuadrada(medir: Medidor, f: Foto, conQr: boolean): Plan {
  const fondo = f.empresa?.color ?? COLOR.oro, color = letraSobre(fondo);
  const franja = f.empresa ? 164 : 0;
  const piezas: Pieza[] = [{ tipo: "caja", x: 0, y: 0, w: LADO, h: LADO, color: fondo }];
  if (f.empresa) piezas.push(...franjaDeLaMarca(medir, f.empresa, LADO, franja, M, 112, 72));
  const piso = LADO - BANDA;
  const medidas: Medidas = f.empresa
    ? { titulo: 72, tituloDeVarios: 60, nombre: 250, premio: f.filas.length > 1 ? 50 : 60, aire: 24, junto: 12, juntoDeVarios: 14, reserva: 0 }
    : { titulo: 92, tituloDeVarios: 64, nombre: 250, premio: 60, aire: 30, junto: 18, juntoDeVarios: 22, reserva: PERSONA.cuadrada.reserva };
  piezas.push(
    ...conPersona(
      f,
      (estrecho, dejar) => cuerpo(medir, f, M, LADO - 2 * M, franja + (f.empresa ? 32 : 46), piso - (f.empresa ? 38 : 44), medidas, color, fondo, estrecho, dejar),
      (ps) => persona(ps, LADO - M, piso, PERSONA.cuadrada.alto, color),
      // Lo que se mete en el medio: parada sobre la banda, por debajo del medio hay 44 que ya son suyos.
      PERSONA.cuadrada.alto - 44,
    ),
    ...banda(medir, f, conQr),
  );
  return { w: LADO, h: LADO, piezas };
}

const ALTO = 1920;

/** Lo que suma de alto el pie de la vertical cuando la fecha y entre cuántos van en dos renglones. */
const OTRO_RENGLON = 50;

/**
 * El pie de la vertical, que termina en `FIN`: la dirección y la fecha, con el logo de la comunidad si hay. Al lado de uno apaisado
 * la fecha y entre cuántos pueden no entrar juntas: van cada una en su renglón. En la de una empresa, la fecha y Tinkazo, sin la
 * dirección, como en la cuadrada.
 */
function pie(medir: Medidor, f: Foto, color: string, apagado: string): { arriba: number; piezas: Pieza[] } {
  const junto = [f.fecha, f.entre].filter(Boolean).join(", ");
  const libre = LADO - 2 * MV - (f.logo ? logoEnLaVertical(f.logo, 0).w + 40 : 0);
  const enDos = !f.empresa && !!f.fecha && !!f.entre && medir(junto, CHICA) * PISO > libre;
  const alto = f.empresa ? 112 : PIE_DE_LA_VERTICAL + (enDos ? OTRO_RENGLON : 0);
  const l = f.logo ? logoEnLaVertical(f.logo, alto) : null;
  const x = MV + (l ? l.w + 40 : 0), w = LADO - MV - x;
  const arriba = FIN - Math.max(alto, l?.h ?? 0);
  const y = FIN - alto - Math.max(0, ((l?.h ?? 0) - alto) / 2);
  const fecha = (abajo: number, texto = junto): Pieza => suelto(medir, "fecha", texto, x, Math.round(y + abajo), 40, CHICA, apagado, w);
  return {
    arriba,
    piezas: [
      ...(l ? [{ tipo: "logo", ...l } as const] : []),
      ...(f.empresa
        ? [fecha(40), ...tinkazo(medir, x, y + 106, 40, color)]
        : [suelto(medir, "direccion", SITIO, x, Math.round(y + 46), 58, DIRECCION, color, w), ...(enDos ? [fecha(112, f.fecha), fecha(112 + OTRO_RENGLON, f.entre)] : [fecha(112)])]),
    ],
  };
}

/** La foto para historias. Sin QR: la ve cualquiera, y quien la mira la tiene en su propia pantalla. */
export function planVertical(medir: Medidor, f: Foto): Plan {
  if (f.empresa) {
    const fondo = f.empresa.color, color = letraSobre(fondo);
    const abajo = pie(medir, f, color, color);
    const medidas: Medidas = { titulo: 88, tituloDeVarios: 72, nombre: 250, premio: 64, aire: 34, junto: 16, juntoDeVarios: 24, reserva: 0 };
    const c = cuerpo(medir, f, MV, LADO - 2 * MV, 482, abajo.arriba - 64, medidas, color, fondo);
    return { w: LADO, h: ALTO, piezas: [{ tipo: "caja", x: 0, y: 0, w: LADO, h: ALTO, color: fondo }, ...marcaSobreElColor(medir, f.empresa, LADO, MV, 262, 140, 84), ...c.piezas, ...abajo.piezas] };
  }
  const abajo = pie(medir, f, COLOR.crema, COLOR.apagado);
  // El nombre va en una tarjeta amarilla, entre Tinkazo y el pie.
  const RELLENO = 64, arriba = 382, piso = abajo.arriba - 48, x = MV + RELLENO;
  const medidas: Medidas = { titulo: 96, tituloDeVarios: 72, nombre: 250, premio: 62, aire: 30, junto: 18, juntoDeVarios: 26, reserva: PERSONA.vertical.reserva };
  const medio = conPersona(
    f,
    (estrecho, dejar) => cuerpo(medir, f, x, LADO - 2 * x, arriba + RELLENO, piso - RELLENO, medidas, COLOR.tinta, COLOR.oro, estrecho, dejar),
    (ps) => persona(ps, LADO - x - 10, piso, PERSONA.vertical.alto, COLOR.tinta),
    // Abajo del amarillo queda su relleno, que la persona ya ocupa parada sobre el borde.
    PERSONA.vertical.alto - RELLENO,
  );
  return {
    w: LADO,
    h: ALTO,
    piezas: [
      { tipo: "caja", x: 0, y: 0, w: LADO, h: ALTO, color: COLOR.noche },
      ...tinkazo(medir, MV, 341, 76, COLOR.crema, COLOR.rosa),
      { tipo: "muesca", x: MV, y: arriba, w: LADO - 2 * MV, h: piso - arriba, diente: 30, color: COLOR.oro },
      ...medio,
      ...abajo.piezas,
    ],
  };
}
