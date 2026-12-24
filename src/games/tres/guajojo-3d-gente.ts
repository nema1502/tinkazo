import { CylinderGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, type Object3D, Vector3 } from "three";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { elegirMuneco } from "./gente/a-medida";
import { ALTO, crearGente, posar, type Distancia } from "./gente/gente";
import { crearVela, MECHA } from "./gente/utileria";
import { corteDe, crearFiguras, type EstadoFigura } from "./guajojo-3d-figura";
import type { Luces } from "./guajojo-3d-luz";
import { suave } from "./guajojo-3d-mapa";
import { hash } from "./ids";
import { Basura } from "./motor";

/**
 * La gente del curichi: cada quien es alguien de la lista, el mismo personaje de siempre, con su vela en su platito.
 *
 * En vela, la sostiene con las dos manos, y a cada rato le gana un bostezo o se frota los ojos: cuándo, sale de la persona y de la
 * hora, nunca de lo que va a pasar. Dormida, se acurruca de costado en su hoja con la vela apagada al lado. Quien ganó levanta los
 * brazos, que es donde cae su pluma.
 */

/** Quién es quién: la misma cuenta que en el resto del show. Quien tiene varias participaciones es una sola persona. */
export function clavesDeLaGente(nombres: readonly string[], n: number): (Clave | null)[] {
  const claves = clavesDeLasLineas(nombres);
  return Array.from({ length: n }, (_, i) => claves[i] ?? null);
}

/** La clave de cada uno. Quien no está en la lista tiene la suya igual. */
const suyasDe = (claves: readonly (Clave | null)[]): Clave[] => claves.map((c, i) => c ?? (clave(`Persona ${i + 1}`) as Clave));
/** Cada cuánto se vuelve a posar, en segundos, a quien está quieto y a quien ya duerme, cuando hay que cuidar el procesador. */
const CALMA = { vela: 1 / 15, duerme: 1 / 6 } as const;
/** Con más gente que esta se cuida siempre. */
const MUCHOS = 24;

/** Hacia qué lado le quedan los pies a cada quien cuando se acuesta (la cabeza va para el otro): se acuesta sobre su mano hábil. */
export const ladosDe = (claves: readonly (Clave | null)[]): (1 | -1)[] => suyasDe(claves).map((c) => (elegirMuneco(c).lado === "derecha" ? 1 : -1));

/** Cómo está una persona en este cuadro. Es lo único que el juego le dice a su muñeco. */
export interface PersonaPuesta {
  /** Dónde pisa, en unidades del 3D, y cuánto mide de alto. */
  x: number;
  y: number;
  z: number;
  alto: number;
  /** Hacia dónde mira: 0 es la sala. */
  giro: number;
  /** De 0 a 1 por dónde va el salto, o -1 si no salta. */
  aire: number;
  /** De 0 a 1: cuánto le ganó el sueño cuando la alcanzó la mirada. */
  cabecea: number;
  /** De 0 a 1: se le clavó la mirada del ave, y se lleva un susto. */
  susto: number;
  /** De 0 a 1: aguantó, la mirada la soltó y suspira. */
  alivio: number;
  /** Hacia dónde da vuelta la cabeza, además del cuerpo, para mirar a quien le tocó, en radianes, y si está aguantando con los ojos bien abiertos. */
  busca: number;
  alerta: boolean;
  /** De 0 a 1: cuánto hay de noche para bostezar. En el silencio y en el canto; nada en la llegada ni al final. */
  sueno: number;
  /** De 0 despierta a 1 acurrucada. */
  duerme: number;
  /** De 0 a 1: festeja que alguien ganó. */
  festeja: number;
  /** De 0 a 1: ganó, y recibe su pluma. Es 0 hasta que cae. */
  gana: number;
  /** De 0 a 1: la luz que le llega a la cara, de su vela o de la mirada del ave, y cuánto queda en penumbra. */
  luz: number;
  penumbra: number;
}

/** El gesto de sueño de alguien en este momento: `bosteza` y `frota`, de 0 a 1. Sale de quién es y de la hora, y de nada más. */
export function gestoDeSueno(i: number, t: number): { bosteza: number; frota: number } {
  const cada = 5.2 + 3.4 * hash(i, 701), u = (t + cada * hash(i, 702)) % cada, vez = Math.floor((t + cada * hash(i, 702)) / cada), sube = suave(u / 0.35) * (1 - suave((u - 1.25) / 0.4));
  return hash(i * 31 + vez, 703) < 0.6 ? { bosteza: sube, frota: 0 } : { bosteza: 0, frota: sube };
}

export interface Gente {
  readonly n: number;
  /** Pone a la persona `i`. */
  poner(i: number, p: PersonaPuesta, t: number): void;
  /** Dónde está la mecha de su vela, en unidades del 3D. */
  mecha(i: number, en: Vector3): Vector3;
  /** Dónde quedan sus manos juntas. */
  manos(i: number, en: Matrix4): Matrix4;
  /** Hacia qué lado le quedan los pies cuando se acuesta: la cabeza va para el otro. */
  lado(i: number): 1 | -1;
  fin(): void;
  /** Cuántas veces se posó a alguien: lo que más cuesta de cada cuadro. */
  readonly posadas: number;
  /** El equipo quedó justo: a quien está quieto se lo mueve menos seguido. */
  cuidar(si: boolean): void;
  /** La saca de la escena y suelta lo suyo. */
  soltar(): void;
}

/** A quien duerme la vela le queda en el agua, al lado de la hoja, y quien levanta los brazos la deja en el piso. `m` es la que tenía en las manos. */
function soltarVela(m: Matrix4, p: PersonaPuesta, l: number, dormido: number): void {
  const suelta = Math.max(dormido, suave(p.gana * 3), suave(p.festeja * 3)), a = m.elements, e = p.alto / ALTO;
  if (!(suelta > 0)) return;
  const x = a[12]! + (p.x - l * 0.36 * p.alto - a[12]!) * suelta, y = a[13]! + (p.y - a[13]!) * suelta + Math.sin(Math.PI * suelta) * 0.1 * p.alto, z = a[14]! + (p.z + 0.36 * p.alto - a[14]!) * suelta;
  if (suelta >= 0.5) m.makeScale(e, e, e);
  m.setPosition(x, y, z);
}

/**
 * La gente de vinilo, con sus huesos. Todos van con el mismo detalle: ni eso adelanta quién gana. Con `ids`, cada uno dice qué persona de
 * la lista es: así bosteza a la misma hora que si estuvieran todos.
 */
export function armarGente(donde: Object3D, claves: readonly (Clave | null)[], distancia: Distancia, B: Basura, justo = false, ids?: readonly number[]): Gente {
  const n = claves.length, suyas = suyasDe(claves), sala = B.add(crearGente(suyas, { distancia, despiertos: true })), vela = B.add(crearVela());
  donde.add(sala.malla);
  sala.malla.name = "gente";
  sala.malla.renderOrder = 0;
  // En un equipo justo, o con muchísima gente, la vela va sin su platito.
  const palito = justo || n > MUCHOS ? B.add(new CylinderGeometry(2, 2.1, MECHA - 1, 6, 1).translate(0, MECHA / 2 - 0.5, 0)) : null;
  const cera = new InstancedMesh(palito ?? vela.malla.geometry, palito ? B.add(new MeshLambertMaterial({ color: 0xfff3e2 })) : vela.malla.material, Math.max(1, n)), m = new Matrix4(), q = new Matrix4(), v = new Vector3(), mechas = claves.map(() => new Vector3()), doradas = new Set<number>();
  cera.frustumCulled = false;
  cera.count = n;
  cera.name = "velas";
  B.add({ dispose: () => cera.dispose() });
  donde.add(cera);
  const lados = ladosDe(claves), lado = (i: number): 1 | -1 => lados[i] ?? 1;
  let cuida = justo || n > MUCHOS, posadas = 0;
  /** Con qué quedó posada cada persona. NaN si se está moviendo: entonces se la posa en cada cuadro. */
  const quieta = new Float64Array(4 * n).fill(NaN);
  return {
    n, lado,
    get posadas() {
      return posadas;
    },
    cuidar: (si) => void (cuida = si || n > MUCHOS),
    poner(i, p, hora) {
      const e = p.alto / ALTO, dormido = suave(p.duerme), l = lado(i), id = ids?.[i] ?? i;
      // Acostada, el medio del cuerpo queda en el medio de la hoja.
      sala.poner(i, p.x + l * dormido * 0.47 * p.alto, p.y, p.z, p.giro * (1 - dormido), e);
      // Quien está quieto respira, y nada más: con mucha gente o en un equipo justo se lo mueve unas pocas veces por segundo, cada quien a
      // su turno. La hora de cada pose sale de la del juego, así el mismo segundo es siempre el mismo cuadro.
      const cada = p.duerme === 1 ? CALMA.duerme : CALMA.vela, calmo = cuida && p.aire < 0 && !(p.cabecea > 0 || p.susto > 0 || p.alivio > 0 || p.festeja > 0 || p.gana > 0) && (p.duerme === 0 || p.duerme === 1) && (p.sueno === 0 || p.sueno === 1);
      const vez = Math.floor(hora / cada + hash(id, 704)), t = calmo ? (vez - hash(id, 704)) * cada : hora, igual = calmo && quieta[4 * i] === vez && quieta[4 * i + 1] === p.duerme && quieta[4 * i + 2] === p.sueno && quieta[4 * i + 3] === Number(p.alerta);
      quieta.set([calmo ? vez : NaN, p.duerme, p.sueno, Number(p.alerta)], 4 * i);
      const { bosteza, frota } = gestoDeSueno(id, t), B1 = bosteza * p.sueno * (1 - p.cabecea), F1 = frota * p.sueno * (1 - p.cabecea), C = p.cabecea, S = p.susto, R = p.alivio, salta = p.aire >= 0 ? Math.sin(Math.PI * p.aire) : 0;
      // De la vela a acurrucarse, y de ahí a festejar o a recibir la pluma.
      const [pose, desde, va] = p.gana > 0 ? (["gana", "sostiene", p.gana] as const) : p.festeja > 0 ? (["festeja", "duerme", p.festeja] as const) : p.duerme > 0 ? (["duerme", "sostiene", p.duerme] as const) : (["sostiene", "sostiene", 0] as const);
      if (!igual) posadas++;
      if (!igual) posar(sala, pose, t, i, {
        ...(va > 0 && va < 1 ? { desde, k: va } : {}),
        ...(p.sueno > 0 && !va ? { animo: "contento" as const } : {}),
        arregla: (s) => {
          if (va > 0) return;
          const [bz, otro] = s.brazos;
          // Con sueño, los hombros caen un poco.
          s.pecho = [s.pecho[0] + 0.05 * p.sueno + 0.12 * C, s.pecho[1], s.pecho[2]];
          if (B1 > 0.01) {
            // El bostezo: la cabeza para atrás, la boca enorme y una mano que la tapa.
            s.brazos = [{ ...bz, mano: [bz.mano[0] + (5 - bz.mano[0]) * B1, bz.mano[1] + 13 * B1, bz.mano[2] + 4.4 * B1], dedos: [-0.4, 0.9, 0.2], palma: [-0.4, 0.1, -1] }, otro];
            s.cabeza = [s.cabeza[0] - 0.3 * B1, s.cabeza[1], s.cabeza[2] + 0.06 * B1];
            s.estira += 0.03 * B1;
            if (B1 > 0.4) [s.ojos, s.boca] = [1, 4];
          } else if (F1 > 0.01) {
            // Se frota un ojo.
            const w = Math.sin(t * 11) * F1;
            s.brazos = [{ ...bz, mano: [bz.mano[0] + (8.6 - bz.mano[0]) * F1 + w, bz.mano[1] + 21 * F1, bz.mano[2] + 3.6 * F1], dedos: [-0.3, 0.9, -0.1], palma: [-0.5, 0, -0.9] }, otro];
            s.puno = [0.8 * F1, s.puno[1]];
            s.cabeza = [s.cabeza[0] + 0.05 * F1, s.cabeza[1], s.cabeza[2] - 0.12 * F1];
            if (F1 > 0.4) s.ojos = 1;
          }
          if (C > 0.01) {
            // Cabecea: la cabeza se le va para adelante, y de golpe la levanta.
            const va = 0.5 - 0.5 * Math.cos(t * 7.5 + id), cae = C * (0.25 + 0.75 * va);
            s.cabeza = [s.cabeza[0] + 0.42 * cae, s.cabeza[1], s.cabeza[2] + 0.22 * cae];
            s.cuerpo = [s.cuerpo[0], s.cuerpo[1], s.cuerpo[2] + 0.07 * C * Math.sin(t * 5 + id)];
            if (cae > 0.3) s.ojos = 1;
          }
          if (p.alerta) {
            // Calla el ave: quien sigue en vela no pestañea, con la boca chiquita de quien aguanta, y mira a quien le tocó.
            s.ojos = C > 0.3 && s.ojos === 1 ? 1 : 0;
            if (s.boca === 0) s.boca = 5;
            // Cuidando el procesador gira solo el cuerpo: son muchos y muy chicos.
            if (!cuida) s.cabeza = [s.cabeza[0], s.cabeza[1] + p.busca, s.cabeza[2]];
          }
          if (R > 0.01) {
            // El alivio: suelta el aire, bajan los hombros y la vela, y sonríe con los ojos cerrados.
            s.estira -= 0.045 * R;
            s.pecho = [s.pecho[0] + 0.13 * R, s.pecho[1], s.pecho[2]];
            s.cabeza = [s.cabeza[0] + 0.1 * R, s.cabeza[1] * (1 - R), s.cabeza[2] + 0.14 * R];
            s.brazos = [{ ...bz, mano: [bz.mano[0], bz.mano[1] - 2.4 * R, bz.mano[2]] }, { ...otro, mano: [otro.mano[0], otro.mano[1] - 2.4 * R, otro.mano[2]] }];
            if (R > 0.35) s.ojos = s.boca = 1;
          }
          if (S > 0.01) {
            // El susto: se estira de golpe, se echa para atrás con la vela contra el pecho, los ojos y la boca redondos.
            const tirita = 0.035 * S * Math.sin(t * 34 + id);
            s.estira += 0.07 * S;
            s.pecho = [s.pecho[0] - 0.2 * S, s.pecho[1] + tirita, s.pecho[2]];
            s.cabeza = [s.cabeza[0] - 0.12 * S, s.cabeza[1] * (1 - S) + tirita, s.cabeza[2] * (1 - S)];
            s.brazos = [{ ...bz, mano: [bz.mano[0], bz.mano[1] + 3 * S, bz.mano[2]] }, { ...otro, mano: [otro.mano[0], otro.mano[1] + 3 * S, otro.mano[2]] }];
            if (S > 0.35) [s.ojos, s.boca] = [0, 4];
          }
          if (salta > 0) {
            // En el aire, las piernas recogidas y los ojos bien abiertos.
            s.piernas = [[[0.2 * salta, -1, 0.75 * salta], [0, -1, -0.8 * salta]], [[0.2 * salta, -1, 0.2 * salta], [0, -1, -1.1 * salta]]];
            s.pecho = [s.pecho[0] + 0.1 * salta, s.pecho[1], s.pecho[2]];
            s.ojos = 0;
            s.boca = 2;
          }
        },
      });
      if (p.gana > 0.5 && !doradas.has(i)) {
        doradas.add(i);
        sala.ganar(i);
      }
      sala.oscurecer(i, p.penumbra);
      // La vela va entre las manos.
      sala.agarre(i, "manos", m);
      if (B1 + F1 > 0 && !va) {
        // Mientras se tapa la boca o se frota un ojo, la sostiene con la otra.
        v.setFromMatrixPosition(sala.agarre(i, "otra", q));
        const k = Math.max(B1, F1);
        m.elements[12]! += (v.x - m.elements[12]!) * 0.5 * k;
        m.elements[13]! += (v.y - m.elements[13]!) * k;
        m.elements[14]! += (v.z - m.elements[14]!) * k;
      }
      soltarVela(m, p, l, dormido);
      cera.setMatrixAt(i, m);
      const f = mechas[i]!.set(0, MECHA - 0.4, 0).applyMatrix4(m);
      sala.alumbrar(i, p.luz, [f.x, f.y + 0.06 * p.alto, f.z + 0.03 * p.alto]);
    },
    mecha: (i, en) => en.copy(mechas[i]!),
    soltar() {
      sala.destruir();
      cera.removeFromParent();
      cera.dispose();
    },
    manos: (i, en) => sala.agarre(i, "manos", en),
    fin() {
      sala.fin();
      cera.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Dónde quedan las manos juntas del muñeco liviano, en lo que mide el muñeco: con la vela, y con los brazos en alto. */
const CON_VELA = [0, 19, 14.6] as const, EN_ALTO = [0, 58, 4.7] as const;

/**
 * La gente con el muñeco liviano: una sola malla, y ni un hueso que mover. Hace lo mismo que la de vinilo y a la misma hora: sostiene su vela,
 * bosteza, cabecea, se acuesta en su hoja, festeja y levanta los brazos.
 */
export function armarFiguras(donde: Object3D, claves: readonly (Clave | null)[], luces: Luces, B: Basura): Gente & { esconder(i: number): void; mostrar(si: boolean): void } {
  const n = claves.length, lados = ladosDe(claves), F = crearFiguras(suyasDe(claves), lados, luces, B), miles = corteDe(n) === "miles";
  const cera = new InstancedMesh(B.add(new CylinderGeometry(1.7, 2.1, MECHA - 1, miles ? 3 : 5, 1, true).translate(0, MECHA / 2 - 0.5, 0)), B.add(new MeshLambertMaterial({ color: 0xfff3e2 })), Math.max(1, n));
  cera.frustumCulled = false;
  cera.count = n;
  cera.name = "velas";
  B.add({ dispose: () => cera.dispose() });
  const mostrar = (si: boolean): void => void (si ? donde.add(F.malla, cera) : donde.remove(F.malla, cera));
  mostrar(true);
  const m = new Matrix4(), q = new Matrix4(), v = new Vector3(), mechas = new Float32Array(3 * n), suyos = new Float32Array(16 * n), e: EstadoFigura = { luz: 0, penumbra: 0, arriba: 0, mano: 0, cierra: 0, boca: 0, cabecea: 0 };
  return {
    n, posadas: 0, mostrar,
    lado: (i) => lados[i] ?? 1,
    cuidar: () => undefined,
    poner(i, p, t) {
      const l = lados[i] ?? 1, dormido = suave(p.duerme), k = p.alto / ALTO, salta = p.aire >= 0 ? Math.sin(Math.PI * p.aire) : 0, fiesta = p.festeja * (1 - dormido);
      const { bosteza, frota } = p.sueno > 0 && !miles ? gestoDeSueno(i, t) : NADA, B1 = bosteza * p.sueno * (1 - p.cabecea), F1 = frota * p.sueno * (1 - p.cabecea), va = p.cabecea > 0 ? 0.5 - 0.5 * Math.cos(t * 7.5 + i) : 0;
      // De parado a acostado de costado, con la cara a la sala y un poco hacia arriba. Al festejar salta en su hoja.
      const a = l * 1.5708 * dormido + (fiesta > 0 ? 0.09 * fiesta * Math.sin(t * 6.3 + i) : 0), g = p.giro * (1 - dormido), ca = Math.cos(a) * k, sa = Math.sin(a) * k, cg = Math.cos(g), sg = Math.sin(g), alto = 1 - 0.12 * dormido + 0.05 * salta + 0.07 * p.susto - 0.045 * p.alivio, c1 = Math.cos(0.22 * dormido), s1 = Math.sin(0.22 * dormido);
      const x = p.x + l * dormido * 0.44 * p.alto, y = p.y + 0.2 * p.alto * dormido + (fiesta > 0 ? 0.11 * p.alto * fiesta * Math.abs(Math.sin(t * 6.3 + 1.7 * i)) : 0);
      m.set(cg * ca - sg * s1 * sa, (-cg * sa - sg * s1 * ca) * alto, sg * c1 * k, x, c1 * sa, c1 * ca * alto, s1 * k, y, -sg * ca - cg * s1 * sa, (sg * sa - cg * s1 * ca) * alto, cg * c1 * k, p.z, 0, 0, 0, 1);
      e.luz = p.luz;
      e.penumbra = p.penumbra;
      e.arriba = suave(Math.max(p.gana, fiesta));
      e.mano = suave(Math.max(B1, F1));
      e.cierra = p.duerme > 0.4 && p.festeja < 0.5 ? 1 : F1 > 0.4 || B1 > 0.4 || p.alivio > 0.35 || p.cabecea * (0.25 + 0.75 * va) > 0.3 ? 1 : 0;
      e.boca = p.festeja > 0.5 || p.gana > 0.5 ? 2 : salta > 0 ? 0.3 * salta : p.susto > 0.2 ? 0.8 * p.susto : B1 > 0.2 ? B1 : 0;
      e.cabecea = 0.42 * p.cabecea * (0.25 + 0.75 * va) + 0.05 * p.sueno - 0.3 * B1 - 0.12 * p.susto + 0.12 * p.alivio;
      if (p.gana > 0.5) F.dorar(i);
      F.poner(i, m, e);
      m.toArray(suyos, 16 * i);
      m.multiply(q.makeTranslation(...CON_VELA));
      soltarVela(m, p, l, dormido);
      m.toArray(cera.instanceMatrix.array, 16 * i);
      v.set(0, MECHA - 0.4, 0).applyMatrix4(m).toArray(mechas, 3 * i);
    },
    mecha: (i, en) => en.fromArray(mechas, 3 * i),
    manos(i, en) {
      en.fromArray(suyos, 16 * i);
      return en.multiply(q.makeTranslation(...EN_ALTO));
    },
    esconder(i) {
      F.esconder(i);
      (cera.instanceMatrix.array as Float32Array).fill(0, 16 * i, 16 * i + 16);
    },
    fin() {
      F.fin();
      cera.instanceMatrix.needsUpdate = true;
    },
    soltar: () => mostrar(false),
  };
}
const NADA = { bosteza: 0, frota: 0 } as const;

/** Toda la gente del curichi: con el muñeco liviano desde el primer cuadro, y con el de vinilo quienes se diga, cuando termina de armarse. */
export interface Publico extends Gente {
  /** Pide el muñeco de vinilo para esas personas, o para nadie. Se va armando con `seguir`, y hasta que está nadie desaparece. */
  acercar(quienes: readonly number[], distancia: Distancia): void;
  /** Arma un pedacito más. Dice si todavía falta. */
  seguir(): boolean;
  /** Cuántas personas van ahora con el muñeco de vinilo. */
  readonly deVinilo: number;
}

/**
 * Moldear a alguien de vinilo lleva un rato, y a doce de una vez el show se congelaba más de un segundo justo al empezar. Acá se moldea a uno
 * por vez, y recién cuando están todos cambian juntos: que a alguien le toque antes que a otro no se ve ni dice nada.
 */
export function armarPublico(donde: Object3D, claves: readonly (Clave | null)[], luces: Luces): Publico {
  const n = claves.length, suyas = suyasDe(claves), basura = new Basura(), livianos = armarFiguras(donde, claves, luces, basura), cual = new Int32Array(n).fill(-1);
  let deVinilo: { g: Gente; B: Basura } | null = null, pide: { quienes: readonly number[]; distancia: Distancia; va: number; guarda: ReturnType<typeof crearGente> | null } | null = null, pedido = "", cuida = false;
  const soltarVinilo = (): void => {
    deVinilo?.g.soltar();
    deVinilo?.B.vaciar();
    deVinilo = null;
    cual.fill(-1);
    livianos.mostrar(true);
  };
  const dejarPedido = (): void => {
    pide?.guarda?.destruir();
    pide = null;
  };
  const de = (i: number): Gente => (cual[i]! >= 0 ? deVinilo!.g : livianos), en = (i: number): number => (cual[i]! >= 0 ? cual[i]! : i);
  return {
    n,
    get posadas() {
      return deVinilo?.g.posadas ?? 0;
    },
    get deVinilo() {
      return deVinilo?.g.n ?? 0;
    },
    lado: livianos.lado,
    acercar(quienes, distancia) {
      const llave = quienes.length ? `${distancia} ${quienes.join()}` : "";
      if (llave === pedido) return;
      pedido = llave;
      dejarPedido();
      if (quienes.length) pide = { quienes: [...quienes], distancia, va: 0, guarda: null };
      else soltarVinilo();
    },
    seguir() {
      if (!pide) return false;
      const { quienes, distancia } = pide;
      if (pide.va < quienes.length) {
        // Lo moldeado queda guardado mientras haya alguien armado: por eso el primero espera hasta el final.
        const uno = crearGente([suyas[quienes[pide.va++]!]!], { distancia, despiertos: true });
        if (pide.guarda) uno.destruir();
        else pide.guarda = uno;
        return true;
      }
      const B = new Basura(), g = armarGente(donde, quienes.map((i) => claves[i] ?? suyas[i]!), distancia, B, cuida, quienes);
      soltarVinilo();
      deVinilo = { g, B };
      quienes.forEach((i, k) => {
        cual[i] = k;
        livianos.esconder(i);
      });
      livianos.mostrar(quienes.length < n);
      dejarPedido();
      return false;
    },
    cuidar(si) {
      cuida = si;
      deVinilo?.g.cuidar(si);
    },
    poner(i, p, t) {
      de(i).poner(en(i), p, t);
    },
    mecha: (i, a) => de(i).mecha(en(i), a),
    manos: (i, a) => de(i).manos(en(i), a),
    fin() {
      livianos.fin();
      deVinilo?.g.fin();
    },
    soltar() {
      pedido = "";
      dejarPedido();
      soltarVinilo();
      livianos.soltar();
      basura.vaciar();
    },
  };
}
