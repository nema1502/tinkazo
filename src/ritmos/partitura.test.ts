// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { musicaPorPartes } from "../music";
import { contextoDeMentira } from "../music-traza";
import { ACORDES, enLaEscala, hzDeSemitono, METAS, semitonosDeGrado, type Golpe } from "../sonidos/carrera";
import { RITMOS, type RitmoId } from "./elegidos";
import { muestraPorPartes, nivelDelCompas } from "./muestra";
import { azarDeLaRonda, componer, COMPASES, deLaRonda, EN_UN_JUEGO, FRASE, fuerza, partituraDe, perfilDeRitmo, type Fila } from "./partitura";
import { PERFILES } from "./perfiles";
import { anotando, instrumentoDe, renglon } from "./render";
import { TABLAS } from "./tablas";
import DE_DONDE from "../../docs/ritmos-fuentes.json";
import PARTITURAS from "./partituras-de-prueba.json";

/** Las partituras de los ritmos: qué toca la banda en una ronda conocida, golpe por golpe, y que sea lo mismo en cualquier aparato. */
const RONDA = 0x0a110a;
const pasoS = (r: RitmoId): number => 60 / TABLAS[r].pulso / COMPASES[TABLAS[r].compas].pulso;
const enTexto = (r: RitmoId, ronda = RONDA, compases = 2, nivel = (): number => 0.9): string[] => partituraDe(TABLAS[r], ronda, compases, nivel).map(({ paso, golpe }) => renglon(golpe, paso * pasoS(r) + golpe.t));

/** Lo que el secuenciador de verdad le pide a la banda en un contexto con esa frecuencia, y lo que programó en el audio. */
function tocada(r: RitmoId, sampleRate: number, ronda = RONDA, segundos = 12): { partitura: string[]; horas: string[] } {
  const c = contextoDeMentira(), partitura: string[] = [], horas: string[] = [];
  const ctx = new Proxy(c.ctx, { get: (t, k) => (k === "sampleRate" ? sampleRate : (t as unknown as Record<PropertyKey, unknown>)[k]) });
  const perfil = anotando(PERFILES[r], (paso, g) => void partitura.push(renglon(g, paso * pasoS(r) + g.t)));
  musicaPorPartes(ctx, ctx.destination, { seed: ronda, perfil, segundos, nivel: (t) => 0.1 + t / 15 })(Infinity);
  for (const e of c.eventos) if (/ (?:start|stop) /.test(e)) horas.push(e.replace(/^\S+ /, ""));
  return { partitura, horas };
}

/** En qué corcheas o celdas suena una fila del primer compás, como la escribe la fuente. */
const suena = (r: RitmoId, voz: Fila["voz"]): number[] => {
  const f = TABLAS[r].filas.find((x) => x.voz === voz)!;
  return [...f.compases[0]!].flatMap((c, i) => (fuerza(c) ? [i] : []));
};
const fuerte = (r: RitmoId, voz: Fila["voz"], i: number): number => fuerza(TABLAS[r].filas.find((x) => x.voz === voz)!.compases[0]![i]);

describe("la partitura de cada ritmo", () => {
  it.each(RITMOS)("%s: los dos primeros compases de una ronda conocida, golpe por golpe", (r) => {
    expect(enTexto(r)).toEqual((PARTITURAS as Record<string, string[]>)[r]);
  });

  it.each(RITMOS)("%s: a 44.100 y a 48.000 la banda recibe los mismos golpes y a las mismas horas", (r) => {
    const a = tocada(r, 44100), b = tocada(r, 48000);
    expect(a.partitura.length).toBeGreaterThan(60);
    expect(b.partitura).toEqual(a.partitura);
    expect(a.horas.length).toBeGreaterThan(100);
    // Las horas del audio son las mismas. De dónde arranca cada soplo de ruido sí cambia: es el azar de la sesión.
    const cuando = (h: string[]): string[] => h.map((x) => x.split(" ").slice(0, 2).join(" "));
    expect(cuando(b.horas)).toEqual(cuando(a.horas));
  });

  it.each(RITMOS)("%s: el secuenciador toca la partitura de la tabla, en su compás y a su pulso", (r) => {
    const { partitura } = tocada(r, 44100), P = COMPASES[TABLAS[r].compas].compas, dura = P * pasoS(r);
    // La tensión sube con el tiempo, pero cada compás toca de punta a punta con la que tenía al empezar.
    const compases = Math.floor(12 / dura) - 1, de = partituraDe(TABLAS[r], RONDA, compases, (c) => 0.1 + (0.05 + c * dura) / 15);
    expect(partitura.slice(0, de.length)).toEqual(de.map(({ paso, golpe }) => renglon(golpe, paso * pasoS(r) + golpe.t)));
  });

  it.each(RITMOS)("%s: la misma ronda da lo mismo, y otra ronda cambia los acordes o la melodía y no el ritmo", (r) => {
    expect(enTexto(r, 77, 16)).toEqual(enTexto(r, 77, 16));
    const otras = new Set(Array.from({ length: 12 }, (_, i) => enTexto(r, 1000 + i, 16).join("\n")));
    expect(otras.size).toBe(12);
    const percusion = (ronda: number): string[] => partituraDe(TABLAS[r], ronda, 16, () => 0.9).filter(({ golpe: g }) => g.k === "percusion" || g.k === "bombo" || g.k === "palmas").map(({ paso, golpe }) => renglon(golpe, paso));
    expect(percusion(1)).toEqual(percusion(2));
  });

  it("cada ritmo saca su azar de la ronda y de su nombre", () => {
    const tres = (r: string): number[] => { const a = azarDeLaRonda(5, r); return [a(), a(), a()]; };
    expect(tres("caporal")).toEqual(tres("caporal"));
    expect(tres("caporal")).not.toEqual(tres("saya"));
  });
});

describe("cada tabla está bien escrita", () => {
  it.each(RITMOS)("%s: tiene de dónde sale, dice lo que supone, y cada fila cabe en su compás", (id) => {
    const r = TABLAS[id];
    expect(r.id).toBe(id);
    const { fuentes, suposiciones } = DE_DONDE[id];
    expect(fuentes.length).toBeGreaterThan(1);
    for (const f of fuentes) {
      expect(new URL(f.url).protocol).toBe("https:");
      expect(f.que.length).toBeGreaterThan(10);
    }
    expect(suposiciones.length).toBeGreaterThan(0);
    for (const f of r.filas) for (const c of [...f.compases, ...(f.cierre ? [f.cierre] : [])]) {
      expect(c, f.voz).toMatch(/^[.1-9*]+$/);
      expect([6, 8, 12, 16], `${f.voz} ${c}`).toContain(c.length);
    }
    for (const f of r.filas) (f.notas ?? []).forEach((n, i) => {
      // Cada golpe del bajo dice qué nota es, y no sobra ninguna.
      expect(n).toMatch(/^[.rqo]+$/);
      expect([...n].flatMap((c, k) => (c === "." ? [] : [k])), `${f.voz} ${i}`).toEqual([...f.compases[i]!].flatMap((c, k) => (fuerza(c) ? [k] : [])));
    });
    const m = r.melodia;
    for (const c of [...m.empieza, ...m.contesta, m.abre, m.cierra]) {
      expect(c).toMatch(/^[x.-]+$/);
      expect([6, 8, 12]).toContain(c.length);
    }
    // La frase arranca con una nota, nunca siguiendo la de antes.
    for (const c of m.empieza) expect(c[0]).toBe("x");
    for (const v of r.vueltas) expect(v).toHaveLength(FRASE);
  });

  it.each(RITMOS)("%s: todas las notas son de la escala de los efectos y la melodía sale por un parlante de proyector", (id) => {
    for (const ronda of [1, 2, 3]) for (const { golpe: g } of partituraDe(TABLAS[id], ronda, 16, () => 0.95)) {
      const semis = g.k === "zampona" ? [semitonosDeGrado(g.grado)] : g.k === "cuerda" || g.k === "bajo" || g.k === "metal" || g.k === "canto" ? [g.semis] : g.k === "charango" ? ACORDES[g.acorde].cuerdas : [];
      for (const s of semis) expect(enLaEscala(s), `${g.k} ${s}`).toBe(true);
      if (g.k === "zampona" || g.k === "cuerda" || g.k === "canto" || (g.k === "metal" && instrumentoDe(g) === "metal")) {
        expect(hzDeSemitono(semis[0]!)).toBeGreaterThanOrEqual(METAS.hz[0]);
        expect(hzDeSemitono(semis[0]!)).toBeLessThanOrEqual(METAS.hz[1]);
      }
    }
  });

  it.each(RITMOS)("%s: la melodía cae en notas del acorde en cada pulso, no se sale de su registro y cierra en la tónica", (id) => {
    const r = TABLAS[id], { compas: P } = COMPASES[r.compas], [bajo, alto] = r.melodia.registro;
    for (let ronda = 0; ronda < 20; ronda++) {
      const { vuelta, notas } = componer(r, ronda);
      expect(vuelta).toHaveLength(2 * FRASE);
      for (const n of notas) {
        expect(n.grado).toBeGreaterThanOrEqual(bajo);
        expect(n.grado).toBeLessThanOrEqual(alto);
        expect(n.dura).toBeGreaterThan(0);
        expect(n.dura).toBeLessThanOrEqual(2 * P);
      }
      // Canta de a una nota: la que sigue empieza cuando la anterior terminó.
      notas.slice(1).forEach((n, i) => expect(n.en).toBeGreaterThanOrEqual(notas[i]!.en + notas[i]!.dura - 1e-9));
      const ultima = notas.at(-1)!;
      expect(((ultima.grado % 5) + 5) % 5).toBe(0);
    }
  });
});

describe("lo que dice cada fuente", () => {
  it("caporal: el bombo pisa los dos tiempos y empuja el segundo, y la caja va a contratiempo con las botas", () => {
    expect(TABLAS.caporal.compas).toBe("6/8");
    // Son los 144 de las grabaciones medidas de a tres por compás.
    expect(TABLAS.caporal.pulso * 1.5).toBe(144);
    expect(suena("caporal", "bombo")).toEqual([0, 2, 3]);
    expect(fuerte("caporal", "bombo", 3)).toBe(1);
    expect(fuerte("caporal", "bombo", 3)).toBeGreaterThan(fuerte("caporal", "bombo", 0));
    expect(suena("caporal", "redoble")).toEqual([2, 5]);
    expect(suena("caporal", "cascabel")).toEqual([0, 3, 5]);
    // Abajo, arriba y la palma, que la hace la caja.
    expect([suena("caporal", "rasgueo"), suena("caporal", "rasgueo-sube")]).toEqual([[0, 3], [1, 4]]);
    // Lo que lo hace caporal está desde el primer compás, también en un equipo al que le cuesta.
    for (const voz of ["bombo", "redoble", "cascabel", "bajo"] as const) {
      const f = TABLAS.caporal.filas.find((x) => x.voz === voz)!;
      expect(f.desde ?? f.adorno, voz).toBeUndefined();
    }
  });

  it("taquirari: una corchea y dos semicorcheas en cada tiempo", () => {
    expect(suena("taquirari", "redoble")).toEqual([0, 2, 3, 4, 6, 7]);
    expect(TABLAS.taquirari.pulso).toBe(87);
  });

  it("morenada: una matraca por tiempo, el bombo entero en el uno y el platillo en el dos", () => {
    expect(TABLAS.morenada.compas).toBe("2/4");
    expect(suena("morenada", "matraca")).toEqual([0, 4]);
    expect(suena("morenada", "bombo")).toEqual([0]);
    expect(fuerte("morenada", "bombo", 0)).toBe(1);
    expect(suena("morenada", "platillo")).toEqual([4]);
    expect(suena("morenada", "tuba")).toEqual([0, 4]);
    // Entre las 80 y las 100 de la fuente. Las partituras dicen 94.
    expect(TABLAS.morenada.pulso).toBe(88);
    // Banda de bronces: ni cuerdas ni zampoñas. Las semillas y la cama van debajo de todos los ritmos.
    const todo = new Set(partituraDe(TABLAS.morenada, 1, 16, () => 1).map(({ golpe }) => instrumentoDe(golpe)));
    expect([...todo].sort()).toEqual(["bajo", "bombo", "cama", "matraca", "metal", "platillo", "redoble", "semillas", "tuba"]);
  });

  it("caporal, morenada y saya se distinguen: el pulso, dónde pesa el bombo, cómo se parte el tiempo y cuánto dura cada nota", () => {
    const { caporal, morenada, saya } = TABLAS;
    expect(caporal.pulso).toBeGreaterThan(morenada.pulso);
    expect(saya.pulso).toBeGreaterThan(caporal.pulso);
    // El caporal parte el tiempo en tres y la morenada en dos.
    for (const f of caporal.filas) for (const c of f.compases) expect(c.length % 3, f.voz).toBe(0);
    for (const f of morenada.filas) for (const c of f.compases) expect(c.length % 4, f.voz).toBe(0);
    const voces = (r: RitmoId): Set<string> => new Set(TABLAS[r].filas.map((f) => f.voz));
    expect([voces("caporal").has("cascabel"), voces("caporal").has("matraca")]).toEqual([true, false]);
    expect([voces("morenada").has("cascabel"), voces("morenada").has("matraca")]).toEqual([false, true]);
    // La melodía de la morenada sostiene y la del caporal corta: con cualquier ronda, sus notas duran bastante más.
    const media = (r: RitmoId, ronda: number): number => { const n = componer(TABLAS[r], ronda).notas; return (n.reduce((s, x) => s + x.dura, 0) / n.length) * pasoS(r); };
    for (let ronda = 0; ronda < 30; ronda++) expect(media("morenada", ronda), String(ronda)).toBeGreaterThan(1.4 * media("caporal", ronda));
  });

  it("caporal y morenada: el motivo vuelve siempre, y una capa entra y sale cada cuatro compases", () => {
    for (const r of ["caporal", "morenada"] as const) {
      const { compas: P } = COMPASES[TABLAS[r].compas], { notas } = componer(TABLAS[r], RONDA);
      const dibujo = (c: number): string => notas.filter((n) => Math.floor(n.en / P) === c).map((n) => n.en % P).join(" ");
      // El primer compás de cada parte se repite en el tercero, el quinto y el séptimo.
      for (const parte of [0, 8]) for (const c of [2, 4, 6]) expect(dibujo(parte + c), `${r} ${parte + c}`).toBe(dibujo(parte));
      const golpes = (desde: number): number => partituraDe(TABLAS[r], RONDA, 16, () => 0.9).filter(({ paso }) => Math.floor(paso / P) >= desde && Math.floor(paso / P) < desde + 3).filter(({ golpe: g }) => g.k === "percusion").length;
      expect([golpes(4) > golpes(0), golpes(8) < golpes(4), golpes(12) > golpes(8)], r).toEqual([true, true, true]);
    }
  });

  it("kullawada: dos por cuatro, con el galope con puntillo", () => {
    expect(TABLAS.kullawada.compas).toBe("2/4");
    expect(TABLAS.kullawada.pulso).toBe(84);
    expect([...suena("kullawada", "rasgueo"), ...suena("kullawada", "rasgueo-sube")].sort()).toEqual([0, 3, 4, 6]);
  });

  it("cueca: el rasgueo en uno, dos, y, tres, el bombo en tres por cuatro con el uno más débil y el aro en seis por ocho", () => {
    expect([...suena("cueca", "rasgueo"), ...suena("cueca", "rasgueo-sube")].sort()).toEqual([0, 2, 3, 4]);
    expect(suena("cueca", "bombo")).toEqual([0, 2, 4]);
    expect(fuerte("cueca", "bombo", 0)).toBeLessThan(fuerte("cueca", "bombo", 4));
    expect(suena("cueca", "aro")).toEqual([0, 3]);
    expect(TABLAS.cueca.pulso).toBe(80);
    // Se baila con pañuelo: los cascabeles son del caporal, y el cajón, de la marinera.
    expect(TABLAS.cueca.filas.filter((f) => /cascabel|cajon/.test(f.voz))).toEqual([]);
  });

  it("saya: el tambor mayor en dos, con el peso en el segundo tiempo, el menor en sus huecos, el coro en tresillos y la cuancha callada en la copla", () => {
    const { compas, filas, melodia } = TABLAS.saya, mayor = filas.find((f) => f.voz === "bombo")!.compases, menor = filas.find((f) => f.voz === "tambor")!.compases;
    expect(compas).toBe("2/4");
    // Los de la fuente, en corcheas: 22, 211 y 112, y los dos últimos seguidos, que son el 211112.
    const largos = (c: string): string => [...c.matchAll(/[1-9*]\.*/g)].map((m) => m[0].length / 2).join("");
    expect(mayor.map(largos)).toEqual(["22", "22", "211", "112"]);
    for (const c of mayor) if (c.includes("*")) expect([...c].flatMap((x, i) => (x === "*" ? [i] : []))).toEqual([4]);
    mayor.forEach((c, k) => [...menor[k]!].forEach((x, i) => expect(fuerza(x) && fuerza(c[i]), `compás ${k}, celda ${i}`).toBe(0)));
    expect([...melodia.empieza, ...melodia.contesta]).toEqual(["xx..x.", "xx..x.", "x..x.."]);
    // Se canta con tambores, cuancha y cascabeles: ni vientos, ni cuerdas, ni cajón.
    const todo = new Set(partituraDe(TABLAS.saya, 1, 16, () => 1).map(({ golpe }) => instrumentoDe(golpe)));
    expect([...todo].sort()).toEqual(["bombo", "canto", "cascabel", "guira", "guira-larga", "tambor"]);
    expect([...suena("saya", "guira-larga"), ...suena("saya", "guira")].sort()).toEqual([0, 2, 4, 6]);
    const raspa = partituraDe(TABLAS.saya, 1, 8, () => 0.9).filter(({ golpe: g }) => g.k === "percusion" && /^guira/.test(g.de)).map(({ paso }) => Math.floor(paso / 8));
    expect([...new Set(raspa)]).toEqual([0, 1, 2, 3]);
  });

  it("la saya no se confunde con el caporal ni con la cumbia: ni el compás del bombo, ni la raspa, ni el pulso", () => {
    /** En qué parte del compás cae cada golpe de unas voces, en los primeros cuatro compases. */
    const donde = (r: RitmoId, voces: Fila["voz"][]): string[] => [0, 1, 2, 3].map((c) => TABLAS[r].filas.filter((f) => voces.includes(f.voz) && !f.desde).flatMap((f) => { const x = f.compases[c % f.compases.length]!; return [...x].flatMap((y, i) => (fuerza(y) ? [(i / x.length).toFixed(3)] : [])); }).sort().join(" "));
    for (const otro of ["caporal", "cumbia"] as const) {
      for (const voces of [["bombo"], ["bombo", "tambor"], ["guira", "guira-larga"]] as Fila["voz"][][]) donde("saya", voces).forEach((x, c) => expect(x, `${otro} ${voces.join()} compás ${c}`).not.toBe(donde(otro, voces)[c]));
      expect(TABLAS.saya.pulso - TABLAS[otro].pulso).toBeGreaterThan(20);
    }
  });

  it("cumbia: la tambora en el uno, el llamador en cada contratiempo y la guacharaca en una larga y dos cortas", () => {
    expect(suena("cumbia", "bombo")).toEqual([0]);
    expect(suena("cumbia", "tambor")).toEqual([2, 6]);
    expect(suena("cumbia", "guira")).toEqual([0, 2, 3, 4, 6, 7]);
    expect(TABLAS.cumbia.pulso).toBe(94);
  });

  it("marinera: el cajón de la guía, agudo en el uno y grave y agudo en el dos y en el tres", () => {
    expect(suena("marinera", "cajon-agudo")).toEqual([0, 3, 5]);
    expect(suena("marinera", "cajon-grave")).toEqual([2, 4]);
  });
});

describe("cómo crece", () => {
  it.each(RITMOS)("%s: el pulso no cambia y las capas entran con la tensión, sin que se vaya ninguna", (id) => {
    const p = PERFILES[id];
    expect(new Set(p.bpm).size).toBe(1);
    let antes = new Set<string>();
    for (const nivel of [0.1, 0.25, 0.4, 0.6, 0.8, 0.95]) {
      const ahora = new Set(partituraDe(TABLAS[id], RONDA, 8, () => nivel).map(({ golpe }) => instrumentoDe(golpe)));
      for (const k of antes) expect(ahora.has(k), `${k} con ${nivel}`).toBe(true);
      antes = ahora;
    }
    expect(antes.size).toBeGreaterThan(5);
    // Con la tensión de la espera ya se reconoce: hay percusión desde el primer compás.
    expect(partituraDe(TABLAS[id], RONDA, 1, () => 0.1).some(({ golpe: g }) => g.k === "percusion" || g.k === "bombo")).toBe(true);
  });

  it("en un equipo al que le cuesta toca más simple", () => {
    for (const id of RITMOS) {
      const { paso, vuelta } = deLaRonda(TABLAS[id], RONDA), a = ACORDES[vuelta[0]!], cuantos = (gracia: number): number => {
        let n = 0;
        for (let i = 0; i < 96; i++) n += paso({ nivel: 0.95, paso: i, dura: 0.1, raiz: a.raiz, cuerdas: a.cuerdas, motivo: [], gracia }).length;
        return n;
      };
      expect(cuantos(1), id).toBeLessThan(cuantos(0));
    }
  });

  it("no pide nada que la banda no sepa tocar, ni a una hora de otro paso", () => {
    const sabe = new Set<Golpe["k"]>(["bombo", "bajo", "charango", "cuerda", "zampona", "palmas", "percusion", "metal", "canto", "cama"]);
    for (const id of RITMOS) for (const { golpe: g } of partituraDe(TABLAS[id], 3, 20, nivelDelCompas)) {
      expect(sabe.has(g.k), `${id} ${g.k}`).toBe(true);
      expect(g.t).toBeGreaterThanOrEqual(0);
      expect(g.t).toBeLessThan(pasoS(id));
    }
  });

  it("en un juego suena más bajo que en la página de escucha, donde va solo", () => {
    for (const id of RITMOS) {
      expect(PERFILES[id].trim).toBeCloseTo(TABLAS[id].trim * EN_UN_JUEGO, 9);
      const c = contextoDeMentira();
      muestraPorPartes(c.ctx, id)(0);
      // El volumen de la banda de la muestra es el de la tabla.
      expect(c.eventos.some((e) => e.includes(`=value ${Math.round(0.3 * TABLAS[id].trim * 1e6) / 1e6}`)), id).toBe(true);
    }
  });

  it("el arreglo dice su compás: ocho pasos en dos por cuatro y doce en seis por ocho", () => {
    expect([perfilDeRitmo(TABLAS.morenada).pasosPorCompas, perfilDeRitmo(TABLAS.morenada).pasosPorPulso]).toEqual([8, 4]);
    expect([perfilDeRitmo(TABLAS.cueca).pasosPorCompas, perfilDeRitmo(TABLAS.cueca).pasosPorPulso]).toEqual([12, 6]);
  });
});
