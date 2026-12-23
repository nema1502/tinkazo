import { AdditiveBlending, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3, type Object3D, type ShaderMaterial } from "three";
import { AL_FRENTE, AL_MEDIO, LE_ABREN, SALE_ANTES, SALTO_AL_FRENTE, SUBE, altoDePersona, haceLugar, leAbrenPaso, salto } from "../pixi/trompo-historia";
import { crearResplandor, girar, posar } from "./gente/gente";
import type { Postura } from "./gente/poses";
import type { Basura } from "./motor";
import type { Ronda } from "./trompo-3d-gente";
import type { Piolas } from "./trompo-3d-piola";
import { texturaLuz } from "./trompo-3d-texturas";

/**
 * El golpe del trompo. Quien ganó salta al medio del ruedo, adelante de todos, y la piola le sube el trompo a las palmas en alto, sin que
 * deje de girar. De ahí nacen las cintas, que suben en remolino hasta el cielo. Con el cartel, dueño y trompo son de oro. Con varios
 * premios sube uno atrás de otro, cada quien en su lugar, y el medio y el remolino son del primero: los demás del final le hacen lugar a
 * los costados, así no le tapa la cara a nadie.
 *
 * Es el único archivo del trompo en 3D que sabe quién ganó, y el juego se lo dice recién cuando ya se vio.
 */

/** Quien gana: su persona, y hace cuánto empezó a subir su trompo (negativo si todavía no). */
export interface Sube {
  readonly id: number;
  readonly hace: number;
  /** Ya lo tenía guardado en la mano: levanta los brazos y brilla, sin que nada suba. */
  readonly loTiene?: boolean;
}

/** Cuánto antes del cartel nace el remolino, y cuántas cintas lo hacen. */
const ANTES = 0.25;
export const HEBRAS = 6;
/** Con más de estos que ganan, quienes entran con el cartel cambian de postura de a turnos, y cuántas veces por segundo. */
const DE_A_TURNOS = 30, POR_SEGUNDO = 12;

/** El radio de un trompo en las palmas. */
export const radioEnPalmas = (n: number): number => 0.19 * altoDePersona(n);
const c01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Junta las dos palmas abiertas arriba de la cabeza, `k` de 0 a 1: ahí baila el trompo, con la púa apoyada donde se tocan. */
export const juntaLasPalmas = (k: number) => (s: Postura): void => {
  const va = (a: number, b: number): number => a + (b - a) * k;
  const lleva = (b: Postura["brazos"][0]): Postura["brazos"][0] => {
    const [x, y, z] = b.mano, [dx, dy, dz] = b.dedos ?? [0, 1, 0], [px, py, pz] = b.palma ?? [-1, 0, 0];
    return { ...b, mano: [va(x, 6), va(y, y + 6), va(z, 3)], dedos: [va(dx, -1), va(dy, 0.12), va(dz, 0.1)], palma: [va(px, 0.1), va(py, 1), va(pz, 0)], fija: va(b.fija ?? 0, 1), tira: va(b.tira ?? 0.98, 0.8) };
  };
  s.brazos = [lleva(s.brazos[0]), lleva(s.brazos[1])];
};

/** Por dónde va un trompo que sube del ruedo a las palmas. `e` va de 0 a 1. */
export function subida(hace: number, de: { x: number; z: number }, palmas: Vector3): { x: number; y: number; z: number; e: number } {
  const s = c01(hace / SUBE), e = s * s * (3 - 2 * s);
  return { x: de.x + (palmas.x - de.x) * e, z: de.z + (palmas.z - de.z) * e, y: palmas.y * e + 0.5 * s * (1 - s), e };
}

export interface LoQuePasa {
  suben: readonly Sube[];
  /** Quiénes llegaron al final, y si la pantalla está parada. */
  finalistas: readonly number[];
  parada: boolean;
  golpe: number;
  /** La hora de las poses, en segundos de verdad. */
  tau: number;
  /** Cuánto mide un radio del ruedo en unidades de la escena. */
  escalaDelMundo: number;
  enFiesta: boolean;
}

export interface Golpe {
  /** Deja armado, sin que se vea, lo que recién aparece con el golpe, para que la placa lo tenga listo de antes. */
  preparar(escalaDelMundo: number): void;
  /** Quién ya es de oro. */
  esDeOro(id: number): boolean;
  /** Lo que hacen quienes ganan: el salto, las poses y el oro. Va después de poner a la ronda. */
  gente(o: LoQuePasa): void;
  /** Las cintas suben desde `nace`, lo más alto del trompo de quien ganó. Van en las últimas `HEBRAS` piolas. */
  remolino(golpe: number, tau: number, nace: Vector3 | null): void;
}

export function crearGolpe(b: Basura, mundo: Object3D, ronda: Ronda, piolas: Piolas, quienes: readonly number[]): Golpe {
  const puesto = new Map(quienes.map((id, i) => [id, i])), oro = new Set<number>();
  let resplandor: Mesh<PlaneGeometry, ShaderMaterial> | null = null, deRadio = 0;
  /** El resplandor, del tamaño que pide esta pantalla. Nace apagado. */
  const armarResplandor = (escalaDelMundo: number): void => {
    const radio = 1.5 * ronda.alto * escalaDelMundo;
    if (!resplandor) {
      resplandor = crearResplandor(radio);
      resplandor.visible = false;
      b.add(resplandor.geometry);
      b.add(resplandor.material);
      mundo.add(resplandor);
    } else if (radio !== deRadio) resplandor.geometry.scale(radio / deRadio, radio / deRadio, 1);
    deRadio = radio;
  };
  // La luz sobre quien ganó: una mancha tibia en la tierra, a sus pies.
  const mancha = new Mesh(b.add(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), b.add(new MeshBasicMaterial({ color: 0xffc27a, map: b.add(texturaLuz()), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })));
  mancha.visible = false;
  mancha.scale.set(1.5, 1, 1.1);
  mundo.add(mancha);
  /** De qué hora es la postura que tiene puesta cada quien de los muchos que levantan los brazos con el cartel. */
  const posada = new Map<number, number>();
  /** Con varios premios, el resto del final se corre a los costados cuando el primero ya va por el aire. */
  const leAbren = ({ suben, finalistas, parada }: LoQuePasa): void => {
    const primero = suben[0], h = (primero?.hace ?? -9) + SALE_ANTES - LE_ABREN.desde;
    if (!primero || suben.length < 2 || h <= 0) return;
    const estan = new Map(finalistas.map((id) => [id, { ...(ronda.lugares[puesto.get(id) ?? -1] ?? { x: 0, y: 0, z: 0, piso: 0 }) }]));
    leAbrenPaso(finalistas, primero.id, (id) => estan.get(id) as Ronda["lugares"][number], ronda.alto, parada).forEach((a, id) => {
      const i = puesto.get(id), de = estan.get(id) as Ronda["lugares"][number];
      if (i !== undefined) ronda.llevar(i, { ...haceLugar(de, a, h, parada), piso: h > LE_ABREN.tarda / 2 ? 0 : de.piso }, true);
    });
  };
  return {
    preparar: armarResplandor,
    esDeOro: (id) => oro.has(id),
    gente(o) {
      const { gente } = ronda, { suben, golpe, tau, escalaDelMundo, enFiesta } = o;
      leAbren(o);
      suben.forEach(({ id, hace, loTiene }, lugar) => {
        const i = puesto.get(id);
        if (i === undefined) return;
        const brilla = loTiene || (lugar ? hace >= SUBE : golpe >= 0);
        if (brilla !== oro.has(id)) {
          gente.ganar(i, brilla);
          if (brilla) oro.add(id);
          else oro.delete(id);
        }
        const va = hace + SALE_ANTES;
        if (va <= 0) return;
        const l = ronda.lugares[i] as Ronda["lugares"][number], mira = { mira: [l.x, 0.5, l.z + 2] as const, atento: 0.6 };
        if (!lugar) {
          ronda.llevar(i, salto({ ...l }, AL_FRENTE, va, AL_MEDIO, SALTO_AL_FRENTE));
          // Sale corriendo, y ya en el aire levanta los brazos para recibirlo.
          if (va < AL_MEDIO * 0.4) return posar(gente, "corre", tau, i, { desde: "sostiene", k: c01(va / 0.06), animo: "fiesta" });
          const k = c01((va - AL_MEDIO * 0.4) / 0.12);
          posar(gente, "gana", tau, i, { desde: "corre", k, arregla: juntaLasPalmas(k), ...mira });
        } else if (loTiene) {
          // Cuando son muchos, de a turnos: la postura de todos juntos no entra en un cuadro de celular.
          const turno = suben.length > DE_A_TURNOS ? Math.floor(tau * POR_SEGUNDO + (lugar * 0.37) % 1) : -1;
          if (turno >= 0 && posada.get(i) === turno) return;
          posada.set(i, turno);
          posar(gente, "gana", tau, i, { desde: "alienta", k: c01(hace / 0.2), ...mira });
        }
        else {
          const k = c01(va / (SALE_ANTES + SUBE * 0.4));
          posar(gente, "gana", tau, i, { desde: "sostiene", k, arregla: juntaLasPalmas(k), ...mira });
        }
        const suyo = ronda.alto * ronda.tam(i);
        gente.alumbrar(i, 0.9 * c01(hace / SUBE), [l.x, 1.7 * suyo, l.z + 0.9 * suyo]);
      });
      const primero = suben[0], i = primero ? puesto.get(primero.id) : undefined;
      mancha.visible = !!primero && i !== undefined && primero.hace > 0 && !enFiesta;
      if (!primero || i === undefined) return;
      const l = ronda.lugares[i] as Ronda["lugares"][number];
      mancha.position.set(l.x, 0.008, l.z);
      (mancha.material as MeshBasicMaterial).opacity = 0.55 * c01(primero.hace / SUBE);
      // Si la pantalla cambió desde que se armó, toma el tamaño de ahora.
      if (golpe >= 0) armarResplandor(escalaDelMundo);
      if (!resplandor) return;
      resplandor.visible = golpe >= 0 && !enFiesta;
      resplandor.position.set(l.x, ronda.alto * 0.9, l.z - 0.12);
      girar(resplandor, tau, 0.62 * c01(golpe / 0.08));
    },
    remolino(golpe, tau, nace) {
      const cuanto = nace ? c01((golpe + ANTES) / (ANTES * 0.9)) : 0;
      for (let j = 0; j < HEBRAS; j++) {
        const cual = piolas.cuantas - HEBRAS + j;
        if (!nace || cuanto <= 0) piolas.guardar(cual);
        // Parejas, una atrás de otra, y todas a la misma velocidad: una vuelta cada dos segundos.
        else piolas.remolino(cual, nace, cuanto * (2 - cuanto), (j / HEBRAS) * Math.PI * 2 - tau * Math.PI);
      }
    },
  };
}
