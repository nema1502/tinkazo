import { envolverConAviso, palabras, type Formas } from "../nombres";

/**
 * Ruleta en 3D: qué nombre lleva cada persona en su baranda y dónde va el cartelito de quien tiene la luz. Puro, para probarlo en Node.
 */

/** El lugar que pide cada nombre entre el de un lado y el del otro, y el alto de la persona desde el que le entran dos renglones debajo de la boca, contra la letra. */
export const PASO_DEL_NOMBRE = 2.6;
/** El lugar con el que un nombre de pila entra entero, o partido entre sílabas en dos renglones. */
export const PASO_COMODO = 3.75;
export const COMODA = 3.96;

const llano = (s: string): string => s.normalize("NFC").toLocaleLowerCase("es");

/** Lo menos que queda de un nombre de pila cortado con un punto: con menos letras nadie se encuentra («Migu.»). */
export const SE_RECONOCE = 7;

/**
 * El nombre de cada una para su baranda, en una pantalla parada: a la letra de la regla, sin achicarla, y sin dos que se lean igual.
 * Si nadie más se llama así, va el nombre de pila. Si no, con lo que la separa, en un renglón o en dos: «Diego R.», «Diego / Rojas».
 * `anchos` es el lugar de cada una, `medir`, lo que mide un texto a la letra con que se va a dibujar, y `renglones`, cuántos entran sin
 * taparle la cara a nadie: nunca salen más. Una palabra ancha se parte entre sílabas en esos dos, y una larguísima se corta con un punto
 * sin bajar de `SE_RECONOCE` letras. Null si a alguna no le entra así: van todos o ninguno, y ahí se nombra solo a quien tiene la luz.
 */
export function nombresDeLaGrada(nombres: readonly string[], formas: readonly Formas[], anchos: readonly number[], medir: (s: string) => number, renglones: 1 | 2 = 2): string[] | null {
  const pila = nombres.map((n) => palabras(n)[0] ?? ""), cuantas = new Map<string, number>();
  for (const p of pila) cuantas.set(llano(p), (cuantas.get(llano(p)) ?? 0) + 1);
  const usados = new Set<string>(), salen: string[] = [];
  for (const [i, entero] of nombres.entries()) {
    const ancho = anchos[i] ?? 0;
    const p = pila[i] as string, f = formas[i] as Formas, sola = p !== "" && cuantas.get(llano(p)) === 1;
    const enDos = (s: string): string[] => {
      const ws = palabras(s);
      return ws.length > 1 && renglones > 1 ? [`${ws[0]}\n${ws.slice(1).join(" ")}`, `${ws.slice(0, -1).join(" ")}\n${ws.at(-1)}`] : [];
    };
    const largas = [f[1], f[2], entero.trim()].filter(Boolean), numero = palabras(entero).at(-1) ?? "";
    const pruebas = [...(sola ? [p] : []), ...largas.flatMap((s) => [s, ...enDos(s)]), ...(renglones > 1 && /^[#\d]/u.test(numero) ? [numero] : [])];
    const libre = (s: string): boolean => !usados.has(llano(s).replaceAll("\n", " "));
    const entra = (s: string): boolean => s.split("\n").every((r) => medir(r) <= ancho);
    // Dos con la misma inicial y un apellido que no entra: las letras que alcanzan para separarlas, «Lucía / Fe.» y «Lucía / Fl.».
    const otros = nombres.flatMap((x, j) => (j !== i && llano(pila[j] as string) === llano(p) ? [llano(palabras(x)[1] ?? "")] : [])), suyo = [...(palabras(entero)[1] ?? "")];
    const corte = suyo.findIndex((_, k) => k < suyo.length - 1 && !otros.some((x) => x.startsWith(llano(suyo.slice(0, k + 1).join("")))));
    if (corte > 0) pruebas.push(`${p}${renglones > 1 ? "\n" : " "}${suyo.slice(0, corte + 1).join("")}.`);
    // Una sola palabra más ancha que su lugar se parte entre sílabas: achicada no se leía. En más renglones que los que entran, o partida sin guion, no va.
    const partida = (s: string): string[] => {
      const { lineas } = envolverConAviso(s, ancho, medir, true), bien = lineas.every((r, k) => k === lineas.length - 1 || /[-_]$/u.test(r) || s.includes(`${r} ${lineas[k + 1]}`));
      return renglones > 1 && lineas.length <= renglones && bien ? [lineas.join("\n")] : [];
    };
    const letras = [...p], cortada = letras.map((_, k) => `${letras.slice(0, letras.length - 1 - k).join("")}.`).slice(0, Math.max(0, letras.length - SE_RECONOCE));
    // Con otra que se llama igual, el corte lleva abajo lo que la separa: su número, o el principio de su apellido.
    const separa = /^[#\d]/u.test(numero) ? numero : corte >= 0 ? `${suyo.slice(0, corte + 1).join("")}.` : "";
    const enCorto = sola ? cortada.flatMap((s) => [s, ...partida(s)]) : renglones > 1 && separa ? cortada.map((s) => `${s}\n${separa}`) : [];
    const va = pruebas.find((s) => entra(s) && libre(s)) ?? [sola ? p : f[1], ...largas].filter(Boolean).flatMap(partida).find((s) => entra(s) && libre(s)) ?? enCorto.find((s) => entra(s) && libre(s));
    if (va === undefined) return null;
    usados.add(llano(va).replaceAll("\n", " "));
    salen.push(va);
  }
  return salen;
}

export interface Caja {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** La cabeza de alguien en la pantalla: el punto de arriba y el alto de los pies a la coronilla, en píxeles. */
export interface Cabeza {
  x: number;
  y: number;
  alto: number;
}

/** La cara de alguien, con las mejillas y los lentes. */
export const caraDe = (p: Cabeza): Caja => ({ x0: p.x - 0.2 * p.alto, x1: p.x + 0.2 * p.alto, y0: p.y + 0.07 * p.alto, y1: p.y + 0.42 * p.alto });

/** Lo que se ve de alguien, de la punta del gorro a su baranda: ahí un nombre ajeno se lee como suyo. */
export const siluetaDe = (p: Cabeza): Caja => ({ x0: p.x - 0.22 * p.alto, x1: p.x + 0.22 * p.alto, y0: p.y - 0.06 * p.alto, y1: p.y + 0.72 * p.alto });

/** Cuánto se angosta como mucho un nombre de la baranda para entrar entre los de al lado. El alto de la letra no cambia. */
export const ANGOSTA = 0.85;

/** Lo que separa a los dos más juntos de una misma fila, y el lugar que tiene el nombre de cada una, contando que se lo puede angostar. */
export function lugarDeLosNombres(cabezas: readonly (Cabeza | undefined)[], sw: number, letra: number): { paso: number; anchos: number[] } {
  let paso = sw * 0.9;
  cabezas.forEach((p, i) => {
    const q = cabezas[i + 1];
    if (p && q && Math.abs(p.y - q.y) < p.alto * 0.2) paso = Math.min(paso, Math.abs(p.x - q.x));
  });
  // En la punta el nombre se corre para adentro: ahí tiene menos lugar.
  return { paso, anchos: cabezas.map((p) => Math.max(letra * 2, Math.min(paso, p ? (paso + Math.min(p.x, sw - p.x)) / 1.5 : paso) - 3) / ANGOSTA) };
}

/** Hasta dónde llegan los ojos y los lentes de alguien, contra su alto, desde la coronilla: lo que ningún nombre de la fila de atrás le tapa. */
export const OJOS = 0.25;

/**
 * El nombre en la baranda, en la pantalla: `y` es el pie del texto, y de `y0` a `y1`, lo que ocupa su placa. En dos renglones baja un poco:
 * así empieza debajo de la boca de su dueña y termina antes de los ojos de quien está adelante.
 */
export function enSuBaranda(p: Pick<Cabeza, "y" | "alto">, letra: number, renglones: number): { y: number; y0: number; y1: number } {
  const y = p.y + p.alto * 0.8 + letra * (renglones > 1 ? 0.97 : 0.62);
  return { y, y0: y - letra * (1.02 * renglones + 0.43), y1: y - letra * 0.14 };
}

/** Dónde termina la cara, con la sonrisa entera, contra el alto de la persona. */
const PERA = 0.5;
/** Lo que un nombre puede rozar una boca o unos ojos, contra la letra: menos de un píxel en un celular. La cámara los corre eso mientras se alza. */
export const ROZA = 0.06;
/**
 * Lo mismo con la letra más grande, la de quien tiene la luz: crece para abajo, así nunca le tapa su propia cara. `hasta` es dónde empiezan los
 * ojos de quien está adelante: si no llega a librar toda la sonrisa de su dueña, sube hasta el borde de su cara.
 */
export function grandeEnSuBaranda(p: Cabeza, letra: number, renglones: number, hasta = Infinity): { y: number; y0: number; y1: number } {
  const va = enSuBaranda(p, letra, renglones), baja = Math.max(caraDe(p).y1 - ROZA * letra - va.y0, Math.min(Math.max(0, p.y + PERA * p.alto - va.y0), hasta - va.y1));
  return { y: va.y + baja, y0: va.y0 + baja, y1: va.y1 + baja };
}

/**
 * Cuántos renglones le entran a los nombres de la baranda: que empiecen debajo de la boca de su dueña y terminen antes de los ojos de
 * quien está adelante. Cero: la gente está muy junta o es muy chica, y no van. `cabezas`, las de toda la gente, y `paso`, lo que separa
 * a dos de una misma fila.
 */
export function renglonesDeLaBaranda(cabezas: readonly Cabeza[], letra: number, paso: number): 0 | 1 | 2 {
  if (paso < PASO_DEL_NOMBRE * letra) return 0;
  const entran = (renglones: number): boolean => cabezas.every((a) => {
    const va = enSuBaranda(a, letra, renglones);
    return va.y0 >= caraDe(a).y1 - ROZA * letra && !cabezas.some((b) => b.y > a.y + 0.2 * a.alto && Math.abs(b.x - a.x) < paso && va.y1 > b.y + OJOS * b.alto + ROZA * letra);
  });
  return entran(2) ? 2 : entran(1) ? 1 : 0;
}

/** Un nombre encendido: de quién es, lo que mide de ancho a su tamaño de siempre y en cuántos renglones va. */
export interface Encendido {
  p: Cabeza;
  ancho: number;
  renglones: number;
  /** Lo que mide sin angostar, si va angostado para no pisar al de al lado. Encendido, va entero cuando entra. */
  entero?: number;
}
/** Dónde va cada nombre encendido, con la caja de su placa, y cuánto más grande que los demás. */
export interface NombresEncendidos {
  crece: number;
  cajas: (Caja & { x: number; y: number; entero?: boolean })[];
}
/**
 * Los nombres de quienes tienen la luz: hasta `pide` veces más grandes, todos iguales, y nunca menos que los demás. Crecen lo que entra sin que
 * una placa pise a otra ni le tape los ojos o la boca a nadie, ni adelante ni al lado (`gente`, todas las cabezas). `aire` es lo que la placa le saca al nombre de
 * cada lado: si ni a su tamaño de siempre entran dos vecinas, la placa se ajusta al nombre.
 */
export function nombresEncendidos(quienes: readonly Encendido[], gente: readonly Cabeza[], o: { letra: number; pide: number; sw: number; aire: number }): NombresEncendidos {
  const { letra, pide, sw } = o;
  // De los ojos a la boca de los demás. `frente`: dónde empiezan los de quien está justo adelante, debajo del nombre.
  const deLosDemas = quienes.map(({ p }) => gente.filter((b) => b.x !== p.x || b.y !== p.y).map((b): Caja => ({ ...caraDe(b), y0: b.y + OJOS * b.alto + ROZA * letra })));
  const frente = quienes.map(({ p, ancho }, i) => Math.min(...(deLosDemas[i] as Caja[]).filter((c) => c.y0 > p.y + PERA * p.alto && c.x0 < p.x + ancho / 2 && c.x1 > p.x - ancho / 2).map((c) => c.y0)));
  const una = ({ p, renglones }: Encendido, ancho: number, i: number, crece: number, aire: number): NombresEncendidos["cajas"][number] => {
    const medio = Math.min((ancho * crece) / 2 + aire, sw / 2), x = Math.max(medio, Math.min(sw - medio, p.x)), va = grandeEnSuBaranda(p, letra * crece, renglones, frente[i]);
    return { x, x0: x - medio, x1: x + medio, ...va };
  };
  const con = (crece: number, aire: number): NombresEncendidos["cajas"] => quienes.map((q, i) => una(q, q.ancho, i, crece, aire));
  const tapa = (a: Caja, i: number): boolean => (deLosDemas[i] as Caja[]).some((c) => a.y1 > c.y0 + 1e-6 && chocan(a, c)), entran = (cajas: NombresEncendidos["cajas"]): boolean => cajas.every((a, i) => !tapa(a, i) && !cajas.some((b, j) => j > i && chocan(a, b)));
  /** Los demás ya están apagados y pueden quedar abajo: a quien va angostado se le devuelve su ancho, si no pisa a otra encendida ni le tapa la cara a nadie. */
  const sinAngostar = (crece: number, cajas: NombresEncendidos["cajas"], aire: number): NombresEncendidos => {
    quienes.forEach((q, i) => {
      if (!q.entero || q.entero <= q.ancho || q.entero * crece + 2 * aire > sw) return;
      const a = una(q, q.entero, i, crece, aire);
      if (!tapa(a, i) && !cajas.some((b, j) => j !== i && chocan(a, b))) cajas[i] = { ...a, entero: true };
    });
    return { crece, cajas };
  };
  let cajas = con(pide, o.aire);
  if (entran(cajas)) return sinAngostar(pide, cajas, o.aire);
  // Lo más grande que entra, entre el tamaño de siempre y el que se pide.
  let [si, no] = [1, pide];
  for (let k = 0; k < 12; k++) {
    const m = (si + no) / 2;
    if (entran(con(m, o.aire))) si = m;
    else no = m;
  }
  cajas = con(si, o.aire);
  return si > 1 || entran(cajas) ? sinAngostar(si, cajas, o.aire) : sinAngostar(1, con(1, 0), 0);
}

const chocan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Lo que tardan en apagarse los nombres de quienes no ganaron, desde que la rueda se queda, en segundos. */
const SE_APAGA_EN = 0.2;
/**
 * Cuánto se ve el nombre de la baranda de alguien que no ganó, de 0 a 1, a los `desdeLaTraba` segundos de quedarse la rueda: se apagan todos y
 * queda uno solo, el de quien tiene la luz. Antes de la traba, todos: apagar uno diría quién va a ganar.
 */
export const seVeSuNombre = (desdeLaTraba: number): number => (desdeLaTraba <= 0 ? 1 : Math.max(0, 1 - desdeLaTraba / SE_APAGA_EN));

/** Cuánto más grande va el nombre de quien tiene la luz, y el de quien se quedó con ella, si entra (`nombresEncendidos`). */
export const CON_LUZ = 1.35, SE_QUEDO = 1.7;
/** Hasta cuántos gajos por segundo real la flecha pasa lo bastante despacio para nombrar a quien señala: cada gajo dura al menos 0,4 s, lo mismo que `NOMBRA_BAJO_DE` en `wheel-beats.ts`. */
export const SE_NOMBRA_BAJO_DE = 2.5;
/** Si a `w` gajos por segundo real la flecha ya señala a alguien el tiempo suficiente para leer su nombre. Solo desde que la rueda empieza a frenar (`frena`): al arrancar también va lento, y ahí parecería que ya se eligió a alguien. */
export const seNombraAlQueSenala = (w: number, frena: boolean): boolean => frena && w <= SE_NOMBRA_BAJO_DE;
/** Deja un nombre de la baranda a su tamaño de siempre, angostado a `angosta`, y dice cuánto mide así y cuánto sin angostar. Siempre desde el mismo estado: no importa cómo quedó en el cuadro anterior. */
export function aSuTamano(tx: { readonly width: number; readonly scale: { set(x: number, y: number): void } }, angosta: number): { ancho: number; entero: number } {
  tx.scale.set(angosta, 1);
  const ancho = tx.width;
  return { ancho, entero: ancho / angosta };
}
/** Cuánto se ven los nombres de los demás mientras la luz está en alguien. */
export const SIN_LUZ = 0.62;
/**
 * El de quien no tiene la luz, en cualquier momento: más tenue mientras otra persona la tiene, y nunca borrado antes de que la rueda se quede. Sin
 * nombre parecía que ya había quedado afuera. Si cae sobre la placa encendida, la placa va encima. Al trabarse la rueda se apaga desde como
 * estaba: ninguno vuelve a prenderse justo en el golpe. `desdeLaTraba` es negativo hasta que la rueda se queda.
 */
export const nombreDeLosDemas = (hayLuz: boolean, desdeLaTraba: number): number => (hayLuz ? SIN_LUZ : 1) * seVeSuNombre(desdeLaTraba);

/** Hasta dónde se aleja un cartelito de la cara de su dueño, contra el alto de la persona o el del cartelito: del borde de la cara al del cartelito. */
export const SE_ALEJA = { persona: 0.8, cartelito: 1.3 } as const;
/** Cuánto más cerca puede quedar una cara ajena sin que el cartelito se lea como de ella, contra el alto de la persona. */
const ES_IGUAL = 0.04;

/**
 * Dónde va el cartelito de quien tiene la luz: el centro. Pegado a su cara, arriba o en el pecho, y si ahí taparía la cara de otra
 * persona, lo más cerca que se pueda sin taparla. Tampoco va donde se leería como de otra: más cerca de una cara ajena que de la suya, y
 * con la colita pasándole por encima a alguien (`caras`, las de los demás). Si no hay ningún lugar cerca, null: el nombre lo dice el
 * relator. `antes` es dónde estaba, contado desde la cabeza: mientras sirva, se queda, así no salta mientras la cámara se mueve.
 */
export function lugarDelCartelito(o: { de: Cabeza; w: number; h: number; caras?: readonly Caja[]; ocupado: readonly Caja[]; zona: Caja; antes?: { dx: number; dy: number } | null; aire?: number }): { x: number; y: number } | null {
  const { de, w, h, zona, aire = 2 } = o, cara = caraDe(de), medio = de.y + 0.245 * de.alto, tope = Math.max(SE_ALEJA.persona * de.alto, SE_ALEJA.cartelito * h);
  const caja = (x: number, y: number): Caja => ({ x0: x - w / 2 - aire, x1: x + w / 2 + aire, y0: y - h / 2 - aire, y1: y + h / 2 + aire });
  const entreCajas = (c: Caja, k: Caja): number => Math.hypot(Math.max(0, k.x0 - c.x1, c.x0 - k.x1), Math.max(0, k.y0 - c.y1, c.y0 - k.y1)), lejos = (c: Caja): number => entreCajas(c, cara);
  const cerca = (o.caras ?? []).filter((k) => entreCajas(k, cara) <= 2 * tope + w + h);
  /** Que se lea como suyo: ninguna cara ajena más cerca que la suya. Así tampoco hay nadie en el camino de la colita. */
  const esSuyo = (c: Caja): boolean => {
    const suya = lejos(c) - ES_IGUAL * de.alto;
    return !cerca.some((k) => chocan(c, k) || entreCajas(c, k) < suya);
  };
  const sirve = (x: number, y: number): boolean => {
    const c = caja(x, y);
    return c.x0 >= zona.x0 && c.x1 <= zona.x1 && c.y0 >= zona.y0 && c.y1 <= zona.y1 && lejos(c) <= tope && !chocan(c, cara) && !o.ocupado.some((k) => chocan(c, k)) && esSuyo(c);
  };
  if (o.antes && sirve(de.x + o.antes.dx, de.y + o.antes.dy)) return { x: de.x + o.antes.dx, y: de.y + o.antes.dy };
  let mejor: { x: number; y: number } | null = null, cuesta = Infinity;
  const paso = Math.max(2, 0.04 * de.alto), nx = Math.ceil((0.2 * de.alto + tope + w / 2) / paso), ny = Math.ceil((0.18 * de.alto + tope + h / 2 + aire) / paso);
  for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) {
    const x = de.x + i * paso, y = medio + j * paso, c = 2.2 * lejos(caja(x, y)) + Math.abs(x - de.x) + 0.02 * Math.abs(y - medio) + (y > medio ? 0.02 * de.alto : 0);
    if (c < cuesta && sirve(x, y)) [mejor, cuesta] = [{ x, y }, c];
  }
  return mejor;
}

/**
 * La colita del cartelito, que señala a su dueño: la base, sobre el borde del cartelito, y la punta, a mitad de camino de la cara para no
 * taparle la boca. Null si ya está pegado.
 */
export function colitaDe(de: Cabeza, c: Caja): { base: [number, number, number, number]; punta: [number, number] } | null {
  const cara = caraDe(de), cy = (c.y0 + c.y1) / 2, fy = (cara.y0 + cara.y1) / 2, g = Math.min(0.09 * de.alto, (c.y1 - c.y0) * 0.35);
  const x = Math.max(c.x0 + 1.6 * g, Math.min(c.x1 - 1.6 * g, de.x));
  // Arriba o abajo de la cara: sale del borde que mira hacia ella. Al costado, del costado.
  if (c.y1 <= cara.y0 || c.y0 >= cara.y1) {
    const y = cy < fy ? c.y1 : c.y0, hasta = cy < fy ? cara.y0 : cara.y1;
    if (Math.abs(hasta - y) < 0.06 * de.alto) return null;
    return { base: [x - g, y, x + g, y], punta: [(x + Math.max(cara.x0, Math.min(cara.x1, de.x))) / 2, (y + hasta) / 2] };
  }
  const x0 = c.x1 < de.x ? c.x1 : c.x0, borde = c.x1 < de.x ? cara.x0 : cara.x1, y = Math.max(c.y0 + 1.2 * g, Math.min(c.y1 - 1.2 * g, fy));
  return { base: [x0, y - g, x0, y + g], punta: [(x0 + borde) / 2, (y + fy) / 2] };
}
