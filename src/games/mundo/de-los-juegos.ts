import { getLang, T, t as frase } from "../../i18n";
import type { Beacon, Game } from "../../state";
import { writeStory } from "../drama";
import { juegoBase } from "../ediciones";
import { azarDe, semillaDe } from "../pixi/kit/azar";
import type { Datos as DatosDeBolillas } from "../pixi/bolillas-plan";
import type { Contexto, Plan, Textos } from "../pixi/kit/tipos";
import { conTope, TOPE_DEL_PLAN } from "../tope-del-3d";
import { rondaPropia, T_DUDA, type LineaDelMundo, type Ronda } from "./ronda";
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
  /** El color de cada persona, si en este juego quien sale se queda y pinta (`Ronda.pinta`). */
  pinta?(datos: unknown): (persona: number) => string;
  /** Quien sale se queda dormido en su lugar (`Ronda.duermen`). */
  duermen?: boolean;
}

const PLANES = new Map<Game, () => Promise<ConPlan>>([
  ["race", async () => {
    const [m, x] = await Promise.all([import("../llamas/carrera-show"), import("../llamas/carrera-textos")]);
    return { plan: (ctx) => m.planCarrera(ctx), textos: x.TEXTOS_CARRERA };
  }],
  // Una edición es la misma carrera, con lo que su relator dice a su manera.
  ["salar", async () => {
    const [m, x, s] = await Promise.all([import("../llamas/carrera-show"), import("../llamas/carrera-textos"), import("../llamas/carrera-salar"), import("../../sonidos/noche-del-salar")]);
    return { plan: (ctx) => m.planCarrera(ctx), textos: { es: { ...x.TEXTOS_CARRERA.es, ...s.TEXTOS_SALAR.es }, en: { ...x.TEXTOS_CARRERA.en, ...s.TEXTOS_SALAR.en } } };
  }],
  ["guajojo", async () => {
    const [m, x, s] = await Promise.all([import("../pixi/guajojo-plan"), import("../pixi/guajojo-textos"), import("../pixi/guajojo-salida")]);
    // Acá el ave no tiene rayo ni nadie lleva una marca: lo que se dice de a quién mira no señalaría a nadie.
    return { plan: (ctx) => s.conLaFraseALaVista(m.planGuajojo(ctx), ctx, false), textos: x.TEXTOS, duermen: true };
  }],
  ["toborochi", async () => {
    const [m, x] = await Promise.all([import("../pixi/toborochi-plan"), import("../pixi/toborochi-textos")]);
    return { plan: m.planToborochi, textos: x.TEXTOS };
  }],
  ["bolillas", async () => {
    const [m, x, a] = await Promise.all([import("../pixi/bolillas-plan"), import("../pixi/bolillas-textos"), import("../pixi/bolillas-arte")]);
    return { plan: m.planBolillas, textos: x.TEXTOS, pinta: (d) => a.pintaDe(d as DatosDeBolillas) };
  }],
]);

/** El plan de un juego, si lo tiene aparte. El nombre del juego puede llegar de afuera (el celular lo lee de la sala): solo vale lo que está en el mapa. */
const planDe = (game: Game): (() => Promise<ConPlan>) | null => {
  const traer = PLANES.get(game);
  return typeof traer === "function" ? traer : null;
};

/** Baja el plan del juego, si lo tiene aparte. Nunca falla: el show lo vuelve a pedir. */
export const precargarRonda = (game: Game): Promise<void> => {
  const traer = planDe(game);
  return (traer ? traer() : Promise.resolve()).then(() => undefined, () => undefined);
};

/** El mismo contexto que le arma `crearJuego` (`pixi/kit/crear.ts`) al plan: con la misma ronda, el mismo plan. */
function contexto(id: string, textos: Textos, nombres: string[], ganadores: readonly number[], beacon: Beacon, rng: () => number, apurado: boolean): Contexto {
  const idioma = getLang();
  return {
    nombres,
    ganadores,
    ronda: beacon.randomness,
    rng,
    idioma,
    apurado,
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

/** Cada cuánto se busca la última salida de un plan, en segundos: lo mismo que se le pregunta mientras corre. */
const PASO_S = 0.1;
/**
 * Desde cuándo un plan deja a la vista solo a quienes ganaron, y quiénes estaban justo antes. En el 3D ese rato tiene su escena (el ave
 * que alza vuelo, las bolillas que dan vueltas por el borde del hoyo). Acá no hay nada de eso: se veía a quien ganó 3 o 4 segundos antes del golpe. Null si
 * eso no pasa, o si ganan todos.
 */
function laUltimaSalida(siguen: (t: number) => readonly number[], ganadores: readonly number[], duracion: number): { t: number; estaban: readonly number[] } | null {
  const hayOtra = (quienes: readonly number[]): boolean => quienes.some((i) => !ganadores.includes(i));
  for (let k = Math.ceil(duracion / PASO_S) - 1; k >= 0; k--) {
    const quienes = siguen(k * PASO_S);
    if (hayOtra(quienes)) return (k + 1) * PASO_S < duracion ? { t: (k + 1) * PASO_S, estaban: quienes } : null;
  }
  return null;
}

/**
 * Las líneas del guion que dicen algo. Lo que una línea hace (un sonido, un sacudón de la cámara) es de la escena, que acá no hay.
 * `hasta`: desde ahí no se dice quién sale. Esa persona sigue a la vista hasta el golpe, y nombrarla diría quién ganó.
 */
const lineasDe = (plan: Plan<unknown>, hasta: number): LineaDelMundo[] =>
  plan.guion.filter((l) => l.texto !== undefined && l.t < plan.duracion && !(l.hecho?.tipo === "salio" && l.t >= hasta - 2 * PASO_S)).map((l) => ({ t: l.t, texto: l.texto as string | (() => string), calor: l.calor ?? 0.3, ...(l.palabra ? { palabra: true } : {}) }));

/** `apurado`: se eligió el ritmo Rápido. `tope`: cuánto se espera el plan, en ms (`topeDelPlan`). Ya se pidió antes (`precargarRonda`). Si no llega, la ronda propia. */
export async function rondaDelJuego(game: Game, nombres: string[], ganadores: readonly number[], beacon: Beacon, rng: () => number, tope: number = TOPE_DEL_PLAN, apurado = false): Promise<Ronda> {
  const semilla = semillaDe(beacon.randomness);
  const propia = (): Ronda => rondaPropia(nombres.length, ganadores, semilla, textosDeLaRonda(getLang()));
  const traer = planDe(game);
  if (!traer || nombres.length < 2) return propia();
  try {
    const m = await conTope(traer(), tope, null);
    if (!m) return propia();
    const ctx = contexto(juegoBase(game), m.textos, nombres, ganadores, beacon, rng, apurado), plan = m.plan(ctx);
    const carrera = plan.siguen !== undefined;
    // Las dos últimas horas preguntadas: en cada cuadro se pregunta por ahora y por un rato después (`dudanEn`).
    const vistos = new Map<number, readonly number[]>();
    const delPlan = plan.siguen ?? ((t: number): readonly number[] => {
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
    // La última salida no se ve hasta el golpe, igual que en la ronda propia. El Toborochi con varios premios lo cuenta su relator
    // («¡Ganan quienes siguen arriba!»): es parte de su historia.
    const ultima = game === "toborochi" && ganadores.length > 1 ? null : laUltimaSalida(delPlan, ganadores, plan.duracion);
    const siguen = ultima ? (t: number): readonly number[] => (t >= ultima.t - PASO_S / 2 && t < plan.duracion ? ultima.estaban : delPlan(t)) : delPlan;
    return {
      duracion: plan.duracion,
      normal: plan.normal ?? null,
      arco: plan.arco,
      decisivo: plan.decisivo ?? plan.duracion / 2,
      ...(plan.seVe !== undefined ? { seVe: plan.seVe } : {}),
      siguen,
      adelante(t) {
        // Como en el 3D, en los últimos tres segundos no se señala a nadie: quien va adelante ahí no es quien más gana.
        if (!carrera || t >= plan.duracion - SIN_SENALAR_S) return null;
        const quien = plan.respuestas(t).adelante.quienes[0];
        return quien !== undefined && siguen(t).includes(quien) ? quien : null;
      },
      lineas: lineasDe(plan, ultima?.t ?? Number.POSITIVE_INFINITY),
      ...(ultima ? { tiemblanDesde: ultima.t - T_DUDA } : {}),
      ...(m.pinta ? { pinta: m.pinta(plan.datos) } : {}),
      ...(m.duermen ? { duermen: true } : {}),
      ...(plan.marcadorApagado !== undefined ? { sinContador: plan.marcadorApagado } : {}),
      ...(plan.alCoronar?.golpeEn !== undefined ? { golpeEn: plan.alCoronar.golpeEn } : {}),
      // La carrera espera el golpe con su foto de llegada, que en una imagen no se ve.
      ...(carrera ? { espera: ctx.txt("carFoto") } : {}),
    };
  } catch (e) {
    // El plan no bajó (se cortó la conexión justo): la ronda propia, que ya está acá.
    console.warn("[mundo] sin el plan del juego, va la ronda propia", e);
    return propia();
  }
}
