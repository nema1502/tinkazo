import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import { golpesDePremios } from "./kit/golpes";
import { guardarMeta, problemasDeMomentos, resolverToma } from "./kit/director";
import { validarGuion } from "./kit/guion";
import { problemasDeMarcador } from "./kit/marcador";
import { DIRECCIONES, problemasDeRespuestas } from "./kit/respuestas";
import type { Contexto, Kit } from "./kit/tipos";
import {
  A_LA_VISTA,
  CANICA_R,
  CANICAS_MAX,
  LENTO_FINAL,
  LENTO_SALIDA,
  CIRCULO_R,
  PEGADORA_DIST,
  PERSEC_ENTRA,
  RODAR_ENTRA,
  T_INTRO,
  aMundo,
  adentro,
  cajaDelCirculo,
  mapeoDe,
  planBolillas,
  salidaDe,
  trayectoriaDe,
  type Datos,
  type Oleada,
  type Pant,
  type Pun,
  type Tiro,
} from "./bolillas-plan";
import { COLOR_DEL_VIDRIO } from "./bolillas-colores";
import { TEXTOS } from "./bolillas-textos";

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";

/** El contexto que arma el kit, con un azar sembrado y los textos del juego. */
function contexto(n: number, ganadores: number[], semilla = 7, idioma: "es" | "en" = "es"): Contexto {
  const rng = sembrar(semilla);
  return {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`),
    ganadores,
    ronda: RONDA,
    rng,
    idioma,
    txt: (clave, ...args) => {
      const v = (TEXTOS[idioma] as Record<string, string | ((...a: unknown[]) => string)>)[clave];
      return typeof v === "function" ? v(...args) : (v ?? clave);
    },
    azar: (etiqueta) => azarDe(RONDA, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}

const LISTAS = [2, 3, 8, 12, 13, 18, 60, 200];
const ganadoresDe = (n: number): number[] => [Math.min(n - 1, 3)];
const PANTALLAS: Pant[] = [
  { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 },
  { w: 1280, h: 720, k: 1, top: 82, bottom: 614 },
  { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 },
  // El mismo celular de la denuncia, acostado: el encuadre también se mira en landscape (S16).
  { w: 844, h: 390, k: 1, top: 40, bottom: 350 },
];

/** Un kit de mentira con lo que usan las tomas y el foco. */
const kitFalso = (p: Pant): Kit =>
  ({
    pantalla: () => ({ ...p, retrato: p.h > p.w * 1.1 }),
    cam: { toScreen: (x: number, y: number) => ({ x, y }) },
  }) as unknown as Kit;

/**
 * Cuándo arranca la toma del último turno: `PERSEC_ENTRA` antes de que la mano pegue, y con dos canicas en el círculo
 * (un solo tiro, que es el último), con la línea "¡Último tiro!".
 */
function desdeUltimoTurno(plan: ReturnType<typeof planBolillas>): number {
  const ultimo = plan.datos.tiros.at(-1) as Tiro;
  if (plan.datos.canicas.length === 2) return plan.guion.find((l) => l.texto === TEXTOS.es.ultimo)?.t ?? NaN;
  return ultimo.tMano - PERSEC_ENTRA;
}

/** La distancia de un punto al tramo `a`-`b`: la geometría que miran los choques. */
function distSeg(p: Pun, a: Pun, b: Pun): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - (a.x + f * dx), p.y - (a.y + f * dy));
}

const escalar = (v: Pun, k: number): Pun => ({ x: v.x * k, y: v.y * k });
const restar = (a: Pun, b: Pun): Pun => ({ x: a.x - b.x, y: a.y - b.y });
const modulo = (p: Pun): number => Math.hypot(p.x, p.y);
const HOLGURA = CANICA_R * 2 + 0.02;

/** Quién puede chocar a una canica que viaja de `a` a `b`: las adentro en ese segundo, menos ella misma, dónde están de verdad (una canica que ya tiró se movió de su siembra, S23). */
function adentroEn(d: Datos, t: number, menos?: number): { persona: number; p: Pun }[] {
  return adentro(d, t)
    .filter((i) => i !== menos)
    .map((i) => ({ persona: i, p: trayectoriaDe(d, d.canicas.indexOf(i), t).p }));
}

describe("Bolillas: el plan", () => {
  it("la misma ronda cuenta lo mismo: el plan es una función de la lista y la semilla", () => {
    for (const n of LISTAS) {
      const resumir = (): string => {
        const p = planBolillas(contexto(n, ganadoresDe(n)));
        return JSON.stringify({ d: p.duracion, a: p.arco, x: p.datos, g: p.guion.map((l) => [l.t, l.texto, l.prioridad, l.hecho]), r: p.respuestas(p.duracion / 2) });
      };
      expect(resumir(), `con ${n}`).toBe(resumir());
    }
  });

  it("otras semillas cuentan otras historias", () => {
    const arcos = new Set(Array.from({ length: 24 }, (_, s) => planBolillas(contexto(18, [3], s + 1)).arco));
    expect(arcos.size).toBeGreaterThan(1);
  });

  it("el juego no decide nada: quien gana sale dado, y su canica es la última que queda adentro", () => {
    for (const n of LISTAS) {
      for (const gs of [ganadoresDe(n), [0, Math.min(n - 1, 1)].filter((x) => x < n)]) {
        const { datos: d, duracion } = planBolillas(contexto(n, gs));
        expect(d.ganador).toBe(gs[0]);
        // Las canicas dentro del círculo: los premios, y nunca más que el cap del círculo.
        expect(d.canicas.length).toBeLessThanOrEqual(CANICAS_MAX);
        for (const g of gs) expect(d.canicas, `con ${n}`).toContain(g);
        // Todos los que no ganan salen una sola vez: por oleada (la tanda previa) o por un tiro en la troya.
        const afuera = Array.from({ length: n }, (_, i) => i).filter((i) => !gs.includes(i));
        const tiempos = afuera.map((i) => salidaDe(d, i));
        for (const i of afuera) {
          const s = salidaDe(d, i);
          expect(s, `con ${n}: quien sale salió de a una ola o de un tiro`).toBeLessThanOrEqual(duracion);
        }
        // Nadie está en dos oleadas, ni en una oleada y un tiro.
        const oleadaDe = new Map<number, number>();
        d.oleadas.forEach((o, wi) => {
          for (const i of o.gente) expect(oleadaDe.has(i), `con ${n}`).toBe(false);
          for (const i of o.gente) oleadaDe.set(i, wi);
        });
        for (const t of d.tiros) expect(oleadaDe.has(t.diana), `con ${n}: el tiro saca a quien ya cruzó`).toBe(false);
        const cruzados = [...oleadaDe.keys(), ...d.tiros.map((t) => t.diana)].sort((a, b) => a - b);
        expect(cruzados, `con ${n}`).toEqual(afuera);
        expect(tiempos.every((s) => s !== null && s !== undefined && s >= 0 && s <= duracion), `con ${n}`).toBe(true);
        // Quien gana no sale nunca, y al final solo quedan los premios adentro.
        for (const g of gs) expect(salidaDe(d, g)).toBeNull();
        expect(adentro(d, duracion).sort((a, b) => a - b), `con ${n}`).toEqual([...gs].sort((a, b) => a - b));
      }
    }
  });

  it.each([
    { n: 12, indices: [1, 12], validos: [1] },
    { n: 3, indices: [1, -1], validos: [1] },
    { n: 8, indices: [-1, 6, 1.5, 0, 8, 2], validos: [6, 0, 2] },
    { n: 8, indices: [6, 0, 6, 0], validos: [6, 0] },
    { n: 18, indices: [18, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], validos: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0] },
  ])("con $n personas solo siembra índices válidos y respeta su orden de premio", ({ n, indices, validos }) => {
    const { datos: d } = planBolillas(contexto(n, indices));
    expect(d.canicas).toHaveLength(Math.min(n, CANICAS_MAX));
    expect(d.ganadores).toEqual(validos);
    expect(d.ganador).toBe(validos[0]);
    expect(adentro(d, d.duracion)).toEqual([...validos].sort((a, b) => a - b));
  });

  it("sin índices válidos no inventa un ganador", () => {
    expect(() => planBolillas(contexto(3, [-1, 3]))).toThrow(RangeError);
    expect(() => planBolillas(contexto(3, []))).toThrow(RangeError);
  });

  it("con once premios queda un lugar para la rival y ningún premio sale en las oleadas ni en el último tiro", () => {
    const premios = Array.from({ length: 11 }, (_, i) => i);
    const { datos: d } = planBolillas(contexto(18, premios));
    expect(d.canicas).toHaveLength(CANICAS_MAX);
    expect(d.tiros).toHaveLength(1);
    expect(d.tiros[0]?.diana).toBe(d.rival);
    expect(adentro(d, d.duracion).sort((a, b) => a - b)).toEqual(premios);
  });

  it("si todos tienen premio no suma una rival ni cambia el orden, y el relator no cuenta una duda que no hay", () => {
    for (const idioma of ["es", "en"] as const) for (const n of [2, 11]) {
      const premios = Array.from({ length: n }, (_, i) => n - 1 - i), p = planBolillas(contexto(n, premios, 7, idioma)), d = p.datos;
      expect(d.ganadores).toEqual(premios);
      expect(d.canicas).toHaveLength(n);
      expect(d.tiros).toEqual([]);
      expect(d.oleadas).toEqual([]);
      // Nadie se va: ni último tiro, ni alguien que se queda afuera, ni «la última».
      const dicho = p.guion.map((l) => l.texto);
      for (const linea of ["troya", "ultimo", "orilla", "casi"] as const) expect(dicho, `con ${n}`).not.toContain(TEXTOS[idioma][linea]);
      expect(dicho).toContain(TEXTOS[idioma].todas);
      expect(p.guion.map((l) => l.hecho).filter(Boolean)).toEqual([]);
      for (let t = 0; t < p.duracion; t += 0.1) expect(p.respuestas(t).paso.tipo).toBe("empezo");
      expect(validarGuion(p.guion, p.duracion, { nino: true, nombres: contexto(n, premios).nombres }).problemas).toEqual([]);
    }
  });

  it("caben hasta once premios, también si son todos: el mismo tope del catálogo y del selector", () => {
    expect(() => planBolillas(contexto(12, Array.from({ length: 12 }, (_, i) => i)))).toThrow(RangeError);
    expect(() => planBolillas(contexto(11, Array.from({ length: 11 }, (_, i) => i)))).not.toThrow();
  });

  it.each([12, 13, 18])("el plan directo no recorta %i premios ni siembra una canica de más", (cantidad) => {
    const premios = Array.from({ length: cantidad }, (_, i) => 17 - i);
    expect(() => planBolillas(contexto(18, premios))).toThrow(RangeError);
  });

  it("los tiros sacan de a una, en orden sembrado, con la rival al final", () => {
    for (const n of LISTAS) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      const dianas = d.tiros.map((t) => t.diana);
      expect(new Set(dianas).size).toBe(dianas.length);
      for (const t of d.tiros) expect(d.ganadores, `con ${n}: el tiro saca a un premio`).not.toContain(t.diana);
      // Los tiros van un segundo o más aparte y en orden creciente.
      for (let i = 1; i < d.tiros.length; i++) expect((d.tiros[i]?.t ?? 0) - (d.tiros[i - 1]?.t ?? 0)).toBeGreaterThanOrEqual(1);
      // La rival de la historia sale en el último tiro de la troya (cuando su canica juega).
      if (d.rival >= 0 && d.canicas.includes(d.rival)) expect(dianas.at(-1)).toBe(d.rival);
    }
  });

  it("dura lo que un show: ni un parpadeo ni una eternidad", () => {
    for (const n of LISTAS) {
      const { duracion } = planBolillas(contexto(n, ganadoresDe(n)));
      expect(duracion).toBeGreaterThanOrEqual(10);
      expect(duracion).toBeLessThanOrEqual(40);
    }
  });

  it("los momentos de la cámara están en orden", () => {
    for (const n of LISTAS) expect(problemasDeMomentos(planBolillas(contexto(n, ganadoresDe(n)))), `con ${n}`).toEqual([]);
  });

  it("el guion no deja huecos de cuatro segundos, y cumple la regla del niño: six words, a name at most, no numbers", () => {
    for (const n of LISTAS) {
      const c = contexto(n, ganadoresDe(n));
      const p = planBolillas(c);
      const r = validarGuion(p.guion, p.duracion, { nino: true, nombres: c.nombres });
      expect(r.problemas, `con ${n}`).toEqual([]);
      expect(r.huecoMax, `con ${n}`).toBeLessThanOrEqual(4);
    }
  });
});

describe("Bolillas: la geometría de los choques", () => {
  it("cada tiro es la cadena de tres cuerpos y la golpeada cruza la tiza por delante (S21/S23)", () => {
    for (const n of LISTAS) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      for (const t of d.tiros) {
        // La mano larga de afuera y pega en MI canica, donde está de verdad cuando la toca.
        expect(modulo(t.desde), `la mano de ${t.tirador} larga afuera`).toBeGreaterThan(CIRCULO_R);
        const enChoque = trayectoriaDe(d, t.mio, t.tMano - 1e-6).p;
        expect(t.choque.x, `choque de ${t.tirador}`).toBeCloseTo(enChoque.x, 6);
        expect(t.choque.y, `choque de ${t.tirador}`).toBeCloseTo(enChoque.y, 6);
        // Mi canica rueda y golpea a la del enemigo donde ella está; el impacto es ese punto.
        const enEmpuje = trayectoriaDe(d, t.slot, t.t - 1e-6).p;
        expect(t.empuje.donde.x, `empuje de ${t.tirador} a ${t.diana}`).toBeCloseTo(enEmpuje.x, 6);
        expect(t.impacto.x).toBeCloseTo(t.empuje.donde.x, 9);
        expect(t.impacto.y).toBeCloseTo(t.empuje.donde.y, 9);
        // La salida sigue adelante sobre la línea del empuje y cruza la tiza de ese lado (S21): nunca vuelve.
        expect(t.salida.dir.x * t.empuje.dir.x + t.salida.dir.y * t.empuje.dir.y, `salida de ${t.diana} contra el empuje`).toBeGreaterThan(0.9);
        expect(modulo(t.salida.tiza)).toBeCloseTo(CIRCULO_R, 6);
        expect((t.salida.tiza.x - t.empuje.donde.x) * t.empuje.dir.x + (t.salida.tiza.y - t.empuje.donde.y) * t.empuje.dir.y).toBeGreaterThan(0);
        expect(t.salida.fuerza).toBeGreaterThan(0);
        expect(t.deflexion.dir.x * t.deflexion.dir.x + t.deflexion.dir.y * t.deflexion.dir.y).toBeCloseTo(1, 6);
      }
    }
  });

  it("ningún tramo de tiro roza a una canica que sigue adentro, y a quien gana nunca lo toca el juego", () => {
    const HOLGURA = CANICA_R * 2 + 0.02;
    for (const n of LISTAS) {
      for (let s = 1; s <= 6; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        for (const t of d.tiros) {
          const h = HOLGURA;
          // La mano entra y el empuje rueda: ninguno roza a quien sigue adentro (mi canica va en la cadena y la del
          // enemigo es la que sale, así que no cuentan).
          for (const c of adentroEn(d, t.tMano, t.diana).filter((x) => x.persona !== t.tirador)) {
            const deMano = distSeg(c.p, t.desde, t.choque);
            expect(deMano, `la mano del tiro de ${t.diana} a los ${t.t.toFixed(1)}: la canica de ${c.persona} queda a ${deMano.toFixed(3)}`).toBeGreaterThanOrEqual(h - 1e-9);
          }
          // El empuje y la salida buscan la holgura completa; cuando el círculo está lleno y la salida tiene que ir
          // adelante (S21), el plan se queda con el mejor aire: lo que garantiza siempre es no pisar a nadie.
          for (const c of adentroEn(d, t.t, t.diana).filter((x) => x.persona !== t.tirador)) {
            const deEmpuje = distSeg(c.p, t.choque, t.empuje.hasta);
            const deSalida = distSeg(c.p, t.empuje.donde, t.salida.tiza);
            expect(deEmpuje, `el empuje del tiro de ${t.diana}: la canica de ${c.persona} queda a ${deEmpuje.toFixed(3)}`).toBeGreaterThanOrEqual(CANICA_R * 2 - 1e-9);
            expect(deSalida, `salida de ${t.diana}: la canica de ${c.persona} queda a ${deSalida.toFixed(3)}`).toBeGreaterThanOrEqual(CANICA_R * 2 - 1e-9);
          }
        }
        // La deflectación tampoco termina sobre nadie: la mano rebota contra mi canica, que ya rueda, y se frena libre.
        for (const t of d.tiros) {
          for (const c of adentroEn(d, t.t, t.diana).filter((x) => x.persona !== t.tirador)) {
            expect(modulo(restar(c.p, t.deflexion.hasta)), `deflex del tiro de ${t.diana} contra ${c.persona}`).toBeGreaterThanOrEqual(CANICA_R * 2 - 1e-9);
          }
        }
      }
    }
  });

  it("el casi final: la canica que gana titila sobre la tiza y no cruza nunca", () => {
    for (const n of LISTAS) {
      for (let s = 1; s <= 6; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        expect(modulo(d.casi.titila), `con ${n}`).toBeLessThanOrEqual(CIRCULO_R - CANICA_R * 1.05 + 1e-9);
        // La ganadora titila SOBRE la tiza, no a mitad de camino (T16): su centro queda a TITILA_R del centro.
        expect(modulo(d.casi.titila), `con ${n}: el casi llega al aro`).toBeCloseTo(CIRCULO_R - CANICA_R * 1.1, 6);
        const slotG = d.canicas.indexOf(d.ganador);
        // El casi arranca donde quedó la ganadora después de empujar a la rival; con el golpe queda en la orilla, adentro.
        const inicio = trayectoriaDe(d, slotG, d.casi.t);
        expect(inicio.p.x, `con ${n}: el casi arranca donde quedó la ganadora`).toBeCloseTo(d.casi.desde.x, 6);
        const fin = trayectoriaDe(d, slotG, d.duracion);
        expect(fin.p.x).toBeCloseTo(d.casi.titila.x, 9);
        expect(fin.p.y).toBeCloseTo(d.casi.titila.y, 9);
        // En todo el tramo, la canica que gana queda adentro del círculo.
        for (let t = d.casi.t; t <= d.duracion + 0.01; t += 0.05) {
          const q = trayectoriaDe(d, slotG, t).p;
          expect(modulo(q)).toBeLessThanOrEqual(CIRCULO_R + 1e-9);
        }
      }
    }
  });

  it("la canica golpeada vuela desde su lugar hasta la tiza y después queda afuera", () => {
    for (const n of LISTAS) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      const t = d.tiros[Math.floor(d.tiros.length / 2)];
      if (!t) continue;
      const antes = trayectoriaDe(d, t.slot, t.t - 0.01);
      expect(antes.p.x).toBeCloseTo(t.empuje.donde.x, 6);
      const medio = trayectoriaDe(d, t.slot, t.t + (t.salida.vuelo / 2));
      // Sale adelante sobre el rumbo del empuje: se aleja del punto del golpe, nunca vuelve hacia la mano.
      const avance = (medio.p.x - t.empuje.donde.x) * t.salida.dir.x + (medio.p.y - t.empuje.donde.y) * t.salida.dir.y;
      expect(avance).toBeGreaterThan(0);
      expect(modulo(medio.p)).toBeLessThanOrEqual(CIRCULO_R + 1e-9);
      const despues = trayectoriaDe(d, t.slot, t.t + t.salida.vuelo + 5);
      expect(modulo(despues.p)).toBeCloseTo(modulo(t.salida.tiza), 6);
      expect(antes.p.x).not.toBeCloseTo(despues.p.x, 6);
    }
  });
});

describe("Bolillas: la cadena del turno (S23)", () => {
  it("el que tira está adentro, no se saca a sí mismo, y los turnos rotan", () => {
    for (const n of LISTAS) {
      for (let s = 1; s <= 6; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        for (const t of d.tiros) {
          expect(adentro(d, t.t), `con ${n} semilla ${s}: tira ${t.tirador}`).toContain(t.tirador);
          expect(t.tirador, `con ${n}: nadie se saca a sí mismo`).not.toBe(t.diana);
          expect(t.mio, `con ${n}: la canica que empuja es la mía`).toBe(d.canicas.indexOf(t.tirador));
          expect(t.mio).not.toBe(t.slot);
          expect(t.tMano).toBeGreaterThan(0);
          expect(t.tMano).toBeLessThan(t.t);
        }
        // Los turnos rotan (S23): nadie tira dos veces seguidas, salvo el cierre (lo tira quien gana) y el caso en
        // que ningún otro puede empujar sin pisar una canica: ahí manda el empuje limpio, y a lo sumo pasa una vez.
        const repetidos = d.tiros.filter((t, i) => i > 0 && i < d.tiros.length - 1 && t.tirador === d.tiros[i - 1]?.tirador);
        expect(repetidos.length, `con ${n}: los turnos dejan de rotar`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("el último turno lo tira quien gana y saca a la rival; el casi arranca donde quedó su canica", () => {
    for (const n of LISTAS) {
      for (let s = 1; s <= 6; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        const ultimo = d.tiros.at(-1);
        expect(ultimo, `con ${n}`).toBeDefined();
        if (!ultimo) continue;
        expect(ultimo.tirador, `con ${n} semilla ${s}: el cierre lo tira quien gana`).toBe(d.ganador);
        expect(ultimo.mio).toBe(d.canicas.indexOf(d.ganador));
        expect(ultimo.diana).toBe(d.rival);
        // Su canica quedó adentro, empujada, y el casi sigue desde ahí.
        expect(modulo(ultimo.empuje.hasta) + CANICA_R).toBeLessThanOrEqual(CIRCULO_R + 1e-9);
        expect(d.casi.desde.x).toBeCloseTo(ultimo.empuje.hasta.x, 6);
        expect(d.casi.desde.y).toBeCloseTo(ultimo.empuje.hasta.y, 6);
        // En el choque está justo detrás de la rival, y desde ahí sigue rodando hacia la tiza (el casi arranca con el choque).
        const fin = trayectoriaDe(d, d.casi.slot, ultimo.t);
        expect(fin.p.x).toBeCloseTo(ultimo.empuje.hasta.x, 6);
        expect(d.casi.t).toBe(ultimo.t);
      }
    }
  });

  it("mi canica se frena adentro y a dos radios del enemigo (nunca se va con él)", () => {
    for (const n of LISTAS) {
      for (let s = 1; s <= 6; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        for (const t of d.tiros) {
          expect(modulo(t.empuje.hasta) + CANICA_R, `con ${n}: mi canica se queda adentro`).toBeLessThanOrEqual(CIRCULO_R + 1e-9);
          const separacion = modulo(restar(t.empuje.donde, t.empuje.hasta));
          expect(separacion, `con ${n}: mi canica no pisa a la del enemigo`).toBeGreaterThanOrEqual(CANICA_R * 2 - 1e-9);
          expect(t.empuje.vuelo).toBeGreaterThan(0);
          expect(t.empuje.vuelo).toBeLessThanOrEqual(t.t - t.tMano + 1e-9);
          // El rumbo del empuje apunta a la canica del enemigo desde la mía.
          const alEnemigo = restar(t.empuje.donde, t.choque);
          const largo = modulo(alEnemigo) || 1;
          // Apunta al enemigo: se abre apenas para no rozar a nadie, nunca más de lo que deja ver la cadena.
          expect((alEnemigo.x * t.empuje.dir.x + alEnemigo.y * t.empuje.dir.y) / largo, `con ${n}: el empuje apunta al enemigo`).toBeGreaterThan(0.9);
        }
      }
    }
  });

  it("quien tira dos veces arranca el segundo empuje donde quedó el primero", () => {
    let visto = 0;
    for (const n of LISTAS) {
      for (let s = 1; s <= 6; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        for (let i = 0; i < d.tiros.length; i++) {
          const t = d.tiros[i] as Tiro;
          const previo = d.tiros.slice(0, i).filter((x) => x.tirador === t.tirador).at(-1);
          if (!previo) continue;
          visto++;
          expect(t.choque.x, `con ${n} semilla ${s}: ${t.tirador} tira desde donde quedó`).toBeCloseTo(previo.empuje.hasta.x, 6);
          expect(t.choque.y).toBeCloseTo(previo.empuje.hasta.y, 6);
        }
      }
    }
    expect(visto, "hay listas donde alguien tira dos veces").toBeGreaterThan(0);
  });
});

describe("Bolillas: el círculo y las tandas", () => {
  it("las canicas siembran adentro del círculo, separadas entre sí y lejos de la tiza", () => {
    for (const n of LISTAS) {
      for (let s = 1; s <= 6; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        const sep = CANICA_R * 2 + 0.1;
        for (const pos of d.posiciones) {
          expect(modulo(pos), `con ${n} semilla ${s}`).toBeLessThanOrEqual(CIRCULO_R - CANICA_R * 1.05 + 1e-9);
          expect(modulo(pos)).toBeGreaterThan(0);
        }
        for (let i = 0; i < d.posiciones.length; i++) {
          for (let j = i + 1; j < d.posiciones.length; j++) {
            expect(modulo(restar(d.posiciones[i] as Pun, d.posiciones[j] as Pun)), `canicas ${i} y ${j} con ${n}`).toBeGreaterThan(sep - 0.06);
          }
        }
      }
    }
  });

  it("con pocas personas todas juegan la troya; con muchas hay una tanda previa que deja el círculo completo", () => {
    for (const n of [2, 3, 12]) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      expect(d.oleadas, `con ${n}`).toHaveLength(0);
      expect(d.canicas.length).toBe(n);
    }
    for (const n of LISTAS.filter((x) => x > CANICAS_MAX)) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      expect(d.oleadas.length, `con ${n}`).toBeGreaterThanOrEqual(1);
      expect(d.oleadas.length).toBeLessThanOrEqual(3);
      expect(d.canicas.length).toBe(CANICAS_MAX);
      // Las oleadas cruzan a todos los que no juegan la troya, y ninguna canica del círculo se cruzó.
      const cruzados = d.oleadas.flatMap((o) => o.gente);
      expect(new Set(cruzados).size).toBe(cruzados.length);
      for (const i of d.canicas) expect(cruzados, `con ${n}`).not.toContain(i);
      for (let i = 1; i < d.oleadas.length; i++) expect((d.oleadas[i]?.t ?? 0) - (d.oleadas[i - 1]?.t ?? 0)).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("Bolillas: para las escenas", () => {
  it("mapear la tierra deja el círculo entero dentro de la franja libre, en todas las pantallas", () => {
    for (const pant of PANTALLAS) {
      const m = mapeoDe(pant);
      const c = aMundo(m, { x: 0, y: 0 });
      expect(c.x).toBeGreaterThan(0);
      expect(c.x).toBeLessThan(pant.w);
      expect(c.y).toBeGreaterThan(pant.top);
      expect(c.y).toBeLessThan(pant.bottom);
      expect(m.e * CIRCULO_R).toBeLessThan(Math.min(pant.w / 2, (pant.bottom - pant.top) / 2));
    }
  });

  it("el encuadre de cerca (S16): el círculo mide más que antes y sigue entrando entero, también en landscape", () => {
    for (const p of PANTALLAS) {
      const zona = p.bottom - p.top;
      // El encuadre de antes: la cuenta vieja de `mapeoDe`, para exigir que el nuevo se vea más cerca.
      const antes = Math.min(p.w * 0.42, zona * 0.44);
      const m = mapeoDe(p);
      expect(m.e, `más cerca en ${p.w}x${p.h}`).toBeGreaterThan(antes);
      // Sigue inscripto en la franja libre, con aire: la tiza no toca ningún borde.
      expect(m.cx - m.e, `borde izquierdo en ${p.w}x${p.h}`).toBeGreaterThanOrEqual(4);
      expect(m.cx + m.e, `borde derecho en ${p.w}x${p.h}`).toBeLessThanOrEqual(p.w - 4);
      expect(m.cy - m.e, `borde de arriba en ${p.w}x${p.h}`).toBeGreaterThanOrEqual(p.top + 4);
      expect(m.cy + m.e, `borde de abajo en ${p.w}x${p.h}`).toBeLessThanOrEqual(p.bottom - 4);
    }
  });

  it("la mano de la pegadora queda fuera del círculo y el tiro viaja más de lo que mide el radio", () => {
    expect(PEGADORA_DIST).toBeGreaterThan(CIRCULO_R + 0.1);
    for (const n of LISTAS) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      for (const t of d.tiros) {
        const largo = modulo(restar(t.salida.tiza, t.impacto));
        expect(largo, `con ${n}`).toBeGreaterThan(0);
        expect(t.salida.vuelo).toBeGreaterThan(0);
      }
    }
  });
});

describe("Bolillas: la regla del niño", () => {
  it("un solo sentido de avance, y es uno de los que existen", () => {
    for (const n of LISTAS) expect(DIRECCIONES).toContain(planBolillas(contexto(n, ganadoresDe(n))).sentido);
  });

  it("el marcador es el único contador: arranca en todos, baja con las oleadas y con cada canica, y llega a 1", () => {
    for (const n of LISTAS) {
      const p = planBolillas(contexto(n, ganadoresDe(n)));
      const pasoMax = Math.max(1, ...p.datos.oleadas.map((o) => o.gente.length));
      expect(problemasDeMarcador(p.marcador, { duracion: p.duracion, total: n, pasoMax }), `con ${n}`).toEqual([]);
      if (n <= CANICAS_MAX) expect(pasoMax).toBe(1);
    }
  });

  it("las respuestas dicen quién va adelante, hacia dónde, cuánto falta y qué pasó, en todo cuadro", () => {
    for (const n of LISTAS) {
      for (const gs of [ganadoresDe(n), [0, Math.min(n - 1, 1)].filter((x) => x < n)]) {
        const p = planBolillas(contexto(n, gs));
        expect(problemasDeRespuestas(p, { n, ganadores: gs, paso: 0.05 }), `con ${n}`).toEqual([]);
        // El casi es un hecho cuando la canica que gana llega a la tiza (con su línea del relator).
        if (!p.datos.tiros.length) continue;
        const r = p.respuestas(p.datos.casi.t + 1.9);
        expect(r.paso, `con ${n}`).toMatchObject({ tipo: "casi", quien: p.datos.casi.ganador });
        if (gs.length === 1) expect(p.datos.casi.ganador).toBe(p.datos.ganador);
      }
    }
  });

  it("con varios premios el contador se queda en cuántos ganan: nadie que gana se cuenta como salido", () => {
    for (const [n, premios] of [[12, 3], [12, 11], [18, 3], [200, 5]] as const) {
      const p = planBolillas(contexto(n, Array.from({ length: premios }, (_, i) => i * 1)));
      let previo = p.marcador(0);
      expect(previo).toBe(n);
      for (let t = 0; t <= p.duracion + 2; t += 0.05) {
        expect(p.marcador(t)).toBeLessThanOrEqual(previo);
        previo = p.marcador(t);
      }
      expect(p.marcador(p.duracion - 0.1), `con ${n} y ${premios}`).toBe(premios);
      expect(p.marcador(p.duracion + 2), `con ${n} y ${premios}`).toBe(premios);
      expect(p.quedanAlFinal).toBe(premios);
    }
  });

  it("en el último tiro la meta se achica al pedazo donde pasa todo, con las dos canicas y los dos puntos de la tiza adentro", () => {
    for (const pant of PANTALLAS) {
      const p = planBolillas(contexto(8, [3]));
      const u = p.datos.tiros.at(-1) as Tiro;
      const m = p.momentos.meta?.(kitFalso(pant), u.t);
      const cc = cajaDelCirculo(pant);
      expect(m?.w ?? 0).toBeLessThanOrEqual(cc.w + 1e-6);
      for (const q of [u.choque, u.empuje.donde, u.salida.tiza]) {
        const w = aMundo(mapeoDe(pant), q);
        expect(w.x).toBeGreaterThanOrEqual((m?.x ?? 1e9) - 1e-6);
        expect(w.x).toBeLessThanOrEqual((m?.x ?? 0) + (m?.w ?? 0) + 1e-6);
        expect(w.y).toBeGreaterThanOrEqual((m?.y ?? 1e9) - 1e-6);
        expect(w.y).toBeLessThanOrEqual((m?.y ?? 0) + (m?.h ?? 0) + 1e-6);
      }
      // Antes del último turno, el círculo entero.
      expect(p.momentos.meta?.(kitFalso(pant), u.tMano - 1)).toEqual(cc);
    }
  });

  it("la meta (el círculo de tiza) cae dentro de la pantalla en todas las pantallas", () => {
    for (const n of LISTAS) {
      const p = planBolillas(contexto(n, ganadoresDe(n)));
      for (const pant of PANTALLAS) {
        for (const t of [0, p.duracion / 2, p.duracion - 0.01]) {
          const m = p.momentos.meta?.(kitFalso(pant), t);
          expect(m, `con ${n}`).toBeTruthy();
          if (m) {
            expect(m.x).toBeGreaterThanOrEqual(-1);
            expect(m.x + m.w).toBeLessThanOrEqual(pant.w + 1);
            expect(m.y).toBeGreaterThanOrEqual(pant.top - 1);
            expect(m.y + m.h).toBeLessThanOrEqual(pant.bottom + 1);
          }
        }
      }
    }
  });
});

describe("Bolillas: los textos", () => {
  it("están en español y en inglés, con las mismas claves y del mismo tipo", () => {
    const es = Object.keys(TEXTOS.es).sort();
    expect(Object.keys(TEXTOS.en).sort()).toEqual(es);
    for (const clave of es) {
      const a = (TEXTOS.es as Record<string, unknown>)[clave];
      const b = (TEXTOS.en as Record<string, unknown>)[clave];
      expect(typeof a).toBe(typeof b);
    }
  });

  it("ninguna frase queda vacía ni rompe la regla del niño en ninguno de los dos idiomas", () => {
    for (const idioma of ["es", "en"] as const) {
      const c = contexto(18, [3], 7, idioma);
      const p = planBolillas(c);
      expect(validarGuion(p.guion, p.duracion, { nino: true, nombres: c.nombres }).problemas, idioma).toEqual([]);
    }
  });
});

describe("Bolillas: la toma del último turno", () => {
  it("encuadra a las dos canicas que quedan, la que tira y la rival, y la tensión llega con el choque", () => {
    for (const n of LISTAS) {
      const plan = planBolillas(contexto(n, ganadoresDe(n)));
      const d = plan.datos;
      const ultimo = d.tiros.at(-1);
      if (!ultimo) continue;
      const tomas = plan.momentos.tomas ?? [];
      const ultimaToma = tomas.at(-1);
      expect(ultimaToma?.desde, `con ${n}`).toBeCloseTo(desdeUltimoTurno(plan), 9);
      expect(plan.momentos.tension.desde, `con ${n}`).toBe(ultimo.t);
      // La caja de la toma lleva a las dos canicas mientras la rival se ve: nunca la de quien gana sola antes del choque.
      const pant = PANTALLAS[1] as Pant;
      const m = mapeoDe(pant);
      for (const tt of [(ultimaToma?.desde ?? 0) + 0.05, ultimo.tMano - 0.2, ultimo.tMano + 0.1, ultimo.t - 0.05]) {
        const toma = ultimaToma?.toma(kitFalso(pant), tt);
        const caja = toma && "caja" in toma ? toma.caja : null;
        expect(caja, `con ${n}`).not.toBeNull();
        if (!caja) continue;
        for (const slot of [ultimo.mio, ultimo.slot]) {
          const w = aMundo(m, trayectoriaDe(d, slot, tt).p);
          expect(w.x >= caja.x && w.x <= caja.x + caja.w && w.y >= caja.y && w.y <= caja.y + caja.h, `con ${n} a los ${tt.toFixed(2)}`).toBe(true);
        }
      }
    }
  });
});

describe("Bolillas: la cámara quieta de la troya (S29)", () => {
  it("la troya no cambia de toma con cada tiro: solo el último turno mueve la cámara", () => {
    for (const n of LISTAS) {
      const plan = planBolillas(contexto(n, ganadoresDe(n)));
      const ultimo = plan.datos.tiros.at(-1);
      const arranque = n <= CANICAS_MAX ? T_INTRO : plan.datos.tGrilla;
      expect((plan.momentos.tomas ?? []).map((toma) => toma.desde), `con ${n}`).toEqual([arranque, ultimo ? desdeUltimoTurno(plan) : plan.datos.tTroya]);
    }
  });
});

describe("Bolillas: con dos personas la pantalla no se queda quieta antes del tiro (13 de diciembre de 2026)", () => {
  /** Lo más que el show estira el reloj del juego (`MAX_STRETCH` en `src/state.ts`): con dos personas siempre llega ahí. */
  const ESTIRA_TOPE = 2.2;

  it("el único tiro es el último: su toma arranca con la línea del último tiro, y con más canicas como siempre", () => {
    for (let semilla = 1; semilla <= 24; semilla++) {
      const plan = planBolillas(contexto(2, [semilla % 2], semilla));
      const ultimo = plan.datos.tiros.at(-1) as Tiro;
      expect(plan.datos.tiros, `semilla ${semilla}`).toHaveLength(1);
      const linea = plan.guion.find((l) => l.texto === TEXTOS.es.ultimo);
      expect((plan.momentos.tomas ?? []).at(-1)?.desde, `semilla ${semilla}`).toBe(linea?.t);
      // La línea va apenas termina la presentación, y antes de que la mano entre a tirar.
      expect(linea?.t ?? Infinity, `semilla ${semilla}`).toBeCloseTo(plan.datos.tTroya + 0.05, 9);
      expect(linea?.t ?? Infinity, `semilla ${semilla}`).toBeLessThan(ultimo.tMano - PERSEC_ENTRA);
    }
    // Un solo tiro con las de premio adentro: la toma espera a la mano, como con más tiros. Adelantarla con la línea
    // señalaba un segundo antes cuál era la del primer premio (revisión del 13 de diciembre de 2026).
    for (const [n, gs] of [[3, [0, 2]], [6, [0, 1, 2, 3, 4]], [13, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]] as const) {
      const plan = planBolillas(contexto(n, [...gs]));
      const ultimo = plan.datos.tiros.at(-1) as Tiro;
      expect(plan.datos.tiros, `con ${n}`).toHaveLength(1);
      expect((plan.momentos.tomas ?? []).at(-1)?.desde, `con ${n}`).toBeCloseTo(ultimo.tMano - PERSEC_ENTRA, 9);
    }
    for (const n of [3, 8, 18]) {
      const plan = planBolillas(contexto(n, ganadoresDe(n)));
      const ultimo = plan.datos.tiros.at(-1) as Tiro;
      expect((plan.momentos.tomas ?? []).at(-1)?.desde, `con ${n}`).toBeCloseTo(ultimo.tMano - PERSEC_ENTRA, 9);
    }
  });

  it("de que llega la segunda canica a que la cámara se mueve pasa menos de lo que pide audit-rigor, con el reloj estirado al tope", () => {
    // `audit-rigor` pide que la pantalla no quede quieta más de 4 s. Hasta el 13 de diciembre de 2026 la toma esperaba a
    // la mano del único tiro, y entre la presentación y la mano no se mueve nada que se vea desde el fondo: 1,96 s del
    // plan (4,3 s del show) con las entradas repartidas, y 2,86 s (6,3 s) sin repartir. Una canica que rueda sola casi no
    // cambia la pantalla vista desde el fondo; la cámara sí.
    for (let semilla = 1; semilla <= 24; semilla++) {
      const plan = planBolillas(contexto(2, [semilla % 2], semilla));
      const llega = Math.max(...plan.datos.entradas.map((e) => e.t)) + RODAR_ENTRA;
      const toma = (plan.momentos.tomas ?? []).at(-1)?.desde ?? Infinity;
      expect((toma - llega) * ESTIRA_TOPE, `semilla ${semilla}`).toBeLessThan(3.4);
    }
  });
});

describe("Bolillas: el cierre", () => {
  it("el último tiro estira su rodado y su salida (cámara lenta, S31), y el casi arranca con el choque", () => {
    for (const n of LISTAS) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      const ultimo = d.tiros.at(-1);
      if (!ultimo) continue;
      // El rodado del cierre es el de siempre (entre 0.16 y 0.46 s), estirado por la cámara lenta.
      const normal = ultimo.empuje.vuelo / LENTO_FINAL;
      expect(normal, `con ${n}: el rodado sin la lentitud`).toBeGreaterThanOrEqual(0.16 - 1e-9);
      expect(normal, `con ${n}: el rodado sin la lentitud`).toBeLessThanOrEqual(0.46 + 1e-9);
      // La salida del enemigo, igual: la geometría del plan dividida por la fuerza y multiplicada por la lentitud.
      const largo = modulo(restar(ultimo.salida.tiza, ultimo.empuje.donde));
      expect(ultimo.salida.vuelo, `con ${n}: la salida estirada`).toBeCloseTo(Math.min(3, (largo / ultimo.salida.fuerza) * LENTO_SALIDA), 6);
      // El casi arranca con el choque y el golpe cae 3,4 s después, con la rival ya del otro lado de la tiza.
      expect(d.casi.t).toBe(ultimo.t);
      expect(d.duracion - ultimo.t).toBeCloseTo(3.4, 9);
      expect(ultimo.t + ultimo.salida.vuelo, `con ${n}: la rival cruza antes del golpe`).toBeLessThan(d.duracion);
    }
  });

  it("el contador baja cuando la canica cruza la tiza, no con el choque: en el cierre, la duda dura hasta que la rival cruza", () => {
    for (const n of [2, 8, 12, 18]) {
      const p = planBolillas(contexto(n, ganadoresDe(n)));
      const ultimo = p.datos.tiros.at(-1) as Tiro;
      const cruza = ultimo.t + ultimo.salida.vuelo;
      expect(p.marcador(cruza - 0.02), `con ${n}`).toBe(2);
      expect(p.marcador(cruza + 0.02), `con ${n}`).toBe(1);
    }
  });

  it("la canica que gana y la rival van a la vez hacia la tiza y nunca se encimen", () => {
    for (const n of LISTAS) {
      for (let s = 1; s <= 8; s++) {
        const { datos: d } = planBolillas(contexto(n, ganadoresDe(n), s));
        const ultimo = d.tiros.at(-1);
        if (!ultimo) continue;
        for (let t = ultimo.t; t <= Math.min(d.duracion, ultimo.t + ultimo.salida.vuelo + 0.4); t += 1 / 60) {
          const w = trayectoriaDe(d, d.casi.slot, t).p;
          const r = trayectoriaDe(d, ultimo.slot, t).p;
          expect(modulo(restar(w, r)), `con ${n}, semilla ${s}, a los ${t.toFixed(2)}`).toBeGreaterThanOrEqual(CANICA_R * 2 - 1e-6);
        }
      }
    }
  });

  it("el último tiro lo anuncia el relator, sin decir a quién, y antes de que la mano tire", () => {
    for (const n of LISTAS) {
      const p = planBolillas(contexto(n, ganadoresDe(n)));
      const ultimo = p.datos.tiros.at(-1) as Tiro;
      const linea = p.guion.find((l) => l.texto === TEXTOS.es.ultimo);
      expect(linea, `con ${n}`).toBeDefined();
      expect(linea?.t ?? Infinity, `con ${n}`).toBeLessThan(ultimo.tMano);
      // Nada nombra a quien gana antes del último turno: el momento decisivo es la mano del último tiro.
      expect(p.decisivo ?? 0, `con ${n}`).toBeLessThanOrEqual(ultimo.tMano - PERSEC_ENTRA);
      expect(p.decisivo ?? 0, `con ${n}`).toBeGreaterThan((p.datos.tiros.at(-2)?.t ?? p.datos.tTroya) - 0.31);
    }
  });

  it("el relator nombra a quien pinta y a nadie desde el último choque", () => {
    for (const idioma of ["es", "en"] as const) for (const [n, premios] of [[2, [0]], [8, [3]], [12, [0, 1, 2]], [60, [5]]] as const) {
      const ctx = contexto(n, [...premios], 5, idioma), p = planBolillas(ctx), d = p.datos, dichas = p.guion.map((l) => [l.t, String(l.texto ?? "")] as const);
      d.tiros.forEach((x, k) => {
        const dice = dichas.find(([t, linea]) => t === x.t && linea)?.[1] ?? "";
        if (k === d.tiros.length - 1) return expect(dice).toBe(TEXTOS[idioma].orilla);
        expect(dice).toContain(ctx.nombres[x.diana]);
        if (k % 3 === 0) expect(dice).toContain(COLOR_DEL_VIDRIO[idioma][x.slot]);
      });
      const ultimo = d.tiros.at(-1)?.t ?? 0;
      for (const [t, linea] of dichas) if (t >= ultimo) for (const nombre of ctx.nombres) expect(linea).not.toContain(nombre);
      // Uno o varios, el final se dice igual: nada cuenta que alguien se queda.
      expect(dichas.map(([, linea]) => linea)).toContain(TEXTOS[idioma].ultima);
    }
  });
});

describe("Bolillas: con varios premios (22 de diciembre de 2026)", () => {
  /**
   * La hora de cada cosa con un ganador, copiada del plan que tenía Bolillas antes de contar esta historia y varios premios: la
   * historia va adentro de esos tiempos y no corre ninguno.
   */
  it.each([
    [2, { oleadas: [], troya: 3.2, primero: 6.6, ultimo: 6.6, casi: 6.6, golpe: 10 }],
    [12, { oleadas: [], troya: 3.2, primero: 5.2, ultimo: 22.6, casi: 22.6, golpe: 26 }],
    [18, { oleadas: [3.2], troya: 6.9, primero: 8.9, ultimo: 26.3, casi: 26.3, golpe: 29.7 }],
    [60, { oleadas: [3.2, 6], troya: 9.7, primero: 11.7, ultimo: 29.1, casi: 29.1, golpe: 32.5 }],
    [200, { oleadas: [3.2, 6, 8.8], troya: 12.5, primero: 14.5, ultimo: 31.9, casi: 31.9, golpe: 35.3 }],
  ] as const)("con uno y %i personas, cada cosa pasa en el segundo de antes", (n, horas) => {
    for (let s = 1; s <= 12; s++) {
      const { datos: d, duracion } = planBolillas(contexto(n, [s % n], s)), r = (x: number | undefined): number => Math.round((x ?? NaN) * 1e6) / 1e6;
      expect({ oleadas: d.oleadas.map((o) => r(o.t)), troya: r(d.tTroya), primero: r(d.tiros[0]?.t), ultimo: r(d.tiros.at(-1)?.t), casi: r(d.casi.t), golpe: r(duracion) }, `semilla ${s}`).toEqual(horas);
    }
  });

  // Quién sale, en qué orden y por dónde: un resumen del mismo plan de antes, para que un cambio de presentación no mueva la ronda.
  it("con uno, la ronda entera no cambia sin que se note acá", () => {
    const h = createHash("sha256"), corto = (_: string, v: unknown): unknown => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v);
    for (const n of [2, 3, 8, 12, 13, 60]) for (let s = 1; s <= 12; s++) h.update(JSON.stringify(planBolillas(contexto(n, [s % n], s)).datos, corto));
    expect(h.digest("hex")).toBe("5ff848a2baf5c926bfb6a93fda682a42f1cddd63850924d538247766f4dad322");
  });

  it("el último turno no es siempre del primer premio, y la canica que titila es la de quien tiró", () => {
    for (const premios of [2, 3, 5]) {
      let delPrimero = 0;
      for (let s = 1; s <= 60; s++) {
        const d = planBolillas(contexto(12, Array.from({ length: premios }, (_, i) => (s + i * 2) % 12), s)).datos, u = d.tiros.at(-1) as Tiro;
        expect(d.ganadores).toContain(u.tirador);
        expect(d.casi).toMatchObject({ ganador: u.tirador, slot: u.mio });
        if (u.tirador === d.ganador) delPrimero++;
      }
      expect(delPrimero, `con ${premios} premios`).toBeGreaterThan(60 / premios / 3);
      expect(delPrimero, `con ${premios} premios`).toBeLessThan(60 / premios + 22);
    }
  });

  it("la última que sale cruza antes del golpe", () => {
    for (const [n, premios] of [[3, 2], [8, 3], [12, 5], [12, 11], [60, 2]] as const) for (let s = 1; s <= 80; s++) {
      const d = planBolillas(contexto(n, Array.from({ length: premios }, (_, i) => (s + i) % n), s)).datos, u = d.tiros.at(-1) as Tiro;
      expect(u.t + u.salida.vuelo).toBeLessThan(d.duracion - 0.39);
    }
    // Con un premio también: en una de cada mil rondas la rival salía tan despacio que cruzaba con el cartel ya puesto.
    const lentas: Record<number, number[]> = { 5: [1352, 1590], 8: [351, 779], 12: [1499, 2623] };
    for (const [n, semillas] of Object.entries(lentas)) for (const s of [...semillas, ...Array.from({ length: 60 }, (_, i) => i + 1)]) {
      const d = planBolillas(contexto(Number(n), [s % Number(n)], s)).datos, u = d.tiros.at(-1) as Tiro;
      expect(u.t + u.salida.vuelo, `con ${n}, semilla ${s}`).toBeLessThan(d.duracion - 0.39);
    }
  });

  it("los golpes son los de todos los juegos, y con varios premios no se alarga", () => {
    for (const [n, premios] of [[12, 2], [12, 3], [60, 8]] as const) {
      const p = planBolillas(contexto(n, Array.from({ length: premios }, (_, i) => i))), uno = planBolillas(contexto(n, [0]));
      expect(p.duracion).toBeLessThan(uno.duracion);
      expect(p.alCoronar).toMatchObject({ golpeEn: golpesDePremios(premios, n).golpeEn, renglonesJuntos: true });
      expect(uno.alCoronar?.golpeEn).toBeUndefined();
    }
  });
});

describe("Bolillas: la siembra a la vista", () => {
  it("cada canica entra rodando desde afuera de la tiza hasta su lugar, de la más adentro a la más afuera, antes del primer tiro", () => {
    for (const n of LISTAS) {
      const { datos: d } = planBolillas(contexto(n, ganadoresDe(n)));
      expect(d.entradas).toHaveLength(d.canicas.length);
      d.entradas.forEach((en, slot) => {
        expect(modulo(en.desde), `con ${n}`).toBeGreaterThan(CIRCULO_R);
        const lugar = d.posiciones[slot] as Pun;
        const llegada = trayectoriaDe(d, slot, en.t + RODAR_ENTRA).p;
        expect(llegada.x).toBeCloseTo(lugar.x, 9);
        expect(llegada.y).toBeCloseTo(lugar.y, 9);
        if (slot > 0) expect(en.t, `con ${n}`).toBeGreaterThanOrEqual((d.entradas[slot - 1] as { t: number }).t);
        expect(en.t + RODAR_ENTRA, `con ${n}`).toBeLessThanOrEqual(d.tTroya + 1e-9);
      });
    }
  });
});

describe("Bolillas: con varios premios la cámara no separa a la del primero antes del golpe (13 de diciembre de 2026)", () => {
  /** Si el punto del mundo cae adentro de la caja. */
  const adentroDeCaja = (w: Pun, c: { x: number; y: number; w: number; h: number }): boolean =>
    w.x >= c.x - 1e-6 && w.x <= c.x + c.w + 1e-6 && w.y >= c.y - 1e-6 && w.y <= c.y + c.h + 1e-6;

  it("la toma del último turno y la de la tensión encuadran a todas las canicas de premio, y la meta no señala a ninguna", () => {
    const pant = PANTALLAS[1] as Pant;
    const m = mapeoDe(pant);
    for (const [n, gs] of [[3, [0, 2]], [8, [3, 0, 5]], [12, [0, 5]], [12, [0, 1, 2, 3, 4, 5, 6, 7]], [60, [4, 9, 30]], [200, [1, 50, 99]]] as const) {
      for (let semilla = 1; semilla <= 6; semilla++) {
        const plan = planBolillas(contexto(n, [...gs], semilla));
        const d = plan.datos;
        const ultimo = d.tiros.at(-1) as Tiro;
        const tomaUltimo = (plan.momentos.tomas ?? []).at(-1);
        const premios = gs.map((g) => d.canicas.indexOf(g));
        for (const [toma, tt] of [
          [tomaUltimo?.toma, ultimo.tMano - 0.1],
          [plan.momentos.tension.toma, ultimo.t + 0.2],
          [plan.momentos.tension.toma, d.duracion - 0.1],
        ] as const) {
          const caja = toma?.(kitFalso(pant), tt);
          const c = caja && "caja" in caja ? caja.caja : null;
          expect(c, `con ${n}`).not.toBeNull();
          if (!c) continue;
          for (const s of premios) {
            expect(adentroDeCaja(aMundo(m, trayectoriaDe(d, s, tt).p), c), `con ${n}, semilla ${semilla}, premio en ${s}, a los ${tt.toFixed(2)}`).toBe(true);
          }
        }
        // Con muchos premios la meta sigue siendo el círculo entero. Con pocos, las canicas de premio, todas juntas.
        const meta = plan.momentos.meta?.(kitFalso(pant), d.duracion - 0.05);
        if (gs.length > A_LA_VISTA) expect(meta, `con ${n}`).toEqual(cajaDelCirculo(pant));
        else for (const s of premios) expect(adentroDeCaja(aMundo(m, trayectoriaDe(d, s, d.duracion - 0.05).p), meta ?? { x: 0, y: 0, w: 0, h: 0 }), `con ${n}`).toBe(true);
        expect(plan.momentos.meta?.(kitFalso(pant), ultimo.t), `con ${n}`).toEqual(cajaDelCirculo(pant));
      }
    }
  });

  it("con pocos premios, ninguna de las canicas que ganan queda debajo del cartel: antes de que salga ya están todas más abajo", () => {
    for (const pant of PANTALLAS) {
      const m = mapeoDe(pant);
      const bajo = pant.top + (pant.bottom - pant.top) * 0.45;
      const kit = { ...kitFalso(pant), S: { placaBajo: () => bajo } } as unknown as Kit;
      for (const [n, gs] of [[3, [0, 2]], [12, [0, 5, 7]], [60, [4, 9, 30, 31, 40]]] as const) {
        const plan = planBolillas(contexto(n, [...gs], 3));
        const d = plan.datos;
        const tt = d.duracion - 0.05;
        const zona = { x0: 0, y0: pant.top, x1: pant.w, y1: pant.bottom };
        const antes = plan.momentos.tension.toma(kit, tt);
        const v = guardarMeta(resolverToma(antes, { ...pant, zona }), plan.momentos.meta?.(kit, tt) ?? null, { ...pant, zona });
        const cuida = plan.momentos.protegido?.({ ...kit, t: d.duracion } as unknown as Kit);
        expect(cuida?.zona.y0, `con ${n}`).toBe(bajo);
        for (const g of gs) {
          const w = aMundo(m, trayectoriaDe(d, d.canicas.indexOf(g), tt).p);
          expect(pant.h / 2 + (w.y - v.y) * v.z, `con ${n}, en ${pant.w}`).toBeGreaterThan(bajo);
          expect(adentroDeCaja(w, cuida?.caja ?? { x: 0, y: 0, w: 0, h: 0 }), `con ${n}`).toBe(true);
          // Tampoco debajo del relator, que en una pantalla parada nombra a varios en tres renglones.
          const relator = pant.bottom - (pant.w < pant.h ? 30 * pant.k : 0);
          expect(pant.h / 2 + (w.y - v.y) * v.z + CANICA_R * m.e * v.z, `con ${n}, en ${pant.w}`).toBeLessThan(relator);
        }
      }
    }
    // Con un premio cuida solo a quien gana, como siempre, y con muchos no entran todas sin achicar el círculo.
    for (const gs of [[3], [0, 1, 2, 3, 4, 5]]) expect(planBolillas(contexto(12, gs)).momentos.protegido?.(kitFalso(PANTALLAS[1] as Pant)) ?? null).toBeNull();
  });

  it("con un solo premio el cierre se sigue acercando a la tiza de la que gana", () => {
    const pant = PANTALLAS[1] as Pant;
    const plan = planBolillas(contexto(8, [3]));
    const meta = plan.momentos.meta?.(kitFalso(pant), plan.datos.duracion - 0.05);
    expect(meta?.w ?? Infinity).toBeLessThan(cajaDelCirculo(pant).w);
  });
});
