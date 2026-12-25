import { Matrix4, Vector3 } from "three";
import { colorDePersona } from "../../personajes/color";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { CABECEA, SALTA, SALTO, SALTO_DE_AFUERA, TIRO, altoDePersona, cuandoLoEngancha, VUELVE, entranEnLaTiza, leFaltaSubir, lugaresDelFinal, saleDe, salto, sitioDeEntrada, sitioDeMas, type Lugar, type Salida, type Sitio } from "../pixi/trompo-historia";
import { EN_PENUMBRA } from "../pixi/salida";
import { ALTO, ATRAPA, crearGente, posar, type Distancia, type Gente, type Pose } from "./gente/gente";
import type { Basura } from "./motor";

/**
 * Las personas de la lista alrededor del ruedo. Cada una tira su trompo, lo sigue con la mirada, se agarra la cara si casi se cae y,
 * cuando le vuelve a la mano, lo guarda contra el pecho y alienta a los que siguen. Hacen lo mismo quien va a ganar y quien no: acá no se sabe quién es.
 *
 * Todo sale de la hora y de lo que dice el juego. Nada se arrastra de un cuadro al otro.
 */

/** La gente del barrio, para la carta de un juego que todavía no tiene lista. */
const VECINOS = ["Ana", "Beto", "Nora", "Julia", "Tito", "Rosa", "Simón", "Elsa", "Hugo", "Delia", "Marcos", "Carla", "Iván", "Lucía"];
/** Con más gente que nombres, quien repite el nombre lleva su número: es otra persona, y no sale igual. */
const vecino = (i: number): string => (i < VECINOS.length ? VECINOS[i] as string : `${VECINOS[i % VECINOS.length]} ${Math.floor(i / VECINOS.length) + 1}`);

/** Las claves de la gente que se dibuja: las de la lista o, si no la hay, gente del barrio. */
export function clavesDeLaRonda(nombres: readonly string[] | undefined, n: number): Clave[] {
  return clavesDeLasLineas(nombres?.length ? nombres : Array.from({ length: n }, (_, i) => vecino(i))).map((k, i) => k ?? (clave(`Persona ${i + 1}`) as Clave));
}

/** El color de alguien: el de su ropa, su trompo, su piola y su nombre. */
export const colorDe = (k: Clave): number => Number.parseInt(colorDePersona(k).slice(1), 16);

/** Lo que hace el trompo de alguien en este cuadro, para que su dueño haga lo que toca. */
export interface TrompoDeAlguien {
  /** Cuánto falta para que caiga al ruedo, y dónde. Negativo si ya cayó. */
  cae: { falta: number } & Lugar;
  /** De dónde salió y hace cuánto, si ya no baila. */
  sale: (Salida & { hace: number }) | null;
  /** Hace cuánto casi se cae. */
  susto: number;
  /** Hace cuánto le toca salir, si todavía no pasó. Negativo o sin decirlo, no le toca. */
  toca?: number;
  /** Tiene premio, aunque salga antes del final. */
  premio?: boolean;
  /** Dónde está ahora, en radios del ruedo. */
  x: number;
  y: number;
  z: number;
}

/** Lo que el juego dice del momento. */
export interface Momento {
  /** La hora del juego, y cuántos segundos de verdad dura cada uno. */
  t: number;
  ritmo: number;
  parada: boolean;
  /** Quiénes llegan al final, y hace cuánto empezó. */
  finalistas: readonly number[];
  duelo: number;
  /** Hace cuánto empezaron a cabecear todos los que quedan. */
  cabecean: number;
  /** Hace cuánto cayó el golpe. */
  golpe: number;
  /** A quiénes les toca ahora y cuánto los miran los demás. */
  miran?: readonly { id: number; cuanto: number }[];
}

export interface Ronda {
  readonly gente: Gente;
  /** Cuánto mide de alto una persona, y cuánto cada unidad del muñeco. */
  readonly alto: number;
  readonly escala: number;
  /** De qué tamaño es la persona `i` contra eso: 1, o menos si entra con el cartel y son muchos. */
  tam(i: number): number;
  /** Dónde está parada ahora la persona `i` de la ronda, y a qué altura está el piso ahí. */
  readonly lugares: readonly (Sitio & { piso: number })[];
  /** ¿Se ve a la persona `i`? Quien entra de afuera no está hasta que empieza el final, o hasta el cartel si no llegó bailando. */
  seVe(i: number): boolean;
  /** Pone a cada una en su lugar y en su pose. `de(i)` es su trompo. */
  cuadro(m: Momento, de: (i: number) => TrompoDeAlguien): void;
  /** Deja de dibujar a la persona `i`: desde ahí la lleva la fiesta de quien ganó. */
  sacar(i: number): void;
  /** Pone a la persona `i` en otro lugar que el suyo, por este cuadro. De frente a quien mira o, si `alRuedo`, al ruedo como los demás. */
  llevar(i: number, a: Lugar & { y: number; piso?: number }, alRuedo?: boolean): void;
  /** Dónde pisa el trompo guardado contra el pecho, de dónde sale su cinta y dónde pisa el que lleva en alto, sobre la palma. */
  pecho(i: number, salida: Vector3): Vector3;
  puno(i: number, salida: Vector3): Vector3;
  palmas(i: number, salida: Vector3): Vector3;
}

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (a: number, b: number, v: number): number => { const k = c01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
/** Lo que dura el gesto de tirar, y lo que se agarra la cara quien casi lo pierde. */
const GESTO = 0.8, SUSTO = 0.4;
/** Atajar el suyo: cuánto antes estira las manos y cuánto tarda en llevarlo al pecho. */
const ESTIRA = 0.35, GUARDA = 0.36;

/** Lo que hace alguien: la pose, de cuál viene y cuánto falta para llegar. */
export interface QueHace {
  pose: Pose;
  desde?: Pose;
  k?: number;
  avance?: number;
  animo?: "fiesta" | "triste";
}

/**
 * Qué hace la persona en este momento, por lo que le pasa a su trompo. `final`: es de quienes llegaron al final. Es lo mismo para
 * todas: recién cuando uno se va a la mano y el otro no, cada quien hace lo suyo.
 */
export function queHace(t: Pick<TrompoDeAlguien, "cae" | "sale" | "susto" | "toca" | "premio">, m: Momento, final: boolean): QueHace {
  const leToca = t.toca ?? -1, tira = 0.5 + (TIRO - t.cae.falta) / GESTO;
  if (tira < 1) return { pose: "tira", desde: "sostiene", k: 1 - suave(0.76, 1, tira), avance: c01(tira) };
  if (final && m.cabecean >= 0) {
    if (m.cabecean < CABECEA) return { pose: "lamenta", desde: "sostiene", k: c01(m.cabecean / 0.16), animo: "fiesta" };
    const h = m.cabecean - CABECEA;
    if (!t.sale) return { pose: "sostiene", desde: "lamenta", k: c01(h / 0.16) };
    // Con los brazos en alto, como los demás: aplaudiendo, la cinta que sale de su mano le cruzaba los ojos.
    return m.golpe > 0.1 ? { pose: "festeja", desde: "alienta", k: c01((m.golpe - 0.1) / 0.3) } : { pose: "alienta", desde: "lamenta", k: c01(h / 0.26) };
  }
  if (t.sale) {
    if (m.golpe > 0) return { pose: "festeja", desde: "alienta", k: c01(m.golpe / 0.2) };
    // Quien tiene premio no pierde nada: alienta desde que sale, sin pena.
    if (t.premio) return { pose: "alienta", desde: "sostiene", k: c01((t.sale.hace - 0.04) / 0.34) };
    // Se le va: las manos a la cara. Cuando vuelve, salta, lo ataja y queda alentando a los que siguen.
    const y = t.sale.hace - cuandoLoEngancha(t.sale) - VUELVE;
    if (y < -ESTIRA) return { pose: "lamenta", desde: "sostiene", k: c01((t.sale.hace + 0.3) / 0.34), animo: "triste" };
    if (y < GUARDA) return { pose: "ataja", desde: "lamenta", k: c01((y + ESTIRA) / 0.16), avance: y < 0 ? ATRAPA * (1 + y / ESTIRA) : ATRAPA + ((1 - ATRAPA) * y) / GUARDA };
    return { pose: "alienta", desde: "ataja", k: c01((y - GUARDA) / 0.3), avance: 1 };
  }
  if (final && m.duelo > 0 && m.duelo < SALTA) return { pose: "corre", desde: "sostiene", k: Math.min(1, m.duelo / 0.1, (SALTA - m.duelo) / 0.12) };
  // Le toca, o casi: se agarra la cara. Se ve igual en los dos, así hasta el golpe nadie sabe si se queda.
  const asustado = t.susto >= 0 && t.susto < SUSTO + 0.14 ? Math.min(c01(t.susto / 0.1), c01((SUSTO + 0.14 - t.susto) / 0.14)) : 0, k = Math.max(asustado, leToca >= 0 ? c01(leToca / 0.2) : 0);
  if (k > 0) return { pose: "lamenta", desde: "sostiene", k, animo: "fiesta" };
  return { pose: "sostiene" };
}

/** Cuánto queda en penumbra: quien ya tiene el suyo de vuelta y no juega más. En el final manda quien gana, y con el golpe se vuelven a ver todos. */
export function penumbraDe(t: Pick<TrompoDeAlguien, "sale" | "premio">, m: Pick<Momento, "golpe">, final: boolean): number {
  if (!t.sale || t.premio || final) return 0;
  const llego = cuandoLoEngancha(t.sale) + VUELVE;
  return EN_PENUMBRA * suave(llego + 0.1, llego + 0.55, t.sale.hace) * (1 - suave(0, 0.3, m.golpe));
}

/**
 * Arma la ronda. Todas van con el mismo detalle, también quien después se ve de cerca: moldear a alguien aparte, o en varias versiones,
 * traba el primer cuadro en un celular. Las que van después de las primeras `enLaRonda` no se ven hasta que empieza el final. Y las de
 * esas que no llegaron al final, hasta el cartel: suben atrás de todos, con su grada.
 */
export function armarRonda(b: Basura, claves: readonly Clave[], quienes: readonly number[], distancia: Distancia | ((i: number) => Distancia), enLaRonda = quienes.length): Ronda {
  const alto = altoDePersona(quienes.length), n = quienes.length, escala = alto / ALTO;
  const gente = b.add(crearGente(quienes.map((id) => claves[id] as Clave), { distancia }));
  gente.malla.userData.figura = "publico";
  const lugares = quienes.map(() => ({ x: 0, y: 0, z: 0, piso: 0 })), M = new Matrix4(), puesto = new Map(quienes.map((id, i) => [id, i]));
  const sacadas = new Set<number>();
  let clave = "", empezo = false, cayo = false, deMas = new Set<number>(), sitios: (Sitio & { tam?: number })[] = [], sale = 0, finales = new Map<number, Lugar>();
  return {
    gente, alto, escala, lugares,
    tam: (i) => sitios[i]?.tam ?? 1,
    seVe: (i) => i < enLaRonda || (deMas.has(i) ? cayo : empezo),
    cuadro(m, de) {
      empezo = m.duelo > 0;
      cayo = m.golpe >= 0;
      const nueva = `${m.parada}|${m.finalistas.join()}`;
      if (nueva !== clave) {
        clave = nueva;
        const suman = quienes.flatMap((id, i) => (i >= enLaRonda && !m.finalistas.includes(id) ? [i] : []));
        deMas = new Set(suman);
        sitios = quienes.map((id, i) => (deMas.has(i) ? sitioDeMas(suman.indexOf(i), suman.length, enLaRonda, m.parada) : sitioDeEntrada(id, m.finalistas, enLaRonda, m.parada)));
        sale = saleDe(suman.length, enLaRonda, m.parada);
        finales = lugaresDelFinal(m.finalistas, (id) => sitios[puesto.get(id) ?? 0] as Lugar, entranEnLaTiza(n));
      }
      quienes.forEach((id, i) => {
        const suyo = sitios[i] as Sitio & { tam?: number }, base = deMas.has(i) ? { ...suyo, y: suyo.y - leFaltaSubir(m.golpe, sale) } : suyo, tiza = finales.get(id), l = lugares[i] as Sitio & { piso: number }, t = de(i), final = m.finalistas.includes(id);
        // Con dos no hay a quién saltar por encima: están en la tiza desde el principio.
        const va = tiza && n > 2 ? salto(base, tiza, m.duelo, SALTA, i < enLaRonda ? SALTO : SALTO_DE_AFUERA) : tiza ? { ...tiza, y: 0 } : base;
        l.x = va.x;
        l.y = va.y;
        l.z = va.z;
        l.piso = tiza && m.duelo > SALTA / 2 ? 0 : base.y;
        // De frente al ruedo, y un poco hacia quien mira: así a nadie se le ve solo el perfil.
        if (sacadas.has(i) || !(i < enLaRonda || (deMas.has(i) ? cayo : empezo))) return gente.poner(i, l.x, -9, l.z, 0, 1e-5);
        gente.poner(i, l.x, l.y, l.z, 0.55 * Math.atan2(-l.x, -l.z), escala * (suyo.tam ?? 1));
        // Quien entró con el cartel ya sabe lo que festeja: su postura la pone el golpe.
        if (deMas.has(i)) return;
        gente.oscurecer(i, penumbraDe(t, m, final));
        const { pose, ...como } = queHace(t, m, final), baila = !t.sale || t.sale.hace < cuandoLoEngancha(t.sale) + VUELVE + 0.1;
        // Sigue al suyo mientras baila. Cuando ya lo tiene, a los que quedan.
        const mira: [number, number, number] = baila ? [t.x, t.y + 0.05, t.z] : [0, 0.1, 0.1];
        // Y todos se dan vuelta a mirar a quien le toca.
        for (const o of m.miran ?? []) {
          const j = puesto.get(o.id), el = j === undefined || j === i ? null : (lugares[j] as Sitio);
          if (el) [el.x, el.y + 0.8 * alto, el.z].forEach((v, eje) => (mira[eje as 0] += (v - (mira[eje as 0] as number)) * o.cuanto));
        }
        posar(gente, pose, m.t * m.ritmo, i, { ...como, mira, atento: m.golpe > 0 ? 0.3 : 0.9 });
      });
    },
    sacar: (i) => void sacadas.add(i),
    llevar(i, a, alRuedo) {
      Object.assign(lugares[i] as Lugar, a);
      if (!sacadas.has(i)) gente.poner(i, a.x, a.y, a.z, 0.55 * Math.atan2(-a.x, (alRuedo ? 0 : 1) - a.z), escala);
    },
    pecho: (i, v) => {
      // La mano lo abraza por el medio: la púa queda más abajo, y el cuerpo, adelante de la ropa y debajo de la cara.
      const giro = 0.55 * Math.atan2(-(lugares[i] as Lugar).x, -(lugares[i] as Lugar).z), e = escala * (sitios[i]?.tam ?? 1);
      v.setFromMatrixPosition(gente.agarre(i, "otra", M));
      return v.set(v.x + 3 * e * Math.sin(giro), v.y - 11 * e, v.z + 3 * e * Math.cos(giro));
    },
    puno: (i, v) => v.setFromMatrixPosition(gente.agarre(i, "habil", M)).setY(v.y + 3.2 * escala * (sitios[i]?.tam ?? 1)),
    palmas: (i, v) => v.setFromMatrixPosition(gente.agarre(i, "manos", M)).setY(v.y + 1.5 * escala),
  };
}
