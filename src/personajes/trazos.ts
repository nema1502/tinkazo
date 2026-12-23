/**
 * El dibujo de cada persona: su muñeco de los juegos, visto de frente y con pocas curvas. Es lo que se ve donde no hay 3D y mientras llega
 * el retrato (`retrato.ts`), así que la cabeza, los ojos, el gorro y los hombros caen en el mismo lugar que en él.
 *
 * Los contornos salen de las piezas del muñeco (`contornos.ts`) y acá se les suman la cara, los brazos y el volumen: una sombra abajo a la
 * derecha y un brillo arriba a la izquierda. Las medidas son las del muñeco: el cero está en el piso, entre los pies, y para arriba es más.
 *
 * De acá sale una lista de trazos con su lugar en la paleta. `svg.ts` y `lienzo.ts` los pintan, y ninguno sabe de quién son.
 */
import { CONTORNOS } from "./contornos";
import { CARAS, CON_CONTORNO } from "./dibujos";
import { GORRO, type Eleccion, type Expresion } from "./motor";
import { TINTA } from "./paleta";
import { enPasos, type Nivel, type Pose } from "./poses";

type P = readonly [x: number, y: number];
/** Una forma llena, o una línea si dice qué tan gruesa es. */
export interface Trazo {
  readonly d: string;
  /** Su lugar en la paleta (`TINTA`), con `SOMBRA` o `MEDIA` si ahí no le da la luz. */
  readonly tinta: number;
  readonly ancho?: number;
  readonly alfa?: number;
}
interface Parte { readonly tinta: number; readonly como: number; readonly ancho: number; readonly v: P[] }

/** Cómo va cada parte de un contorno. Las marcas las pone `contornos-texto.mjs`. */
export const PAREJO = 1, PAR = 2, TRAZO = 4, VOL = 8, FINO = 16, FIJO = 32;
/** Lo que se le suma al lugar de un color para tenerlo en sombra, o en el medio entre la sombra y la luz. */
export const SOMBRA = 32, MEDIA = 64;

let leidas: Record<string, Parte[]> | undefined;
/** Los contornos de todas las piezas. El camino de ida está en `scripts/lib/contornos-texto.mjs`. */
export function leer(): Record<string, Parte[]> {
  const nombres = CON_CONTORNO.split(" ");
  return leidas ??= Object.fromEntries(CONTORNOS.split(" ").map((texto, n) => {
    let i = 0;
    const toma = (): number => texto.charCodeAt(i++) - 35, corre = (): number => { const k = toma() - 34; return k * (0.6 + 0.004 * Math.abs(k)); }, partes: Parte[] = [];
    while (i < texto.length) {
      const tinta = toma(), como = toma(), cuantos = toma(), ancho = como & TRAZO ? toma() / 10 : 0;
      const van = (): number[] => { let x = 0; return Array.from({ length: cuantos }, () => (x += corre())); }, xs = van(), ys = van();
      partes.push({ tinta, como, ancho, v: xs.map((x, k) => [x, ys[k]!] as const) });
    }
    return [nombres[n], partes];
  }));
}

/** Lo que ocupa una forma, con signo: más o menos, según para qué lado gira. */
const area = (v: readonly P[]): number => v.reduce((a, [x, y], i) => { const q = v[(i + 1) % v.length]!; return a + x * q[1] - y * q[0]; }, 0);
/**
 * Una curva cerrada que pasa por el medio de cada dos puntos, o una abierta que va del primero al último. Se redondea sin que el error se junte.
 * Las cerradas giran todas para el mismo lado: dos que se pisan en un mismo trazo se suman, y al revés dejarían un agujero.
 */
function curva(v: readonly P[], abierta?: boolean): string {
  if (!abierta && area(v) < 0) v = [...v].reverse();
  const n = v.length, r = Math.round;
  let [x, y] = (abierta ? v[0]! : [(v[n - 1]![0] + v[0]![0]) / 2, (v[n - 1]![1] + v[0]![1]) / 2]).map(r) as [number, number], d = `M${x} ${y}`;
  const suma = (a: number, b: number): string => { const t = `${a - x}${b < y ? "" : " "}${b - y}`; x = a; y = b; return t; };
  if (n < 3) return `${d}l${n > 1 ? suma(r(v[1]![0]), r(v[1]![1])) : "0 0"}`;
  const desde = +!!abierta, hasta = abierta ? n - 1 : n;
  let [cx, cy] = v[desde]!.map(r) as [number, number];
  d += `q${cx - x}${cy < y ? "" : " "}${cy - y}`;
  for (let i = desde; i < hasta; i++) {
    const q = v[(i + 1) % n]!, fin = abierta && i === hasta - 1;
    const a = fin ? r(q[0]) : r((cx + q[0]) / 2), b = fin ? r(q[1]) : r((cy + q[1]) / 2), t = suma(a, b);
    // Cada punto que sigue es el reflejo del de antes: alcanza con decir dónde termina cada tramo.
    d += i === desde ? `${t[0] === "-" ? "" : " "}${t}` : `${i === desde + 1 ? "t" : t[0] === "-" ? "" : " "}${t}`;
    [cx, cy] = [2 * a - cx, 2 * b - cy];
  }
  return abierta ? d : `${d}z`;
}

/** De dónde viene la luz: de arriba y de la izquierda. En el dibujo, para abajo es más. */
const LUZ: P = [-0.55, -0.83], LUZ_SUAVE = 0.32, LUZ_DE_ATRAS = 0.45;
/** Hacia afuera de una curva cerrada, en cada punto, y qué tan lejos están sus dos vecinos. */
function afuera(v: readonly P[]): (readonly [number, number, number])[] {
  const n = v.length, s = area(v) > 0 ? 1 : -1;
  return v.map((_, i) => { const a = v[(i + n - 1) % n]!, b = v[(i + 1) % n]!, x = (b[1] - a[1]) * s, y = (a[0] - b[0]) * s, l = Math.hypot(x, y) || 1; return [x / l, y / l, l]; });
}
/** La misma forma sin su lado en sombra. En una punta fina se corre menos: si no, saldría por el otro costado. */
const alSol = (v: readonly P[], cuanto: number): P[] => { const n = afuera(v); return v.map(([x, y], i) => { const [a, b, l] = n[i]!, k = Math.min(cuanto, l / 4) * Math.max(0, 0.15 - a * LUZ[0] - b * LUZ[1]) ** 0.8; return [x - a * k, y - b * k]; }); };
/** Por dónde va el brillo de una forma: su lado más largo de arriba a la izquierda, un poco adentro, y qué tan largo es para cada lado. */
function brillo(v: readonly P[], adentro: number, largo: number): P[] {
  const n = afuera(v), da = n.map(([a, b, l]) => l * (a * LUZ[0] + b * LUZ[1])), i = da.indexOf(Math.max(...da)), en = (k: number): P => { const j = (i + k + v.length) % v.length, [x, y] = v[j]!, [a, b] = n[j]!; return [x - a * adentro, y - b * adentro]; };
  const medio = en(0), hacia = (k: number): P => { const p = en(k); return entre(medio, p, Math.min(1, largo / Math.hypot(p[0] - medio[0], p[1] - medio[1]))); };
  return [hacia(-1), medio, hacia(1)];
}

/** Lo que hace falta para dibujar a alguien, sin su nombre: sus piezas y su paso, de 0 a 996, que es cómo se para. */
export interface Rasgos { readonly p: Eleccion; readonly paso: number }
/** El dibujo en un cuadrado de `lado` puntos. `bordes` son las formas que se ven por afuera, para el resplandor y el aire. */
export interface Dibujo { readonly lado: number; readonly trazos: readonly Trazo[]; readonly bordes: readonly Borde[] }
export interface Borde { readonly d: string; readonly ancho: number }

/** Las bocas de `NOMBRES`, en su orden: medio ancho, altura, cuánto suben las puntas y cuánto se abre. */
const BOCAS = [[3.1, -7.5, 1.15, 0], [3.9, -6.3, 0.95, 3.4], [2.3, -7.4, 0.7, 0], [3.5, -6.9, 1.15, 1.5], [3.7, -6.7, 1.05, 2]] as const;
/** Los dos costados. */
const DOS = [1, -1] as const;
const entre = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Un punto de un arco que va de `a` a `c` y se abre hacia `b`. */
const enArco = (a: P, b: P, c: P, t: number): P => entre(entre(a, b, t), entre(b, c, t), t);

/** De la figura quieta se ve lo mismo que en el retrato. Con los brazos en alto, la chica se aleja para que entren y la grande va de cuerpo entero. */
const vista = (grande: boolean, pose: unknown): readonly [number, number, number, number] => { const [x, y] = !pose ? [24, 15.6] : grande ? [50, 0] : [43.2, 15.6], u = grande ? 10 : 3; return [x, y, u, Math.round(2 * x * u)]; };

export function dibujar({ p, paso }: Rasgos, nivel: Nivel, expresion?: Expresion, pose?: Pose): Dibujo {
  const grande = nivel === "grande", entera = !!pose && grande, [X0, ABAJO, u, lado] = vista(grande, pose);
  const f = (paso / 997) * 40, s = p.lado === "derecha" ? -1 : 1, saluda = expresion === "saluda", festeja = pose && !saluda, quieta = !pose && !saluda;
  // La misma postura del retrato: hacia dónde mira y cuánto se inclina.
  const cadera = s * (quieta ? 0.018 * Math.sin(0.32 + f) : saluda ? -0.03 : 0), gira = festeja ? 0 : 0.2;
  const mira = gira + s * (quieta ? 0.07 * Math.sin(0.21 + f) : festeja ? 0 : 0.05), ladea = s * (quieta ? (p.pose === "ladeada" ? 0.1 : p.pose === "atenta" ? -0.07 : 0) + 0.03 * Math.sin(0.28 + f) : festeja ? 0 : -0.1), cabecea = quieta ? 0 : -0.04;
  const ladear = ([x, y]: P, a: number, eje: number): P => [x * Math.cos(a) - (y - eje) * Math.sin(a), eje + x * Math.sin(a) + (y - eje) * Math.cos(a)];
  const enPapel = (q: P): P => { const [x, y] = ladear(q, cadera, 12); return [(x + X0) * u, lado - (y - ABAJO) * u]; };
  /** Los puntos de la cabeza se cuentan desde su centro, y los del cuerpo, desde la altura 20. Al girar, lo que está adelante se corre más. */
  const enCabeza = ([a, y]: P, fijo = 0): P => { const x = s * a, z = fijo ? 0 : 0.9 * Math.sqrt(Math.max(0, 180 - x * x - 0.8 * y * y)); return enPapel(ladear([fijo ? x : x * Math.cos(mira) + z * Math.sin(mira), y + 43 - z * cabecea], ladea, 31)); };
  const enCuerpo = ([a, y]: P): P => { const x = s * a; return enPapel([x * Math.cos(gira) + 7.4 * Math.sqrt(Math.max(0, 1 - (x / 10) ** 2)) * Math.sin(gira), y + 20]); };
  const trazos: Trazo[] = [], luces: P[][] = [], bordes = new Map<number, string>();
  let en: (q: P, fijo?: number) => P = enCuerpo;
  /**
   * Hasta dónde llega cada trazo: a la izquierda, arriba y, con el signo cambiado, a la derecha y abajo. El que tiene el mismo color que uno
   * de antes se le suma si nada de lo que hay en el medio lo toca.
   */
  const llega: number[][] = [];
  const pinta = (tinta: number, d: string, v: readonly P[], ancho = 0, alfa?: number): void => {
    const w = Math.round(ancho * u) || undefined, a = (ancho * u) / 2 - 1, caja = [0, 1, 2, 3].map((i) => Math.min(...v.map((q) => (i < 2 ? q[i]! : -q[i - 2]!))) - a);
    for (let i = trazos.length; i--;) {
      const t = trazos[i]!, l = llega[i]!;
      if (t.tinta === tinta && t.ancho === w && t.alfa === alfa) {
        trazos[i] = { ...t, d: t.d + d };
        llega[i] = l.map((q, j) => Math.min(q, caja[j]!));
        return;
      }
      if (caja.every((q, j) => q + l[(j + 2) % 4]! < 0)) break;
    }
    trazos.push({ d, tinta, ancho: w, alfa });
    llega.push(caja);
  };
  /** La luz de atrás en el pelo oscuro, igual que en el muñeco: de noche se separa del fondo, y sobre algo claro no se nota. */
  const luzDeAtras = new Map<number, string>();
  const porAfuera = (tinta: number, d: string, ancho = 0): void => {
    for (const a of p.tonoPelo !== "claro" && (tinta === TINTA.pelo || tinta === TINTA.peloSombra) ? [bordes, luzDeAtras] : [bordes]) a.set(ancho, (a.get(ancho) ?? "") + d);
  };
  /** Una línea. Lo que cae abajo del cuadro no se dibuja, y la gorda también se ve por afuera. */
  const linea = (tinta: number, ancho: number, v: readonly P[], alfa?: number, fijo?: number): void => {
    const l = v.map((q) => en(q, fijo));
    if (!l.some(([, y]) => y < lado + (ancho * u) / 2)) return;
    const d = curva(l, true);
    pinta(tinta, d, l, ancho, alfa);
    if (ancho > 2.6) porAfuera(tinta, d, Math.round(ancho * u));
  };
  /** Un óvalo es una línea corta y gorda. */
  const mancha = (tinta: number, x: number, y: number, rx: number, ry: number): void => { const a = Math.max(0, rx - ry), b = Math.max(0, ry - rx); linea(tinta, 2 * Math.min(rx, ry), [[x - a, y - b], [x + a, y + b]]); };
  const formas = (partes: readonly Parte[] = []): void => {
    for (const { tinta, como, ancho, v } of partes) {
      if (como & FINO && !grande) continue;
      const lados = como & PAR ? DOS : [1];
      if (como & TRAZO) { for (const k of lados) linea(tinta, ancho, v.map(([x, y]) => [k * x, y]), undefined, como & FIJO); continue; }
      const todos = como & PAREJO ? [...v, ...v.slice(1, -1).reverse().map(([x, y]): P => [-x, y])] : v, ls = lados.map((k) => todos.map(([x, y]) => en([k * x, y], como & FIJO)));
      const vol = como & VOL && (grande || tinta === TINTA.piel), g = (como & PAR ? 0.8 : 1.9) * u;
      for (const l of ls) { const d = curva(l); porAfuera(tinta, d); pinta(vol ? tinta + SOMBRA : tinta, d, l); }
      if (como & VOL && !(como & PAR) && tinta !== TINTA.piel && en === enCabeza) luces.push(brillo(ls[0]!, 2.4 * u, 4 * u));
      if (vol) for (const l of ls) {
        // La grande va en tres pasos: el borde en sombra, el medio y donde le da la luz.
        if (grande) pinta(tinta + MEDIA, curva(alSol(l, g * 0.55)), l);
        pinta(tinta, curva(alSol(l, grande ? g * 1.7 : g)), l);
      }
    }
  };

  const piezas = leer(), conGorro = GORRO.test(p.pelo), propio = /melena|ondas/.test(p.pelo), corta = p.cuerpo === "remera", poncho = p.cuerpo === "poncho", // Lo que lleva en la cabeza sobresale: los brazos que suben lo esquivan, como en el muñeco.
    ala = /sombrero/.test(p.pelo) ? 1 : /auri|boina|chulo|trenzas|puntas|alto|revuelto|jopo/.test(p.pelo) ? 0.65 : 0.25;
  // Los brazos: del hombro a la muñeca, pasando por el codo. Las manos suben por afuera, en arco, hasta el costado de la cara: nunca se estiran por arriba de la cabeza.
  const sube = pose ? enPasos(nivel, pose.sube) : 0;
  const brazos = DOS.map((k): P[] => {
    if (saluda && k > 0) return [[8.6, 6], [16.4, 6.6], [19.4, 15]];
    if (!sube) return [[9.4, 5.6], [9.4, -1], [9.3, -7]].map(([x, y]) => [k * x!, y!]);
    const hombro: P = [9, 5.6 + 1.4 * sube], codo = enArco([9.6, -0.6], [17 + 4 * ala, 2], [18.6 + 5 * ala, 8.6], sube), mano = enArco([10.4, -6.6], [27 + 4 * ala, 3], [22.6 + 3.4 * ala, 21], sube);
    return [hombro, entre(codo, hombro, 0.22), entre(codo, mano, 0.22), mano].map(([x, y]) => [k * x, y]);
  });
  const puno = /buzo|camisa/.test(p.cuerpo) ? TINTA.ropa2 : TINTA.ropa + SOMBRA, gordo = p.cuerpo === "campera" ? 7.8 : 6.7;
  // En la chica el brazo es una sola línea, apenas más oscura que el cuerpo: así se separan sin gastar otra.
  const delBrazo = (tinta: number, ancho: number, v: readonly P[]): void => {
    linea(tinta + (grande ? SOMBRA : MEDIA), ancho, v);
    if (grande) linea(tinta, ancho - 1.6, v.map(([x, y]) => [x - 0.6 * s, y + 0.3]));
  };
  const elBrazo = (v: readonly P[]): void => {
    if (!corta) { delBrazo(TINTA.ropa, gordo, v); return; }
    delBrazo(TINTA.piel, 4.6, v);
    // La manga corta termina en su borde, que asoma por debajo.
    const [a, b] = v as [P, P], hasta = v.length < 4 ? 0.45 : 0.8;
    linea(TINTA.ropa2, 7.2, [a, entre(a, b, hasta)]);
    delBrazo(TINTA.ropa, 7.4, [a, entre(a, b, hasta - 0.18)]);
  };
  /**
   * El puño y la mano, con su pulgar hacia adentro. En alto los dedos van para arriba, como en el muñeco: el antebrazo se cierra sobre la
   * cabeza y la mano no.
   */
  const laMano = (v: readonly P[]): void => {
    const [[ax, ay], [x, y]] = v.slice(-2) as [P, P], k = Math.sign(x), l = Math.hypot(x - ax, y - ay), dx = (x - ax) / l, dy = (y - ay) / l;
    const ex = k * Math.max(-0.287, dx * k), ey = Math.sign(dy) * Math.sqrt(1 - ex * ex), en = (q: number): P => [x + ex * q, y + ey * q], palma = [en(0.8), en(4.3 + 0.7 * ey)], [a, b] = en(1.4);
    linea(TINTA.piel + (grande ? SOMBRA : 0), 4.4, palma);
    if (grande) linea(TINTA.piel, 3, palma.map(([a, b]) => [a, b + 0.3]));
    if (grande || dy > 0) linea(TINTA.piel, 1.9, [[a, b], [a - 3.2 * k, b + 0.4 + 1.8 * ey]]);
    if (!corta) linea(puno, 2.4, [[x - dy * 2.1, y + dx * 2.1], [x + dy * 2.1, y - dx * 2.1]]);
  };

  // De atrás para adelante: el pelo que cae, las piernas, los brazos, el cuerpo con lo que lleva, la cabeza y su pelo.
  en = enCabeza;
  formas(piezas[`${propio ? p.pelo : p.suelto}-`]);
  if (grande) formas(piezas.nuca);
  en = enCuerpo;
  if (entera) formas(piezas.piernas);
  linea(TINTA.piel + SOMBRA, 8.4, [[0, 6], [0, 11]]);
  // Todos los brazos salen de atrás del cuerpo, también el que saluda: por delante, su hombro parecía una pieza suelta sobre el pecho.
  const enAlto = saluda ? brazos.slice(0, 1) : sube ? brazos : [];
  for (const v of brazos) if (enAlto.includes(v)) elBrazo(v); else if (!poncho) { elBrazo(v); if (entera) laMano(v); }
  if (!/campera|poncho/.test(p.cuerpo)) formas(piezas.tronco);
  const luz: P[] = [[-6.2 * s, 4.4], [-7.3 * s, 2.4], [-7.4 * s, -1.4]];
  if (!poncho) { if (grande) linea(TINTA.blanco, 1.5, luz, LUZ_SUAVE); else luces.push(luz.map((q) => en(q))); }
  formas(piezas[p.cuerpo]);
  formas(piezas[p.detalle]);
  en = enCabeza;
  if (p.suelto === "nada" && !propio && p.pelo !== "auriculares") for (const k of DOS) mancha(TINTA.piel + SOMBRA, k * 13.4, -1.4, 1.9, 2.5);
  formas(piezas[p.cabeza]);
  laCara();
  if (conGorro) formas(piezas.bajo);
  if (!propio) formas(piezas[p.suelto]);
  formas(piezas[p.pelo]);
  for (const l of luces) pinta(TINTA.blanco, curva(l, true), l, 1.5, LUZ_SUAVE);
  // Las manos en alto van delante de todo: detrás del gorro parecían orejas.
  en = enCuerpo;
  enAlto.forEach(laMano);
  trazos.unshift(...[...luzDeAtras].map(([ancho, d]) => ({ d, tinta: TINTA.blanco, ancho: ancho + Math.round((grande ? 0.7 : 1.4) * u), alfa: LUZ_DE_ATRAS })));
  return { lado, trazos, bordes: [...bordes].map(([ancho, d]) => ({ d, ancho })) };

  function laCara(): void {
    const [ojos = "", boca = "0", lentes = "", amplia = "3", festeja = "1", abre] = (CARAS[p.cara] ?? "").split(" ");
    // Los ojos, la boca y los lentes van por su lugar en `NOMBRES`. Los lentes no se le sacan a nadie.
    const o = expresion === "parpadea" ? ojos && "3" : expresion === "rie" ? abre || ojos : expresion === "sorpresa" ? (lentes ? ojos : "6") : expresion === "contenta" ? (lentes ? ojos : "2") : ojos;
    const b = saluda || expresion === "contenta" ? amplia : expresion === "rie" ? festeja : expresion === "sorpresa" ? "2" : boca, largas = p.suelto === "largo" || p.pelo === "trenzas";
    // La nariz.
    linea(TINTA.piel + SOMBRA, 0.9, [[-1.5, -3.2], [0, -4.2], [1.5, -3.2]]);
    // El que se ríe es un arco para arriba, y el que se cierra, uno para abajo.
    const arco = o === "2" ? 1 : o === "3" && -1, t = o === "6" ? 1.14 : o === "4" ? 0.92 : o === "1" ? 0.86 : 1;
    for (const k of DOS) {
      const x = k * 5.4 + (o === "5" ? 0.5 : 0);
      mancha(TINTA.rubor, k * 8, -5.4, 1.9, 1.4);
      if (grande) linea(TINTA.peloClaro, 0.8, [[k * 2.5, 5.7], [k * 5.2, 6.8], [k * 8.4, 4.9]]);
      if (arco) linea(TINTA.tinta, 0.9, [[k * 3, -0.2 * arco], [k * 5.2, 2.4 * arco], [k * 7.5, -0.1 * arco], ...(largas ? [[k * 8.5, 0.8] as const] : [])]);
      else if (o) {
        mancha(TINTA.tinta, k * 5.4, 0.85, 2.3 * t, 2.7 * t);
        mancha(TINTA.destello, x, grande ? -0.5 : -0.9, (grande ? 1.5 : 1.3) * t, (grande ? 1.1 : 0.75) * t);
        if (grande) { mancha(TINTA.tinta, x, 0.2, 1.1 * t, 1.2 * t); mancha(TINTA.blanco, x + 0.85, -0.3, 0.4, 0.45); }
        mancha(TINTA.blanco, x - 0.62, 1.85, 0.85, 1);
        if (largas) linea(TINTA.tinta, 0.8, [[k * 6.6, 2.6], [k * 8, 2], [k * 9, 2.6]]);
      }
    }
    const [w, y, alza, abierta] = BOCAS[+b] ?? BOCAS[0];
    if (abierta) {
      const alto = y + alza + 0.5, bajo = y - 1.25 * abierta, labios = [[-w * 1.1, alto], [0, y - 0.5], [w * 1.1, alto], [w * 0.75, bajo + abierta * 0.35], [0, bajo - 0.3], [-w * 0.75, bajo + abierta * 0.35]].map(([a, c]) => en([a!, c!]));
      pinta(TINTA.tinta, curva(labios), labios);
      if (abierta > 2) mancha(TINTA.lengua, 0, y - abierta * 0.82, w * 0.5, abierta * 0.22);
      linea(TINTA.blanco, grande ? 1.1 : 1.2, [[-w * 0.68, y + 0.05], [0, y - 0.95], [w * 0.68, y + 0.05]]);
    } else linea(TINTA.tinta, grande ? 0.6 : 0.8, [[-w, y + alza], [0, y - alza], [w, y + alza]]);
    if (!lentes) return;
    // Redondos, cuadrados de puntas suaves o de sol: cuanto más grande es `q`, más cuadrados.
    const sol = lentes === "2", cuadrados = lentes === "1", rx = sol ? 4.3 : 3.85, ry = sol ? 3.2 : cuadrados ? 3.3 : 3.75, q = cuadrados ? 0.72 : sol ? 0.62 : 0.42;
    linea(TINTA.tinta, 0.8, [[-2, 1.4], [0, 2.2], [2, 1.4]]);
    for (const k of DOS) {
      const v = [[-1, q], [-q, 1], [q, 1], [1, q], [1, -q], [q, -1], [-q, -1], [-1, -q]].map(([a, c]) => en([k * 5.35 + a! * rx, 0.75 + c! * ry]));
      pinta(TINTA.tinta, curva(v), v, sol ? 0 : 0.7);
      linea(TINTA.tinta, 0.8, [[k * (4.9 + rx), 1.4], [k * 13, 1.6]]);
      if (sol) linea(TINTA.blanco, 0.7, [[k * 5.35 - 2.4, 1.6], [k * 5.35 - 1, 2.2]]);
    }
  }
}

/** Quien no tiene un nombre que mostrar: una cabeza y unos hombros lisos, la misma sombra para todos. Con brazos o sin ellos ocupa su lugar. */
export function dibujarHueco(nivel: Nivel, pose: boolean): Dibujo {
  const grande = nivel === "grande", [X0, ABAJO, u, lado] = vista(grande, pose);
  // Medio contorno, de la coronilla a los pies: el otro es su espejo.
  const medio: readonly P[] = [[7, 56], [13, 50], [14, 43], [12, 35], [7, 31], [6, 28], [11, 27], [16, 22], [17, 14], [16, 1], [11, 0]];
  const d = curva([...medio, ...medio.map(([x, y]): P => [-x, y]).reverse()].map(([x, y]) => [(X0 + x) * u, lado - (y - ABAJO) * u]));
  return { lado, trazos: [{ d, tinta: 0 }], bordes: [{ d, ancho: 0 }] };
}
