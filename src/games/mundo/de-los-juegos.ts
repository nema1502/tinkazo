import { getLang, T, t as frase } from "../../i18n";
import type { Beacon, Game } from "../../state";
import { writeStory } from "../drama";
import { azarDe, semillaDe } from "../pixi/kit/azar";
import type { Contexto, Plan, Textos } from "../pixi/kit/tipos";
import { conTope } from "../tope-del-3d";
import { rondaPropia, siguenDe, type LineaDelMundo, type Ronda } from "./ronda";
import { SIN_SENALAR_S } from "./siguen";
import { textosDeLaRonda } from "./textos";

/**
 * La ronda de cada juego. Los que tienen su plan aparte (puro, sin placa de video) lo usan tal cual: las mismas salidas, las
 * mismas líneas del relator y la misma hora que en el 3D. Los demás deciden sus salidas mientras dibujan, y sin dibujo llevan la
 * ronda propia (`rondaPropia`), con el mismo ganador.
 */
interface ConPlan {
  plan(ctx: Contexto): Plan<unknown>;
  textos: Textos;
  /** Quiénes siguen, si no es lo que el plan contesta en `respuestas` (la carrera, que ahí dice quién va adelante). */
  siguen?(plan: Plan<unknown>, n: number): (t: number) => readonly number[];
}

const PLANES: Partial<Record<Game, () => Promise<ConPlan>>> = {
  race: async () => {
    const [m, x] = await Promise.all([import("../llamas/carrera-show"), import("../llamas/carrera-textos")]);
    return {
      plan: (ctx) => m.planCarrera(ctx),
      textos: x.TEXTOS_CARRERA,
      siguen: (plan, n) => {
        const d = plan.datos as ReturnType<typeof m.planCarrera>["datos"];
        const todos = Array.from({ length: n }, (_, i) => i);
        let antes = new Set(todos);
        return siguenDe(n, m.salidasDeLaCarrera(n, d.tandas, d.tiempos.echadas).map((s) => {
          const ahora = new Set(s.siguen);
          const salen = todos.filter((i) => antes.has(i) && !ahora.has(i));
          antes = ahora;
          return { t: s.desde, salen };
        }));
      },
    };
  },
  guajojo: async () => {
    const [m, x] = await Promise.all([import("../pixi/guajojo-plan"), import("../pixi/guajojo-textos")]);
    return { plan: m.planGuajojo, textos: x.TEXTOS };
  },
  toborochi: async () => {
    const [m, x] = await Promise.all([import("../pixi/toborochi-plan"), import("../pixi/toborochi-textos")]);
    return { plan: m.planToborochi, textos: x.TEXTOS };
  },
  bolillas: async () => {
    const [m, x] = await Promise.all([import("../pixi/bolillas-plan"), import("../pixi/bolillas-textos")]);
    return { plan: m.planBolillas, textos: x.TEXTOS };
  },
};

/** Cuánto se espera el plan del juego al empezar, en ms: ya se pidió antes (`precargarRonda`). Si no llega, la ronda propia. */
const TOPE_DEL_PLAN = 3000;

/** Baja el plan del juego, si lo tiene aparte. Nunca falla: el show lo vuelve a pedir. */
export const precargarRonda = (game: Game): Promise<void> => (PLANES[game]?.() ?? Promise.resolve()).then(() => undefined, () => undefined);

/** El mismo contexto que le arma `crearJuego` (`pixi/kit/crear.ts`) al plan: con la misma ronda, el mismo plan. */
function contexto(id: string, textos: Textos, nombres: string[], ganadores: readonly number[], beacon: Beacon, rng: () => number): Contexto {
  const idioma = getLang();
  return {
    nombres,
    ganadores,
    ronda: beacon.randomness,
    rng,
    idioma,
    txt(clave, ...args) {
      const v = textos[idioma][clave];
      if (typeof v === "function") return (v as (...a: readonly unknown[]) => string)(...args);
      if (typeof v === "string") return v;
      const g: unknown = T[idioma][clave];
      if (typeof g === "function") return (g as (...a: readonly unknown[]) => string)(...args);
      return typeof g === "string" || Array.isArray(g) ? frase(clave) : clave;
    },
    azar: (etiqueta) => azarDe(beacon.randomness, `${id}:${etiqueta}`),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}

/** Las líneas del guion que dicen algo. Lo que una línea hace (un sonido, un sacudón de la cámara) es de la escena, que acá no hay. */
const lineasDe = (plan: Plan<unknown>): LineaDelMundo[] =>
  plan.guion.filter((l) => l.texto !== undefined && l.t < plan.duracion).map((l) => ({ t: l.t, texto: l.texto as string | (() => string), calor: l.calor ?? 0.3, ...(l.palabra ? { palabra: true } : {}) }));

export async function rondaDelJuego(game: Game, nombres: string[], ganadores: readonly number[], beacon: Beacon, rng: () => number): Promise<Ronda> {
  const semilla = semillaDe(beacon.randomness);
  const propia = (): Ronda => rondaPropia(nombres.length, ganadores, semilla, textosDeLaRonda(getLang()));
  const traer = PLANES[game];
  if (!traer || nombres.length < 2) return propia();
  try {
    const m = await conTope(traer(), TOPE_DEL_PLAN, null);
    if (!m) return propia();
    const plan = m.plan(contexto(game, m.textos, nombres, ganadores, beacon, rng));
    const carrera = m.siguen !== undefined;
    // Las dos últimas horas preguntadas: en cada cuadro se pregunta por ahora y por un rato después (`dudanEn`).
    const vistos = new Map<number, readonly number[]>();
    const siguen = m.siguen?.(plan, nombres.length) ?? ((t: number): readonly number[] => {
      // El plan arma su respuesta cada vez: alcanza con preguntarle diez veces por segundo.
      const en = Math.floor(t * 10) / 10;
      let v = vistos.get(en);
      if (!v) {
        v = [...plan.respuestas(en).adelante.quienes].sort((a, b) => a - b);
        for (const vieja of vistos.keys()) if (vistos.size >= 2) vistos.delete(vieja);
        vistos.set(en, v);
      }
      return v;
    });
    return {
      duracion: plan.duracion,
      normal: plan.normal ?? null,
      arco: plan.arco,
      decisivo: plan.decisivo ?? plan.duracion / 2,
      siguen,
      adelante(t) {
        // Como en el 3D, en los últimos tres segundos no se señala a nadie: quien va adelante ahí no es quien más gana.
        if (!carrera || t >= plan.duracion - SIN_SENALAR_S) return null;
        const quien = plan.respuestas(t).adelante.quienes[0];
        return quien !== undefined && siguen(t).includes(quien) ? quien : null;
      },
      lineas: lineasDe(plan),
      ...(plan.marcadorApagado !== undefined ? { sinContador: plan.marcadorApagado } : {}),
      ...(plan.alCoronar?.golpeEn !== undefined ? { golpeEn: plan.alCoronar.golpeEn } : {}),
    };
  } catch (e) {
    // El plan no bajó (se cortó la conexión justo): la ronda propia, que ya está acá.
    console.warn("[mundo] sin el plan del juego, va la ronda propia", e);
    return propia();
  }
}
