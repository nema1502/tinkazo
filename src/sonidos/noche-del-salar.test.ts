// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { IDENTIDADES, perfilDeIdentidad } from "../music";
import { trazaDelShow, type TrazaDelShow } from "../music-traza";
import { ACORDES, enLaEscala, hzDeSemitono, METAS, semitonosDeGrado, type Golpe } from "./carrera";
import { avisarJuego, perfilDeMusica } from "./carrera-eleccion";
import { lejosDelBombo, MUSICA_DEL_SALAR, pasoDeNoche } from "./noche-del-salar";

/** La música de la carrera de noche: suya, en la misma escala y con los mismos momentos que la carrera. */
const MOTIVO = [5, -1, -1, 6, 7, -1, 6, -1, 8, -1, 7, -1, 6, -1, 5, -1];
const tocar = (nivel: number, compases = 16, gracia = 0): { paso: number; g: Golpe }[] =>
  Array.from({ length: compases * 8 }, (_, paso) => {
    const a = Object.values(ACORDES)[Math.floor(paso / 8) % 4]!;
    return pasoDeNoche({ nivel, paso, dura: 0.15, raiz: a.raiz, cuerdas: a.cuerdas, motivo: MOTIVO, gracia }).map((g) => ({ paso, g }));
  }).flat();
const NIVELES = [0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95];

afterEach(() => avisarJuego(null));

describe("la música de la carrera de noche", () => {
  it("suena solo con ella: la carrera y los demás juegos siguen con la suya", () => {
    avisarJuego("salar");
    expect(perfilDeMusica()).toBe(MUSICA_DEL_SALAR);
    for (const juego of ["race", "sapo", "bolillas", null]) {
      avisarJuego(juego);
      expect(perfilDeMusica(), String(juego)).toBeNull();
    }
    // La página donde se escucha y el video tocan esta misma.
    expect(perfilDeIdentidad(IDENTIDADES["salar"]!)).toBe(MUSICA_DEL_SALAR);
    expect(MUSICA_DEL_SALAR.bpm).toEqual(IDENTIDADES["salar"]!.bpm);
  });

  it("es más lenta que la carrera y apura en los mismos dos escalones", () => {
    MUSICA_DEL_SALAR.bpm.forEach((b, i) => expect(b).toBeLessThan(IDENTIDADES["race"]!.bpm[i]!));
    expect(MUSICA_DEL_SALAR.umbrales[0]).toBeCloseTo(IDENTIDADES["race"]!.umbrales[0], 1);
    expect(MUSICA_DEL_SALAR.umbrales[1]).toBeCloseTo(IDENTIDADES["race"]!.umbrales[1], 1);
  });

  it("todas las notas son de la escala de los efectos, y la melodía sale por un parlante de proyector", () => {
    for (const nivel of NIVELES) for (const { g } of tocar(nivel)) {
      const semis = g.k === "zampona" ? semitonosDeGrado(g.grado) : g.k === "cuerda" || g.k === "bajo" ? g.semis : null;
      if (semis === null) continue;
      expect(enLaEscala(semis), `${g.k} ${semis}`).toBe(true);
      if (g.k !== "bajo") {
        expect(hzDeSemitono(semis)).toBeGreaterThanOrEqual(METAS.hz[0]);
        expect(hzDeSemitono(semis)).toBeLessThanOrEqual(METAS.hz[1]);
      }
    }
  });

  it("empieza con el charango solo, la zampoña entra después, y el bombo llega de lejos y crece", () => {
    const largada = tocar(0.15), canta = largada.filter(({ g }) => g.k === "zampona" && g.pan !== 0);
    expect(Math.min(...canta.map((x) => x.paso))).toBeGreaterThanOrEqual(16);
    expect(largada.some(({ paso, g }) => g.k === "cuerda" && paso === 0)).toBe(true);
    let antes = { lejos: 2, fuerza: 0 };
    for (const nivel of NIVELES) {
      const golpes = tocar(nivel).flatMap(({ g }) => (g.k === "bombo" ? [g] : [])), fuerza = golpes.reduce((s, g) => s + g.v, 0), lejos = lejosDelBombo(nivel);
      expect(golpes.every((g) => g.lejos === lejos)).toBe(true);
      expect(lejos).toBeLessThanOrEqual(antes.lejos);
      expect(fuerza).toBeGreaterThanOrEqual(antes.fuerza);
      antes = { lejos, fuerza };
    }
    expect(lejosDelBombo(0.1)).toBe(1);
    expect(antes.lejos).toBeLessThan(0.1);
  });

  it("es pura, y en un equipo al que le cuesta toca menos", () => {
    for (const nivel of NIVELES) {
      expect(tocar(nivel)).toEqual(tocar(nivel));
      expect(tocar(nivel, 16, 1).length).toBeLessThan(tocar(nivel).length);
    }
  });
});

describe("los momentos del show", () => {
  /** Las veces que la banda entera se corta. */
  const callan = (t: TrazaDelShow): string[] => t.eventos.filter((e) => /linearRampToValueAtTime\(0[,)]/.test(e));

  it("calla, vuelve y remata a la misma hora que la carrera", async () => {
    const con = (juego: string): Promise<TrazaDelShow> => trazaDelShow(juego, 0x1234, undefined, async () => { await import("./noche-del-salar"); });
    const noche = await con("salar"), siempre = await con("race");
    expect(noche.notas).toBeGreaterThan(100);
    expect(noche.eventos).not.toEqual(siempre.eventos);
    const mudos = (t: TrazaDelShow): boolean[] => t.porTick.map((p) => p.desde === p.hasta);
    const a = mudos(siempre), b = mudos(noche);
    // El silencio que pide el juego: el tramo más largo sin armar nada, igual en las dos.
    const tramo = (m: boolean[]): number[] => {
      let mejor = [0, 0], desde = 0;
      m.forEach((x, i) => { if (!x) desde = i + 1; else if (i + 1 - desde > (mejor[1] as number) - (mejor[0] as number)) mejor = [desde, i + 1]; });
      return mejor;
    };
    // Vuelven en el mismo cuadro. Cuándo empieza cambia menos de una semicorchea, según qué venía sonando.
    expect(tramo(b)[1]).toBe(tramo(a)[1]);
    expect(Math.abs((tramo(b)[0] as number) - (tramo(a)[0] as number)) * 0.04).toBeLessThan(0.18);
    expect(callan(noche).length).toBe(callan(siempre).length);
  });
});
