// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contextoDeMentira } from "../music-traza";
import { RITMOS, type RitmoId } from "./elegidos";
import { TARDE, tocarEnVivo, type AvisoEnVivo } from "./en-vivo";
import { duraLaMuestra, golpeDeLaMuestra, muestraPorPartes } from "./muestra";
import { sonarAunEnSilencio } from "./silencio";

/** Un ritmo suena desde el mismo toque, en cualquier celular: nada de esperar a que se arme entero. */
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function tocar(id: RitmoId): { avisos: AvisoEnVivo[]; cerrado: () => number; pasar: (s: number, corre?: boolean) => void; horas: () => number[]; cortar: () => void } {
  const c = contextoDeMentira(), avisos: AvisoEnVivo[] = [];
  let cierres = 0, t = 0;
  c.ctx.close = () => (cierres++, Promise.resolve());
  c.poner(0);
  const cortar = tocarEnVivo(c.ctx, id, (a) => avisos.push(a));
  return {
    avisos, cortar, cerrado: () => cierres,
    /** Pasan unos segundos. Con `corre` en falso el reloj del parlante queda quieto, como cuando el navegador no lo deja arrancar. */
    pasar: (s, corre = true) => {
      for (const fin = t + s; t < fin - 1e-9; t += 0.15) {
        if (corre) c.poner(t + 0.15);
        vi.advanceTimersByTime(150);
      }
    },
    /** A qué hora arranca cada nota programada hasta ahora. */
    horas: () => c.eventos.map((e) => /^\S+ start (\S+)/.exec(e)?.[1]).filter((x) => x !== undefined).map(Number),
  };
}

describe("un ritmo en vivo", () => {
  it("la primera nota queda programada en el mismo toque, con tiempo para que un celular lento llegue, y no se arma el resto", () => {
    for (const id of RITMOS) {
      const v = tocar(id), h = v.horas();
      expect(Math.min(...h), id).toBeGreaterThan(TARDE);
      expect(Math.min(...h), id).toBeLessThan(0.5);
      expect(Math.max(...h), id).toBeLessThan(1.8);
      expect(v.avisos, id).toEqual([]);
      v.cortar();
    }
  });

  it("dice que suena cuando el parlante arranca de verdad, va siempre adelantado y al final se cierra solo", () => {
    const v = tocar("saya");
    v.pasar(0.3);
    expect(v.avisos).toEqual(["suena"]);
    for (let t = 0.3; t < golpeDeLaMuestra("saya") - 4; t += 3) {
      v.pasar(3);
      expect(Math.max(...v.horas())).toBeGreaterThan(t + 5);
    }
    v.pasar(duraLaMuestra("saya"));
    expect(v.avisos).toEqual(["suena", "termino"]);
    expect(v.cerrado()).toBe(1);
  });

  it("toca lo mismo que la muestra entera que mide el auditor", () => {
    /** Las horas de cada sonido, contando desde que empieza la muestra. */
    const notas = (e: string[], tarde: number): Map<string, number[]> => {
      const de = new Map<string, number[]>();
      for (const x of e) {
        const m = /^([A-Za-z]+)\S* start (\S+)(.*)$/.exec(x);
        if (m) de.set(`${m[1]}${m[3]}`, [...(de.get(`${m[1]}${m[3]}`) ?? []), Number(m[2]) - tarde].sort((a, b) => a - b));
      }
      return de;
    };
    const de = contextoDeMentira(), v = contextoDeMentira();
    muestraPorPartes(de.ctx, "cumbia")(Infinity);
    v.ctx.close = () => Promise.resolve();
    v.poner(0);
    tocarEnVivo(v.ctx, "cumbia", () => undefined);
    for (let t = 0.15; t < duraLaMuestra("cumbia") + 1; t += 0.15) {
      v.poner(t);
      vi.advanceTimersByTime(150);
    }
    const enVivo = notas(v.eventos, TARDE), entera = notas(de.eventos, 0);
    expect([...enVivo.keys()].sort()).toEqual([...entera.keys()].sort());
    let cuantas = 0;
    for (const [que, horas] of entera) {
      const suyas = enVivo.get(que)!;
      expect(suyas.length, que).toBe(horas.length);
      // Las horas de la traza vienen redondeadas: una centésima de milisegundo no es otra nota.
      horas.forEach((h, i) => expect(Math.abs(suyas[i]! - h), `${que} ${h}`).toBeLessThan(1e-5));
      cuantas += horas.length;
    }
    expect(cuantas).toBeGreaterThan(500);
  });

  it("si el navegador no la deja arrancar lo dice a los cinco segundos, y no queda sonando después", () => {
    const v = tocar("cueca");
    v.pasar(4.5, false);
    expect(v.avisos).toEqual([]);
    v.pasar(1, false);
    expect(v.avisos).toEqual(["mudo"]);
    expect(v.cerrado()).toBe(1);
  });

  it("una llamada en el medio la frena y no la da por muda ni por terminada", () => {
    const v = tocar("cueca");
    v.pasar(3);
    v.pasar(20, false);
    expect(v.avisos).toEqual(["suena"]);
    expect(v.cerrado()).toBe(0);
    v.cortar();
  });

  it("cortarla calla todo y no avisa más, aunque se corte dos veces", () => {
    const v = tocar("marinera");
    v.pasar(1);
    v.cortar();
    v.cortar();
    const n = v.horas().length;
    v.pasar(5);
    expect([v.cerrado(), v.avisos, v.horas().length]).toEqual([1, ["suena"], n]);
  });
});

describe("con el iPhone en silencio", () => {
  it("pide sonar igual donde el navegador lo entiende, y donde no, no rompe nada", () => {
    const sesion = { type: "auto" };
    vi.stubGlobal("navigator", { audioSession: sesion });
    sonarAunEnSilencio();
    expect(sesion.type).toBe("playback");
    vi.stubGlobal("navigator", { audioSession: { get type(): string { return "auto"; }, set type(_: string) { throw new Error("no se deja"); } } });
    expect(sonarAunEnSilencio).not.toThrow();
    vi.stubGlobal("navigator", {});
    expect(sonarAunEnSilencio).not.toThrow();
  });
});
