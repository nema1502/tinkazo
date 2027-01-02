// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contextoDeMentira, trazaDelShow } from "../music-traza";
import { RITMOS, type RitmoId } from "./elegidos";
import { compasQueVa, TARDE, tocarEnVivo } from "./en-vivo";
import { estiloDeLaDireccion, LOS_ESTILOS, type Estilo } from "./estilo";
import { muestraDe, perfilesEn, ponerEstilo } from "./estilos";
import { COMPASES_DE_LA_MUESTRA, duraElCompas, duraLaMuestra, golpeDeLaMuestra, muestraPorPartes } from "./muestra";
import { COMPASES } from "./partitura";
import { PERFILES } from "./perfiles";
import { anotando, renglon } from "./render";
import { TABLAS } from "./tablas";

/** Los tres estilos en que se escuchan los ocho ritmos, para elegir uno. Ninguno suena en un sorteo sin pedirlo en la dirección. */
beforeEach(() => void vi.useRealTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
  window.history.replaceState(null, "", "/");
});

describe("el estilo que pide la dirección", () => {
  it("entiende 8bits y mezcla, y con cualquier otra cosa es el de hoy", () => {
    expect(LOS_ESTILOS).toEqual(["tambores", "8bits", "mezcla"]);
    expect(estiloDeLaDireccion("?ritmo=taquirari&estilo=8bits")).toBe("8bits");
    expect(estiloDeLaDireccion("?ritmo=taquirari&estilo=mezcla")).toBe("mezcla");
    for (const x of ["", "?ritmo=taquirari", "?estilo=", "?estilo=rock", "?estilo=constructor"]) expect(estiloDeLaDireccion(x), x).toBe("tambores");
  });

  it("al ponerlo, los ocho ritmos de los juegos suenan en ese, y se puede volver al de hoy", () => {
    const antes = { ...PERFILES };
    try {
      for (const e of ["8bits", "mezcla"] as const) {
        ponerEstilo(e);
        for (const r of RITMOS) {
          expect(PERFILES[r].trim, `${e} ${r}`).toBe(perfilesEn(e)[r].trim);
          expect(typeof PERFILES[r].remate).toBe("function");
        }
      }
    } finally {
      Object.assign(PERFILES, antes);
    }
    for (const r of RITMOS) {
      expect(perfilesEn("tambores")[r].trim).toBe(PERFILES[r].trim);
      expect(PERFILES[r].remate).toBeUndefined();
    }
  });
});

describe("apagado para la gente", () => {
  const todos = readdirSync("src", { recursive: true }).map((f) => String(f).replace(/\\/g, "/")).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f));
  /** Quién trae un archivo de `src/ritmos/`, y si lo trae de entrada o recién cuando hace falta. */
  const quienTrae = (que: string): string[] => todos.flatMap((f) => {
    const codigo = readFileSync(`src/${f}`, "utf8"), sale: string[] = [];
    for (const m of codigo.matchAll(/^import (?!type )[^;]*?from "([^"]+)"|import\("([^"]+)"\)/gm)) {
      const ruta = new URL((m[1] ?? m[2]) as string, `file:///${f}`).pathname.slice(1);
      if (ruta === `ritmos/${que}`) sale.push(`${f}${m[2] ? " al pedirlo" : ""}`);
    }
    return sale;
  }).sort();

  it("a los dos estilos nuevos solo llega quien abre la página de escucha, o quien los pide en la dirección", () => {
    expect(quienTrae("ocho-bits")).toEqual(["ritmos/estilos.ts", "ritmos/mezcla.ts"]);
    expect(quienTrae("mezcla")).toEqual(["ritmos/estilos.ts"]);
    // `render.ts` es el del auditor, que no está en ninguna página.
    expect(quienTrae("estilos")).toEqual(["ritmos/en-el-juego.ts al pedirlo", "ritmos/render.ts", "ui/escucha.ts"]);
    expect(quienTrae("render")).toEqual([]);
    expect(quienTrae("perfiles").filter((f) => !f.endsWith(" al pedirlo"))).toEqual(["ritmos/estilos.ts", "ritmos/muestra.ts", "ritmos/render.ts"]);
    expect(quienTrae("muestra")).toEqual(["ritmos/en-vivo.ts", "ritmos/render.ts"]);
    expect(quienTrae("en-vivo")).toEqual(["ui/escucha.ts"]);
    expect(quienTrae("en-el-juego")).toEqual(["main.ts al pedirlo"]);
    expect(quienTrae("estilo")).toEqual(["ritmos/en-el-juego.ts", "ui/escucha-registro.ts", "ui/escucha-ritmos.ts", "ui/escucha.ts"]);
    // Y lo que baja todo el mundo no sabe que existen.
    for (const f of ["music.ts", "sound.ts", "main.ts", "ritmos/eleccion.ts", "ritmos/elegidos.ts", "ritmos/perfiles.ts"]) expect(readFileSync(`src/${f}`, "utf8"), f).not.toMatch(/8bits|ocho-bits|ritmos\/mezcla|estiloDeLaDireccion/);
  });

  it("el ejemplo con un ritmo y sin estilo, o con uno que no existe, no baja ninguno de los dos", async () => {
    const bajo = vi.fn(), pone = vi.fn();
    for (const [direccion, veces] of [["/?demo=sapo&ritmo=saya", 0], ["/?demo=sapo&ritmo=saya&estilo=rock", 0], ["/?demo=sapo&ritmo=saya&estilo=mezcla", 1]] as const) {
      vi.resetModules();
      vi.doMock("./estilos", () => (bajo(), { ponerEstilo: pone }));
      window.history.replaceState(null, "", direccion);
      const espera = (await import("./en-el-juego")).esperarElToque();
      document.querySelector<HTMLButtonElement>("dialog button")!.click();
      await espera;
      expect(bajo, direccion).toHaveBeenCalledTimes(veces);
    }
    expect(pone.mock.calls).toEqual([["mezcla"]]);
    vi.doUnmock("./estilos");
  });
});

/** Lo que toca una muestra, golpe por golpe, con el paso contado desde el principio del ritmo. */
function toca(estilo: (typeof LOS_ESTILOS)[number], id: RitmoId, desde = 0): string[] {
  const { toca: perfil, trim } = muestraDe(estilo, id), sale: string[] = [], c = contextoDeMentira();
  muestraPorPartes(c.ctx, id, anotando(perfil, (paso, g) => void sale.push(renglon(g, paso + g.t))), true, trim, 0, desde)(Infinity);
  return sale;
}

/**
 * Lo que la muestra entera de cada ritmo le programaba al audio antes de que hubiera estilos: cuántas cosas, y su huella. Salió de correr
 * la misma cuenta con el código de la rama principal (811e05ffb6). Si un ritmo se cambia a propósito, su renglón se rehace en ese cambio.
 */
const ANTES_DE_LOS_ESTILOS: Readonly<Record<RitmoId, readonly [number, string]>> = {
  caporal: [23632, "1c389dc5dbaa86fc"],
  taquirari: [27458, "3e8844eaa9746a5f"],
  morenada: [12578, "085b36c122d86923"],
  kullawada: [23595, "9fbbc0c84bb89db9"],
  cueca: [24138, "1d702ad89df25dc6"],
  saya: [11127, "0af9d3fc428f7402"],
  cumbia: [16455, "43297632b77b260b"],
  marinera: [24212, "4f6ef4e937436a48"],
};

describe("en la página de escucha", () => {
  it("con tambores suena lo mismo que antes de que hubiera estilos, número por número", () => {
    for (const id of RITMOS) {
      const ahora = contextoDeMentira(), { toca: perfil, trim } = muestraDe("tambores", id);
      muestraPorPartes(ahora.ctx, id, perfil, true, trim)(Infinity);
      expect(trim).toBe(TABLAS[id].trim);
      expect([ahora.eventos.length, createHash("sha256").update(ahora.eventos.join("\n")).digest("hex").slice(0, 16)], id).toEqual(ANTES_DE_LOS_ESTILOS[id]);
    }
  });

  it.each(LOS_ESTILOS)("%s: empezada en el compás ocho toca lo que tocaba desde ahí, y el golpe llega antes", (estilo) => {
    for (const id of ["cueca", "cumbia"] as const) {
      const P = COMPASES[TABLAS[id].compas].compas, entera = toca(estilo, id), desdeOcho = toca(estilo, id, 8);
      expect(desdeOcho.length).toBeGreaterThan(50);
      expect(desdeOcho).toEqual(entera.filter((x) => Number(x.split(" ")[0]) >= 8 * P - 1e-6));
    }
  });

  it("dice en qué compás va, y en el golpe o sin haber arrancado vuelve al principio o sigue donde estaba", () => {
    for (const id of RITMOS) {
      const d = duraElCompas(id), uno = TARDE + golpeDeLaMuestra(id) - COMPASES_DE_LA_MUESTRA * d;
      expect(compasQueVa(id, 0)).toBe(0);
      expect(compasQueVa(id, 0, 7)).toBe(7);
      expect(compasQueVa(id, uno + 3.5 * d)).toBe(3);
      expect(compasQueVa(id, uno + 3.5 * d, 7)).toBe(10);
      expect(compasQueVa(id, uno + 20.1 * d)).toBe(0);
      expect(compasQueVa(id, uno + 13.1 * d, 7)).toBe(0);
    }
  });

  it("en vivo desde la mitad: la primera nota cae enseguida y se cierra cuando termina", () => {
    vi.useFakeTimers();
    const c = contextoDeMentira(), avisos: string[] = [], { toca: perfil, trim } = muestraDe("8bits", "saya"), dura = TARDE + duraLaMuestra("saya") - 12 * duraElCompas("saya");
    c.ctx.close = () => Promise.resolve();
    c.poner(0);
    tocarEnVivo(c.ctx, "saya", (a) => avisos.push(a), { toca: perfil, trim, desde: 12 });
    const horas = c.eventos.map((e) => /^\S+ start (\S+)/.exec(e)?.[1]).filter((x) => x !== undefined).map(Number);
    expect(Math.min(...horas)).toBeGreaterThan(TARDE);
    expect(Math.min(...horas)).toBeLessThan(0.5);
    for (let t = 0.15; t < dura + 0.5; t += 0.15) {
      c.poner(t);
      vi.advanceTimersByTime(150);
      if (t < dura - 0.3) expect(avisos).toEqual(["suena"]);
    }
    expect(avisos).toEqual(["suena", "termino"]);
  });
});

describe("adentro de un juego", () => {
  /** Un sorteo entero con la saya en ese estilo, contra el audio de mentira. */
  const con = (estilo: Estilo): ReturnType<typeof trazaDelShow> =>
    trazaDelShow("sapo", 0x1234, undefined, async () => {
      const m = await import("./eleccion");
      m.pedirRitmo("saya");
      await m.prepararRitmo("sapo");
      if (estilo !== "tambores") (await import("./estilos")).ponerEstilo(estilo);
    });
  const veces = (e: string[], que: RegExp): number => e.filter((x) => que.test(x)).length;

  it.each(["8bits", "mezcla"] as const)("%s suena, calla cuando calla el juego, y el golpe de quien gana es el de siempre", async (estilo) => {
    const suya = await con(estilo), hoy = await con("tambores");
    expect(suya.notas).toBeGreaterThan(100);
    // El eco de lo que canta es solo de la consola.
    expect(veces(suya.eventos, /^Delay#/)).toBeGreaterThan(0);
    expect(veces(hoy.eventos, /^Delay#/)).toBe(0);
    /** Lo que se le programa al volumen de la banda entera, sin cuánto vale: cada estilo lleva el suyo hasta el golpe. */
    const banda = (e: string[]): string[] => {
      const golpe = e.find((x) => /^Gain#\d+\.gain setValueAtTime 0\.3 /.test(x))!, suyo = golpe.slice(0, golpe.indexOf(" ") + 1);
      return [golpe, ...e.filter((x) => x.startsWith(suyo)).map((x) => x.slice(suyo.length).split(" ")).map(([que, v, ...cuando]) => [que, Number(v) ? "abre" : v, ...cuando].join(" "))].map((x) => x.replace(/^Gain#\d+/, ""));
    };
    expect(banda(hoy.eventos).filter((x) => x.startsWith("linearRampToValueAtTime 0 ")).length).toBeGreaterThan(1);
    expect(banda(suya.eventos)).toEqual(banda(hoy.eventos));
  });

  it("los tres van igual de bajos respecto de la página", () => {
    for (const e of LOS_ESTILOS) for (const r of RITMOS) expect(perfilesEn(e)[r].trim / muestraDe(e, r).trim).toBeCloseTo(0.26, 9);
  });
});
