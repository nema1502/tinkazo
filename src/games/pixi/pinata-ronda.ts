/**
 * La ronda de la piñata: dónde se para cada quien, cómo vuela su dulce, cómo bajan las estrellas y por dónde corren las últimas
 * personas. Puro, sin Pixi, three.js ni DOM: todo es función de la hora.
 *
 * Se mide en unidades del patio: un píxel de un diseño de 720 de alto, con el centro en x = 0, el piso en y = 0, la piñata en z = 0 y
 * los demás hacia atrás. No sabe quién gana: recibe la hora y para quién es cada luz recién cuando el juego ya lo muestra.
 */

export interface Punto { x: number; y: number; z: number }
/** Un lugar para una persona: `esc` es su escala y `fila`, 0 la de adelante, 1 la de la banca, 2 y 3 detrás de la mesa y 4 los arcos. */
export interface Lugar extends Punto { esc: number; fila: number }

export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
/** Sube de 0 a 1 entre `a` y `b`, suave en las puntas. */
export const suave = (x: number, a: number, b: number): number => {
  const f = clamp((x - a) / (b - a), 0, 1);
  return f * f * (3 - 2 * f);
};
const entre = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Lo que mide un muñeco de los pies a la coronilla, con escala 1, y medio ancho de su cabeza, que es lo más ancho que tiene quieto. */
export const ALTO = 56;
export const MEDIO = 15;

/** Hasta dónde barre la piñata colgada, meciéndose y girando: ahí no pisa nadie hasta que se abre. */
export const BARRIDO = { ancha: { x: 345, z: 94 }, parada: { x: 235, z: 52 } } as const;

/** Lo que mide la fila de adelante y la de la banca: la fila de atrás se asoma entre dos de la de adelante. */
const ANCHA = { esc: 2.6, z0: -215, z1: -287, banca: 34 } as const;
export const PARADA = { esc: 1.6, z: [-122, -172, -222, -272], y: [0, 36, 72, 108] } as const;
export const BANCA = { ...ANCHA, x0: 214, x1: 604 } as const;

const salteados = (cuantos: number, paso: number, medio: number): number[] => {
  // De las puntas al centro: lo del medio queda detrás de la piñata.
  const xs = Array.from({ length: cuantos }, (_, i) => medio + (i - (cuantos - 1) / 2) * paso);
  return xs.sort((a, b) => Math.abs(b) - Math.abs(a) || a - b);
};

const LUGARES_ANCHOS: readonly Lugar[] = [
  ...[212, -300, 300, -388, 388, -476, 476, -564, 564].map((x) => ({ x, y: 0, z: ANCHA.z0, esc: ANCHA.esc, fila: 0 })),
  ...[256, -344, 344, -432, 432, -520, 520, -256].map((x) => ({ x, y: ANCHA.banca, z: ANCHA.z1, esc: ANCHA.esc, fila: 1 })),
  ...salteados(17, 72, 0).map((x) => ({ x, y: 30, z: -462, esc: 2.4, fila: 2 })),
  ...salteados(16, 72, 0).map((x) => ({ x, y: 86, z: -548, esc: 2.4, fila: 3 })),
  ...[0, 1, 2, 3, 4, 5, 6].flatMap((i) => [-43, 43].map((d) => ({ x: 74 - 19 - 107 - i * 214 + d, y: 58, z: -846, esc: 2.5, fila: 4 }))),
];
const LUGARES_PARADOS: readonly Lugar[] = PARADA.z.flatMap((z, f) => [98, -120, 147, -170, 196].map((x) => ({ x, y: PARADA.y[f] as number, z, esc: PARADA.esc, fila: f })));

/** Los lugares, del que mejor se ve al que peor. */
export const lugaresDe = (parada: boolean): readonly Lugar[] => (parada ? LUGARES_PARADOS : LUGARES_ANCHOS);

/** Quiénes se ven si no entran todos: repartidos por la lista, de punta a punta. */
export const quienesSeVen = (n: number, lugares: number): number[] =>
  (n <= lugares ? Array.from({ length: n }, (_, i) => i) : Array.from({ length: lugares }, (_, j) => Math.floor(((j + 0.5) * n) / lugares)));

/** El lugar de cada persona que se ve. Sale de su puesto en la lista y de nada más. Quien pega tiene el suyo, al lado de la piñata. */
export function repartir(n: number, pega: number, parada: boolean, tope: number): Map<number, Lugar> {
  const lugares = lugaresDe(parada), demas = Array.from({ length: n }, (_, i) => i).filter((i) => i !== pega), out = new Map<number, Lugar>();
  quienesSeVen(demas.length, Math.min(tope, lugares.length)).forEach((j, k) => out.set(demas[j] as number, lugares[k] as Lugar));
  return out;
}

/** De quienes `esperan` su dulce, la primera persona después de `desde` en la lista, dando la vuelta. Sin nadie, −1. */
export function siguienteEspera(esperan: (i: number) => boolean, n: number, desde: number): number {
  for (let k = 1; k <= n; k++) if (esperan((desde + k) % n)) return (desde + k) % n;
  return -1;
}

/* ------------------------------------------------------------------ los dulces */

/** Cuánto tarda el dulce de alguien en llegar a sus manos: siempre antes del palo que sigue. */
export const vueloDe = (azar: number): number => 0.55 + 0.15 * azar;

/** Un dulce a mitad de camino: sale para arriba y cae en las manos. `k` va de 0 a 1. */
export function enElAire(de: Punto, a: Punto, k: number, alto = 70): Punto {
  const f = clamp(k, 0, 1);
  return { x: entre(de.x, a.x, f), y: entre(de.y, a.y, f) + alto * 4 * f * (1 - f), z: entre(de.z, a.z, f * (0.55 + 0.45 * f)) };
}

/** Cuándo entra el dulce `j` de `m` en el remolino del principio, y cuánto tarda. */
export const REMOLINO = { desde: 1.3, hasta: 1.85, dura: 0.5 } as const;
/** Dónde va un dulce del remolino a la hora `t`, contado desde la boca de la piñata, o `null` si todavía no salió o ya entró. */
export function enElRemolino(j: number, m: number, t: number): Punto | null {
  const f = (t - REMOLINO.desde - (REMOLINO.hasta - REMOLINO.desde) * (j / Math.max(1, m))) / REMOLINO.dura;
  if (f <= 0 || f >= 1) return null;
  const a = j * 2.39996 + f * 5.2, r = 235 * (1 - f) ** 1.25;
  return { x: Math.cos(a) * r, y: 150 * (1 - f) ** 1.6 * (1 + 0.25 * Math.sin(j)), z: Math.abs(Math.sin(a)) * r * 0.42 + 20 };
}

/** Cuándo entran las estrellas en la piñata, y cuánto tardan. */
export const ENTRA = { desde: 2.3, dura: 0.42 } as const;
/** Las estrellas al principio, contadas desde el centro de la piñata: flotan encima, en ronda, y después entran. `null`: ya están adentro. */
export function estrellaAlEntrar(j: number, k: number, t: number): (Punto & { tam: number }) | null {
  const f = (t - ENTRA.desde - 0.05 * Math.min(1, j / Math.max(1, k))) / ENTRA.dura;
  if (f >= 1) return null;
  const a = (j / k) * Math.PI * 2 + t * 1.3, r = k > 1 ? Math.min(120, 34 + 9 * k) : 0, e = clamp(f, 0, 1), cae = e * e;
  return {
    x: Math.sin(a) * r * (1 - cae), y: entre(206 + 7 * Math.sin(t * 2.3) + (k > 1 ? 14 * Math.cos(a) : 0), 78, cae) + 40 * 4 * e * (1 - e) * 0.5,
    z: 46 + Math.cos(a) * r * 0.4 * (1 - cae), tam: 1 - 0.45 * cae,
  };
}

/* ------------------------------------------------------------------ el golpe */

/** De la rotura al cartel: suben, se quedan quietas, bajan bailando y cada una va a sus manos. En segundos. */
export const BAILE = { sube: 0.6, quietas: 0.85, baja: 1.9, manos: 0.3, cartel: 2.2 } as const;

/**
 * Dónde va la luz `j` de `m` (las estrellas y, última, el último dulce) `u` segundos después de la rotura. Bailan en ronda y todas hacen
 * lo mismo: nada dice cuál es para quién. `pin` es el centro de la piñata, `alto` hasta dónde suben y `bajo` hasta dónde bajan.
 */
export function enElBaile(j: number, m: number, u: number, pin: Punto, alto: number, bajo: number): Punto {
  const sube = 1 - (1 - clamp(u / BAILE.sube, 0, 1)) ** 2.4, baja = suave(u, BAILE.quietas, BAILE.baja), radio = Math.min(170, 30 + 13 * m) * (0.25 + 0.75 * sube) * (1 + 0.35 * baja);
  const a = (j / m) * Math.PI * 2 + 0.5 + 0.5 * u + 7.6 * suave(u, BAILE.quietas - 0.1, BAILE.baja + 0.3);
  return { x: entre(pin.x, 0, suave(u, 0, BAILE.sube)) + Math.cos(a) * radio, y: entre(pin.y, alto, sube) - (alto - bajo) * baja + 8 * Math.sin(a * 2), z: 50 + Math.sin(a) * radio * 0.55 };
}

/** De la ronda a las manos: `k` va de 0 a 1 en los últimos `BAILE.manos` segundos. */
export const aLasManos = (de: Punto, a: Punto, k: number): Punto => enElAire(de, a, clamp(k, 0, 1) ** 1.5, 16);

/* ------------------------------------------------------------------ las últimas personas */

/** Un tramo de un viaje: hasta dónde, cuánto salta y cuánto pesa en el tiempo (sin decirlo, su largo). */
interface Tramo { a: Punto; salto?: number; peso?: number }

/** Un viaje de una persona: por dónde va, y dónde está a mitad de camino. */
export class Viaje {
  private readonly cortes: number[] = [];
  private readonly total: number;
  constructor(private readonly de: Punto, private readonly tramos: readonly Tramo[], readonly desde: number, readonly dura: number) {
    let suma = 0;
    tramos.forEach((t, i) => this.cortes.push((suma += t.peso ?? Math.hypot(t.a.x - this.punto(i).x, t.a.z - this.punto(i).z) + 1)));
    this.total = suma;
  }
  private punto(i: number): Punto {
    return i === 0 ? this.de : (this.tramos[i - 1] as Tramo).a;
  }
  /** `k`, de 0 a 1, lo que lleva andado. Arranca y frena sin golpe. */
  private en(k: number): Punto {
    const s = (0.75 * k + 0.25 * suave(k, 0, 1)) * this.total;
    let i = 0;
    while (i < this.tramos.length - 1 && s > (this.cortes[i] as number)) i++;
    const antes = i ? (this.cortes[i - 1] as number) : 0, t = this.tramos[i] as Tramo, a = this.punto(i), f = clamp((s - antes) / Math.max(1e-6, (this.cortes[i] as number) - antes), 0, 1);
    return { x: entre(a.x, t.a.x, f), y: entre(a.y, t.a.y, f) + (t.salto ?? 0) * 4 * f * (1 - f), z: entre(a.z, t.a.z, f) };
  }
  /** Dónde está a la hora `t`, hacia dónde va (en radianes, 0 hacia quien mira) y cuánto lleva andado, de 0 a 1. */
  a(t: number): Punto & { giro: number; k: number } {
    const k = clamp((t - this.desde) / this.dura, 0, 1), p = this.en(k), q = this.en(Math.min(1, k + 0.05)), r = this.en(Math.max(0, k - 0.05));
    return { ...p, giro: Math.atan2(q.x - r.x, q.z - r.z || 1e-6), k };
  }
}

/** Si dos personas se tocan: están una encima de la otra y ninguna pasa saltando por arriba de la cabeza de la otra. */
export const seTocan = (a: Punto, ea: number, b: Punto, eb: number): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) < 0.82 * MEDIO * (ea + eb) && a.y < b.y + ALTO * eb * 0.9 && b.y < a.y + ALTO * ea * 0.9;

/** El mismo viaje, saliendo un poco después si hace falta para no tocar a quienes ya salieron: `con(espera)` lo arma. */
function sinTocar(con: (espera: number) => Viaje, esc: number, antes: readonly { v: Viaje; esc: number }[], hasta: number, espera1 = 0.5): Viaje {
  for (let espera = 0; espera < espera1; espera += 0.04) {
    const v = con(espera);
    let libre = true;
    for (let t = hasta - 1.75; libre && t <= hasta; t += 0.02) libre = !antes.some((o) => seTocan(v.a(t), esc, o.v.a(t), o.esc));
    if (libre) return v;
  }
  return con(espera1);
}

/** Dónde esperan las últimas personas en una pantalla ancha, al frente y de su lado: de adentro hacia afuera. */
const ESPERAN = [350, 440] as const, ESPERAN_MAS = [260, 350, 440] as const, Z_FRENTE = 142;
/** Cuando son más que estas, nadie sale al frente: quedan demasiadas y no entran. */
export const TOPE_AL_FRENTE = 4;
/** Hasta cuántas estrellas bajan en una ola, cada una en su turno. Con más, las tres primeras y el resto junto. */
export const TOPE_DE_LA_OLA = 10;

/**
 * Cuando quedan las últimas personas, salen al frente por afuera, sin cruzar por donde se mece la piñata. Cada una de su lado. `lugares`
 * dice de dónde sale cada una (`null` si no se la veía: entra desde el costado), y `andan`, quiénes ya van por el patio. Se llama una sola vez, con todas.
 */
export function alFrente(lugares: readonly (Lugar | null)[], desde: number, dura: number, andan: readonly Viaje[] = []): Viaje[] {
  const out: Viaje[] = [], ya: { v: Viaje; esc: number }[] = andan.map((v) => ({ v, esc: ANCHA.esc })), fuera = 392, hasta = desde + dura, lado = lugares.map((l, i) => (l ? Math.sign(l.x) || 1 : i % 2 ? -1 : 1));
  for (const s of [-1, 1]) {
    // La que ya está más afuera va primera y entra más adentro: nadie pasa a nadie.
    const suyas = lugares.map((l, i) => ({ i, l, x: l ? Math.abs(l.x) : 9999 })).filter((q) => lado[q.i] === s).sort((a, b) => b.x - a.x || a.i - b.i);
    const xs = suyas.length === 1 ? [400] : suyas.length === 2 ? ESPERAN : suyas.length === 3 ? ESPERAN_MAS : [170, ...ESPERAN_MAS];
    suyas.forEach(({ i, l, x }, k) => {
      const a = { x: s * (xs[k] ?? 440), y: 0, z: Z_FRENTE };
      if (!l) {
        out[i] = new Viaje({ x: s * (800 + 90 * k), y: 0, z: Z_FRENTE }, [{ a }], desde, dura);
        ya.push({ v: out[i] as Viaje, esc: ANCHA.esc });
        return;
      }
      const pasillo = -134, tramos: Tramo[] = [];
      if (l.fila === 0) tramos.push({ a: { x: l.x, y: 0, z: pasillo } });
      // De la banca o de más atrás, un salto por encima de todos.
      else tramos.push({ a: { x: l.x, y: 0, z: pasillo }, salto: l.fila === 1 ? 215 : 235, peso: l.fila === 1 ? 260 : 430 });
      if (x < fuera) tramos.push({ a: { x: s * fuera, y: 0, z: pasillo } });
      tramos.push({ a: { x: s * fuera, y: 0, z: 62 } }, { a });
      out[i] = sinTocar((espera) => new Viaje(l, tramos, desde + espera, dura), ANCHA.esc, ya, hasta + 0.5, andan.length ? 0.8 : 0.5);
      ya.push({ v: out[i] as Viaje, esc: ANCHA.esc });
    });
  }
  return out;
}

/**
 * Dónde se para quien pega, más o menos: detrás de la piñata o delante, según con qué mano agarra el palo, porque la punta tiene que caer en la olla. Y al lado
 * de quién espera quien viene a tomarlo: a un paso, sin quedar en el camino por donde esa persona se va.
 */
export const DE_PEGAR = { ancha: { atras: { x: -51, y: 0, z: -117 }, adelante: { x: -177, y: 0, z: 58 } }, parada: { atras: { x: -24, y: 0, z: -96 }, adelante: { x: -128, y: 0, z: 50 } } } as const;
export const AL_LADO = { ancha: { atras: { x: -130, y: 0, z: -42 }, adelante: { x: -262, y: 0, z: 42 } }, parada: { atras: { x: -92, y: 0, z: -8 }, adelante: { x: -166, y: 0, z: -22 } } } as const;
/** Por dónde se va y se vuelve de los lugares: entre la primera fila y donde barre la piñata. Y cuánto se salta desde cada fila, por encima de las de adelante. */
const PASILLO = { ancha: -112, parada: -66 } as const, SALTO = { ancha: [0, 240, 340, 380, 540], parada: [0, 210, 260, 290] } as const;
/**
 * Un pase del palo: por dónde viene quien lo toma, hasta quedar al lado de quien pegó, y por dónde se va quien pegó, al lugar que quedó libre.
 * `lugar` es el de quien lo toma, o `null` si no se la veía: entra por el costado, y por ahí se va la otra. `at` es la hora del palo, y `deAtras`, si quien
 * pegó está detrás de la piñata: ahí, a quien viene del otro lado le queda en el medio, y le pasa saltando por encima.
 */
export function cambioDePalo(lugar: Lugar | null, parada: boolean, at: number, tiempos: { sale: number; llega: number; seVa: number; enSuLugar: number }, deAtras: boolean): { viene: Viaje; vuelve: Viaje } {
  const como = parada ? "parada" : "ancha", cual = deAtras ? "atras" : "adelante", de = DE_PEGAR[como][cual], lado = AL_LADO[como][cual], z = PASILLO[como], afuera = { x: parada ? -290 : -800, y: 0, z };
  const salto = lugar ? (SALTO[como][lugar.fila] as number) : 0, alPasillo = lugar ? { x: lugar.x, y: 0, z } : afuera,
    // Quien baja justo donde está parado quien pegó, cae a su izquierda.
    baja = deAtras && lugar && Math.abs(lugar.x - de.x) < POR_ENCIMA[como].desde ? { x: de.x - POR_ENCIMA[como].desde, y: 0, z } : alPasillo, peso = salto ? { salto, peso: 1.3 * salto } : {};
  const dura = tiempos.llega - tiempos.sale, vuelta = tiempos.enSuLugar - tiempos.seVa, delOtroLado = deAtras && !!lugar && lugar.x - de.x >= POR_ENCIMA[como].desde;
  const llega: Tramo[] = delOtroLado ? [{ a: { x: de.x + POR_ENCIMA[como].desde, y: 0, z } }, { a: lado, salto: POR_ENCIMA[como].salto, peso: POR_ENCIMA[como].peso }] : [{ a: { x: lado.x, y: 0, z } }, { a: lado }];
  const sale: Tramo[] = [{ a: parada && !deAtras ? { x: -84, y: 0, z: -8 } : { x: de.x, y: 0, z } }];
  // En una pantalla parada, a los lugares de la izquierda se va de un salto: por el piso no entran las dos.
  const deUnSalto = parada && !(lugar && lugar.x > 0), hasta = lugar ? { x: lugar.x, y: lugar.y, z: lugar.z } : afuera;
  return {
    viene: new Viaje(lugar ?? afuera, [...(lugar ? [{ a: baja, ...peso }] : []), ...llega], at + tiempos.sale, dura),
    vuelve: new Viaje(de, deUnSalto ? [...(deAtras ? [] : [{ a: { x: -88, y: 0, z: 6 } }]), { a: hasta, salto: 270, peso: 260 }] : [...sale, { a: alPasillo }, ...(lugar ? [{ a: hasta, ...peso }] : [])], at + tiempos.seVa, vuelta),
  };
}
/** Desde dónde, contado desde quien pegó, y cuánto salta quien viene del otro lado. */
const POR_ENCIMA = { ancha: { desde: 135, salto: 290, peso: 300 }, parada: { desde: 112, salto: 250, peso: 230 } } as const;

/* ------------------------------------------------------------------ el relevo, en una pantalla parada */

/** Alguien que va por el patio, entre qué horas y a qué escala. */
export interface Anda { v: Viaje; esc: number; desde: number; hasta: number }
/** Quien ya tiene su dulce se va, a la vista de todos, y después entra quien esperaba su lugar. */
export interface Relevo { va: Viaje; viene: Viaje }
/**
 * Los tiempos de un relevo, en segundos de juego: cuánto se queda con su dulce en las manos antes de irse, con cuánta diferencia se van juntas y cuántas como mucho, cuánto tarda en salir, cuánto en entrar quien sigue, en
 * cuánto tiene que estar terminado desde que se decide, y cada cuánto se vuelve a probar si no hubo por dónde.
 */
export const RELEVO = { festeja: 0.35, juntas: 0.2, deAUna: 3, sale: 0.95, entra: 0.95, todo: 2.7, otraVez: 0.2 } as const;
/**
 * Si todavía se puede empezar un relevo cuando `quedan` personas sin su dulce, de `n` y con `estrellas` premios: con tres palos por delante hay casi tres segundos
 * hasta la rotura, y quien entra llega a su lugar. Más cerca del final, ya no.
 */
export const hayTiempoDeRelevo = (quedan: number, estrellas: number, n: number): boolean => quedan > estrellas + 4 + n / 25;
/** Por dónde se va y por dónde entra: las dos puntas quedan afuera de la pantalla, y quien espera para entrar no está en el camino de quien se va. */
const AFUERA = { va: { x: 325, z: PASILLO.parada }, viene: { x: 285, z: -125 }, dobla: { x: 250, z: PASILLO.parada } } as const;
/** Lo que ocupa alguien de costado mientras corre, con los brazos abiertos. */
const AL_CORRER = 34;
/** A qué distancia del medio se va y entra la gente en una pantalla de `w` por `h` (en unidades del patio): en una más ancha, como una tablet o un celular bajo, se ve más a los costados. */
export const puntasDelRelevo = (w: number, h: number): { va: number; viene: number } => ({
  va: Math.max(AFUERA.va.x, hastaDondeSeVe(AFUERA.va.z, w, h) + AL_CORRER),
  viene: Math.max(AFUERA.viene.x, hastaDondeSeVe(AFUERA.viene.z, w, h) + AL_CORRER),
});
/** Cada cuánto se mira si dos se tocan, y con cuánto aire: entre una mirada y la otra también se mueven. */
const PASO_DE_LA_CUENTA = 0.0125, CON_AIRE = 1.1;

/**
 * Los relevos de un costado, decididos a la hora `en`: primero se van las que ya tienen su dulce, cada una desde que puede (`desde`), y por el mismo lado entran después
 * las que siguen. Cada una va de un salto al pasillo, por encima de las filas de adelante, y corriendo afuera. Esperan lo que haga falta para no tocarse entre ellas ni
 * a quienes `andan`. Van todas las que puedan, hasta `RELEVO.deAUna`, y que terminen en `RELEVO.todo`. Las demás, `null`: se prueba después. `puntas`, de `puntasDelRelevo`.
 */
export function relevosDe(salen: readonly { lugar: Lugar; desde: number }[], en: number, andan: readonly Anda[], puntas: { va: number; viene: number }): (Relevo | null)[] {
  for (let van = Math.min(RELEVO.deAUna, salen.length); van > 0; van--) {
    const hechos = juntas(salen.slice(0, van), en, andan, puntas);
    if (hechos.every(Boolean)) return salen.map((_, k) => hechos[k] ?? null);
  }
  return salen.map(() => null);
}
function juntas(salen: readonly { lugar: Lugar; desde: number }[], en: number, andan: readonly Anda[], puntas: { va: number; viene: number }): (Relevo | null)[] {
  const fin = en + RELEVO.todo - RELEVO.entra, pasan = [...andan], pasillo = (l: Lugar): Punto => ({ x: l.x, y: 0, z: PASILLO.parada }), porEncima = (l: Lugar): Partial<Tramo> => ((salto) => (salto ? { salto, peso: 2 * salto } : {}))(SALTO.parada[l.fila] as number);
  /** El primer viaje que no toca a nadie, saliendo entre `desde` y `fin`. */
  const primero = (esc: number, desde: number, viaje: (t: number) => Viaje, otros: readonly Anda[]): Viaje | null => {
    for (let t0 = desde; t0 <= fin + 1e-9; t0 += 0.05) {
      const v = viaje(t0);
      let libre = true;
      for (let t = v.desde; libre && t <= v.desde + v.dura; t += PASO_DE_LA_CUENTA) libre = !otros.some((o) => t >= o.desde && t <= o.hasta && seTocan(v.a(t), esc * CON_AIRE, o.v.a(t), o.esc * CON_AIRE));
      if (libre) return v;
    }
    return null;
  };
  const van = salen.map(({ lugar: l, desde }) => {
    const v = primero(l.esc, desde, (t) => new Viaje(l, [{ a: pasillo(l), ...porEncima(l) }, { a: { x: Math.sign(l.x) * puntas.va, y: 0, z: AFUERA.va.z } }], t, RELEVO.sale), pasan);
    if (v) pasan.push({ v, esc: l.esc, desde: v.desde, hasta: v.desde + v.dura });
    return v;
  });
  return salen.map(({ lugar: l }, k) => {
    const va = van[k], s = Math.sign(l.x);
    if (!va) return null;
    // Hasta que se va, la otra está en su lugar.
    const viene = primero(l.esc, va.desde + 0.2, (t) => new Viaje({ x: s * puntas.viene, y: 0, z: AFUERA.viene.z }, [{ a: { x: s * AFUERA.dobla.x, y: 0, z: AFUERA.dobla.z } }, { a: pasillo(l) }, { a: { x: l.x, y: l.y, z: l.z }, ...porEncima(l) }], t, RELEVO.entra), [...pasan, { v: va, esc: l.esc, desde: -Infinity, hasta: va.desde }]);
    if (!viene) return null;
    pasan.push({ v: viene, esc: l.esc, desde: viene.desde, hasta: viene.desde + viene.dura });
    return { va, viene };
  });
}

/** Los lugares del medio, con la piñata ya abierta, de izquierda a derecha, y a qué escala. */
export function enElMedio(m: number, parada: boolean): { xs: number[]; z: number; esc: number; ancho: number } {
  const esc = parada ? (m <= 2 ? 2.1 : m === 3 ? 1.75 : 1.5) : 2.6, paso = parada ? (m <= 2 ? 92 : m === 3 ? 70 : 60) : m <= 2 ? 148 : m <= 4 ? 118 : m <= 7 ? 100 : 84;
  const xs = Array.from({ length: m }, (_, j) => (j - (m - 1) / 2) * paso);
  return { xs, z: parada ? 80 : 74, esc, ancho: (m - 1) * paso + 2 * 24 * esc };
}

/** Hasta cuántas entran en una sola fila del medio en una pantalla parada, y hasta dónde llega la gente a cada lado. */
const EN_UNA_FILA = 5, HASTA_EL_BORDE = 145;
/** Dónde se para cada una en el medio, de izquierda a derecha. Con más de las que entran en una pantalla parada van en dos filas, y la de atrás se asoma entre las de adelante. */
function paradasEnElMedio(m: number, parada: boolean): { x: number; z: number }[] {
  const { xs, z } = enElMedio(m, parada);
  if (!parada || m <= EN_UNA_FILA) return xs.map((x) => ({ x, z }));
  const paso = Math.min(30, (2 * HASTA_EL_BORDE) / (m - 1));
  return xs.map((_, j) => ({ x: (j - (m - 1) / 2) * paso, z: z + (j % 2 ? -44 : 20) }));
}

/** Corren al medio. `de` es dónde está cada una cuando la piñata se abre y `enSuSitio`, si todavía no se movió: entonces salta por encima de todos. */
export function alMedio(de: readonly (Punto & { enSuSitio: boolean })[], parada: boolean, desde: number, dura: number): { viajes: Viaje[]; esc: number } {
  const { esc } = enElMedio(de.length, parada), donde = paradasEnElMedio(de.length, parada), viajes: Viaje[] = [], ya: { v: Viaje; esc: number }[] = [];
  // Cada una a su lugar según de dónde viene: nadie cruza a nadie. Y salen primero las de adelante.
  const orden = de.map((p, i) => ({ p, i })).sort((a, b) => a.p.x - b.p.x || a.i - b.i).map((q, k) => ({ ...q, a: { y: 0, ...(donde[k] as { x: number; z: number }) } }));
  for (const { p, i, a } of orden.sort((q, r) => r.p.z - q.p.z || q.i - r.i)) {
    // Quien sigue en su sitio, primero hacia adelante y para arriba, y después de costado.
    const tramos: Tramo[] = p.enSuSitio ? [{ a: { x: entre(p.x, a.x, 0.12), y: p.y + 110, z: Math.min(-60, p.z + 110) }, salto: 14, peso: 0.32 }, { a, salto: 60, peso: 0.68 }] : [{ a }];
    viajes[i] = sinTocar((espera) => new Viaje(p, tramos, desde + espera, Math.max(0.55, dura - espera)), Math.min(esc, ANCHA.esc), ya, desde + 1.35);
    ya.push({ v: viajes[i] as Viaje, esc: Math.min(esc, ANCHA.esc) });
  }
  return { viajes, esc };
}

/** Quien pega, cuando termina, se corre a un costado y mira. */
export const DESPUES_DE_PEGAR = { ancha: { x: -330, y: 0, z: -62 }, parada: { x: -150, y: 0, z: -40 } } as const;

/** En la fiesta, quien se quedó con el último dulce le deja el medio a quien ganó: se corre a un costado y festeja. En una pantalla parada, a la izquierda ya está quien pegó: ahí se para a su lado, más cerca del medio. */
export const AL_COSTADO = { ancha: { x: 262, z: -70 }, parada: { x: 128, z: -50 }, juntoAQuienPego: { x: 92, z: -62 } } as const;
/**
 * Si ganó una sola persona, va al hueco que deja la piñata, siempre del lado contrario al premio: así no le tapa la cara a nadie de atrás, ni se la
 * tapan a ella el premio o el puño de quien ganó. En una pantalla parada, además, vuelve a medir lo que los demás. `por`, un paso hacia atrás antes de cruzar: quien ganó todavía está parado en el medio.
 */
export const EN_EL_HUECO = { ancha: { por: { x: 30, y: 0, z: -40 }, a: { x: -164, y: 0, z: -70 } }, parada: { por: { x: 24, y: 0, z: -12 }, a: { x: -76, y: 0, z: -60 } } } as const;
/** El viaje de esa persona desde `p`, a la hora `desde`. */
export function dejarElMedio(p: Punto, parada: boolean, desde: number): Viaje {
  const { por, a } = EN_EL_HUECO[parada ? "parada" : "ancha"], cruza = Math.sign(p.x || 1) !== Math.sign(a.x);
  return new Viaje({ x: p.x, y: 0, z: p.z }, cruza ? [{ a: por }, { a }] : [{ a }], desde, 0.6);
}

/* ------------------------------------------------------------------ la luz */

/** Cuánta luz del patio queda mientras bailan las estrellas: apenas menos, para que se las vea. El patio nunca se apaga. */
export const MIENTRAS_BAILAN = 0.8;
export function luzDelGolpe(rotura: number, corona: number): number {
  if (corona >= 0) return MIENTRAS_BAILAN + (1 - MIENTRAS_BAILAN) * suave(corona, 0, 0.3);
  return rotura < 0 ? 1 : 1 - (1 - MIENTRAS_BAILAN) * suave(rotura, BAILE.sube - 0.05, BAILE.quietas + 0.05);
}

/* ------------------------------------------------------------------ la mistura */

/**
 * La mistura: los papelitos que en las fiestas de acá la gente se echa encima. Con el golpe, de todas las manos sale un puñado hacia quien
 * ganó, y cada persona vuelve a echar a su ritmo. Lo que cae queda en el piso, a su alrededor. En segundos de verdad.
 */
export const MISTURA = { desde: 0.02, tarda: 0.24, gesto: 0.8, vuela: 1.5 } as const;
/** Cada cuánto vuelve a echar alguien: la primera vez van todos juntos, y después cada quien a su hora. */
export const cadaCuanto = (azar: number): number => 1.6 + 1.1 * azar;
/** Por dónde va el gesto de echar de alguien, de 0 a 1, a los `tau` segundos del golpe, o `null` si ahora festeja. `azar` es suyo. */
export function gestoDeMistura(tau: number, azar: number): number | null {
  const t = tau - MISTURA.desde - MISTURA.tarda * azar;
  if (t < 0) return null;
  const k = (t % cadaCuanto(azar)) / MISTURA.gesto;
  return k < 1 ? k : null;
}
/** Un papelito en el aire: hace cuánto lo soltaron y a qué hora fue, o `null` si no vuela ahora. `azar` es de la persona y `suelta`, en qué parte del gesto abre la mano. */
export function papelEnElAire(tau: number, azar: number, suelta: number): { k: number; salio: number } | null {
  const t = tau - MISTURA.desde - MISTURA.tarda * azar - MISTURA.gesto * suelta;
  if (t < 0) return null;
  const edad = t % cadaCuanto(azar);
  return edad < MISTURA.vuela ? { k: edad / MISTURA.vuela, salio: tau - edad } : null;
}

/** Cuánto brilla la piñata por adentro, de 0 a 1: se prende con la estrella y crece con cada palo. */
export const luzDeAdentro = (t: number, palos: number): number => suave(t, ENTRA.desde + 0.3, ENTRA.desde + 0.75) * Math.min(1, 0.34 + 0.09 * palos);

/* ------------------------------------------------------------------ la cámara */

/** Hasta cuánto se puede acercar la cámara para que entre algo que llega a `x` de costado, parado en `z` (atrás es negativo), en una pantalla de `w` por `h` (en unidades del patio). */
export const acercaHasta = (x: number, z: number, w: number, h: number): number => w / 2 / Math.max(1, x + (z * w) / (2 * 1.539 * h));
/** Hasta cuánto se puede acercar para que entre toda la gente, con quienes están en las puntas. */
export const conTodaLaGente = (w: number, h: number): number => (w < h ? acercaHasta(222, -122, w, h) : Math.min(acercaHasta(616, -215, w, h), acercaHasta(572, -287, w, h)));
/** La toma de los palos: cuánto se acerca y cuánto sigue el vaivén de la piñata, siempre y cuando un dulce casi sale. Y a qué altura mira en una pantalla parada. */
export const TOMA = { siempre: { z: 1.21, sigue: 0.25 }, casi: { z: 1.34, sigue: 0.6 }, mira: 98 } as const;
/** El acercamiento de los palos en una pantalla parada, hasta `z`: la gente entra justa, con un poco de aire. */
export const zoomDeLosPalos = (w: number, h: number, z: number = TOMA.siempre.z): number => Math.min(z, 0.96 * conTodaLaGente(w, h));
/** Cuánto se puede correr la cámara de costado en una pantalla parada sin cortar a quien está en la punta. */
export const loQueSobra = (w: number, h: number, zoom: number): number => (w / 2) * (1 / zoom - 1 / conTodaLaGente(w, h));
/** Hasta dónde se mece la piñata de costado, como mucho. */
const VAIVEN = 150;
/** Hasta qué distancia del medio se llega a ver, parado en `z`, en una pantalla parada mientras le pegan, con la cámara lo más corrida que va. */
export const hastaDondeSeVe = (z: number, w: number, h: number): number => Math.max(...[TOMA.siempre, TOMA.casi].map((t) => {
  const zoom = zoomDeLosPalos(w, h, t.z);
  return w / 2 / zoom - (z * w) / (2 * 1.539 * h) + Math.min(t.sigue * VAIVEN, loQueSobra(w, h, zoom));
}));
/** A qué altura de la pantalla quedan los pies de la fila de adelante con esa toma ya quieta, contra el medio y en unidades del patio. `Y`, cuánto más abajo del piso. */
export const piesEnLaToma = (w: number, h: number, Y: number): number => (TOMA.mira + Y) * zoomDeLosPalos(w, h);
