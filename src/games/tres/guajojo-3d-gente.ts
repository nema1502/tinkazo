import { CylinderGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, type Object3D, Vector3 } from "three";
import { modesVisible } from "../../modos/bandera";
import { contar, nombreDePersona } from "../../participaciones";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";
import { elegir } from "../../personajes/motor";
import { ALTO, crearGente, posar, type Distancia } from "./gente/gente";
import { crearVela, MECHA } from "./gente/utileria";
import { suave } from "./guajojo-3d-mapa";
import { hash } from "./ids";
import type { Basura } from "./motor";

/**
 * La gente del curichi: cada quien es alguien de la lista, el mismo personaje de siempre, con su vela en su platito.
 *
 * En vela, la sostiene con las dos manos, y a cada rato le gana un bostezo o se frota los ojos: cuándo, sale de la persona y de la
 * hora, nunca de lo que va a pasar. Dormida, se acurruca de costado en su hoja con la vela apagada al lado. Quien ganó levanta los
 * brazos, que es donde cae su pluma.
 */

/** Quién es quién: la misma cuenta que en el resto del show. Quien tiene varias participaciones es una sola persona. */
export function clavesDeLaGente(nombres: readonly string[], n: number): (Clave | null)[] {
  const varias = modesVisible() && contar(nombres, true).personas !== nombres.length;
  const personas = varias ? nombres.map(nombreDePersona) : nombres;
  const unicos = [...new Set(personas)], claves = clavesDeLista(unicos), de = new Map(unicos.map((p, i) => [p, claves[i] ?? null]));
  return Array.from({ length: n }, (_, i) => de.get(personas[i] ?? "") ?? null);
}

/** La clave de cada uno. Quien no está en la lista tiene la suya igual. */
const suyasDe = (claves: readonly (Clave | null)[]): Clave[] => claves.map((c, i) => c ?? (clave(`Persona ${i + 1}`) as Clave));
/** Hacia qué lado le quedan los pies a cada quien cuando se acuesta (la cabeza va para el otro): se acuesta sobre su mano hábil. */
export const ladosDe = (claves: readonly (Clave | null)[]): (1 | -1)[] => suyasDe(claves).map((c) => (elegir(c).lado === "derecha" ? 1 : -1));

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
  /** La saca de la escena y suelta lo suyo, para armarla de nuevo con otro detalle. */
  soltar(): void;
}

/** Arma a toda la gente. Todos van con el mismo detalle: ni eso adelanta quién gana. */
export function armarGente(donde: Object3D, claves: readonly (Clave | null)[], distancia: Distancia, B: Basura, justo = false): Gente {
  const n = claves.length, suyas = suyasDe(claves), sala = B.add(crearGente(suyas, { distancia })), vela = B.add(crearVela());
  donde.add(sala.malla);
  sala.malla.name = "gente";
  sala.malla.renderOrder = 0;
  // En un equipo justo, la vela va sin su platito.
  const palito = justo ? B.add(new CylinderGeometry(2, 2.1, MECHA - 1, 6, 1).translate(0, MECHA / 2 - 0.5, 0)) : null;
  const cera = new InstancedMesh(palito ?? vela.malla.geometry, palito ? B.add(new MeshLambertMaterial({ color: 0xfff3e2 })) : vela.malla.material, Math.max(1, n)), m = new Matrix4(), q = new Matrix4(), v = new Vector3(), mechas = claves.map(() => new Vector3()), doradas = new Set<number>();
  cera.frustumCulled = false;
  cera.count = n;
  cera.name = "velas";
  B.add({ dispose: () => cera.dispose() });
  donde.add(cera);
  const lados = ladosDe(claves), lado = (i: number): 1 | -1 => lados[i] ?? 1;
  return {
    n, lado,
    poner(i, p, t) {
      const e = p.alto / ALTO, dormido = suave(p.duerme), l = lado(i);
      // Acostada, el medio del cuerpo queda en el medio de la hoja.
      sala.poner(i, p.x + l * dormido * 0.47 * p.alto, p.y, p.z, p.giro * (1 - dormido), e);
      const { bosteza, frota } = gestoDeSueno(i, t), B1 = bosteza * p.sueno * (1 - p.cabecea), F1 = frota * p.sueno * (1 - p.cabecea), C = p.cabecea, salta = p.aire >= 0 ? Math.sin(Math.PI * p.aire) : 0;
      // De la vela a acurrucarse, y de ahí a festejar o a recibir la pluma.
      const [pose, desde, va] = p.gana > 0 ? (["gana", "sostiene", p.gana] as const) : p.festeja > 0 ? (["festeja", "duerme", p.festeja] as const) : p.duerme > 0 ? (["duerme", "sostiene", p.duerme] as const) : (["sostiene", "sostiene", 0] as const);
      posar(sala, pose, t, i, {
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
            const va = 0.5 - 0.5 * Math.cos(t * 7.5 + i), cae = C * (0.25 + 0.75 * va);
            s.cabeza = [s.cabeza[0] + 0.42 * cae, s.cabeza[1], s.cabeza[2] + 0.22 * cae];
            s.cuerpo = [s.cuerpo[0], s.cuerpo[1], s.cuerpo[2] + 0.07 * C * Math.sin(t * 5 + i)];
            if (cae > 0.3) s.ojos = 1;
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
      // La vela va entre las manos. A quien duerme le queda en el agua, al lado de la hoja, y quien levanta los brazos la deja en el piso.
      sala.agarre(i, "manos", m);
      if (B1 + F1 > 0 && !va) {
        // Mientras se tapa la boca o se frota un ojo, la sostiene con la otra.
        v.setFromMatrixPosition(sala.agarre(i, "otra", q));
        const k = Math.max(B1, F1);
        m.elements[12]! += (v.x - m.elements[12]!) * 0.5 * k;
        m.elements[13]! += (v.y - m.elements[13]!) * k;
        m.elements[14]! += (v.z - m.elements[14]!) * k;
      }
      const suelta = Math.max(dormido, suave(p.gana * 3), suave(p.festeja * 3));
      if (suelta > 0) {
        v.setFromMatrixPosition(m);
        const px = p.x - l * 0.36 * p.alto, pz = p.z + 0.36 * p.alto;
        q.makeScale(e, e, e).setPosition(v.x + (px - v.x) * suelta, v.y + (p.y - v.y) * suelta + Math.sin(Math.PI * suelta) * 0.1 * p.alto, v.z + (pz - v.z) * suelta);
        if (suelta < 0.5) m.setPosition(q.elements[12]!, q.elements[13]!, q.elements[14]!);
        else m.copy(q);
      }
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
