// @vitest-environment jsdom
import { Container, Graphics } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";
import type { EntradaTrompo } from "../tres/trompo-3d";
import type { Caja } from "./encuadre";
import type { CuadroDeSalidas } from "./salida-vista";
import { NOMBRE_SIN_COLOR, momentoDe } from "./salida";
import { trompoPixi } from "./trompo";
import { losQueLlegan } from "./trompo-historia";

/** El trompo entero, con su física y sin pantalla: cuántos nombres grandes hay a la vez, y qué pasa mientras tanto con los demás. */
const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown>, pide: null as CuadroDeSalidas | null };
});
vi.mock("./stage", () => ({
  mountPixi: async () => casa.estadio, medidasContador: () => ({ fuente: 20, alto: 30, aire: 20 }), contorno: () => ({}), hash: (i: number, k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1,
  CREAM: 0xfff6d8, INK: 0x221a33, MONO: "monospace", YELLOW: 0xffc629,
}));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn() }));
vi.mock("../../sound", async (original) => ({ ...await original<typeof import("../../sound")>(), beep: vi.fn(), beepFor: vi.fn(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn(), note: (g: number) => g }));
vi.mock("./nino", () => ({ exponerNino: vi.fn() }));
const conLuz = (c: CuadroDeSalidas): number[] => c.salen.filter((s) => c.conFicha.has(s.quien) && momentoDe(c.t - s.at, s).luz > 0).map((s) => s.quien);
/** Las fichas grandes van en una esquina: ningún nombre queda debajo. */
vi.mock("./salida-vista", () => ({
  crearSalidas: () => ({
    cuadro(c: CuadroDeSalidas) {
      casa.pide = c;
      return new Map<number, Caja>(conLuz(c).map((i) => [i, { x: 1340, y: 5, w: 20, h: 8 }]));
    },
  }),
}));

/** Sin el 3D, `entrada` no llega. */
interface Vista { pide: CuadroDeSalidas; nombres: Map<string, number>; tintes: [nombre: string, tinte: number][]; entrada: EntradaTrompo }
async function jugar(n: number, ganan: readonly number[], azarDe: number, parada: boolean, mirar: (v: Vista) => void, en3D = true): Promise<void> {
  const chips: { nombre: string; chip: Graphics }[] = [], nada = (): void => undefined;
  let semilla = azarDe, tic: (dt: number, ahora: number) => void = nada, termino = false, entrada: EntradaTrompo | null = null;
  const texto = (): Graphics => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: { set: nada, x: 0, y: 0 } }) as never;
  const cam = { zoom: 1, cut: nada, lookAt: nada, update: nada, apply: nada, proteger: nada, golpe: () => 0, punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }) };
  casa.pide = null;
  casa.estadio = {
    rng: () => (semilla = (semilla * 16807) % 2147483647) / 2147483647, cam, scene: new Container(), bg: new Container(), hud: new Container(), tags: nada, batch: () => [], dark: true, view: document.createElement("canvas"),
    sw: () => (parada ? 390 : 1366), sh: () => (parada ? 844 : 768), u: () => 1, top: () => 0, bottom: () => 50, portrait: () => parada, placaBajo: () => 80, cartelBajo: () => null, piso: () => 700, deQuienesGanan: new Container(),
    text: texto, chip: (nombre: string) => { const chip = texto(); chips.push({ nombre, chip }); return chip; }, color: () => 0xe93d9c,
    mark: nada, say: nada, crown: () => ({ at: nada, enfocar: nada }), onResize: nada, onCleanup: nada, cleanup: () => void (termino = true), decisivoEn: nada,
    palabra: { decir: nada, cuadro: nada, viva: () => false, caja: () => null }, breath: nada, ganadorEn: nada, run: (f: typeof tic) => void (tic = f),
  };
  const vista = { frame: (e: EntradaTrompo) => void (entrada = e), destruir: nada, pantallaDe: (i: number) => (i < 0 ? { x: 60 + 90 * (-1 - i), y: 640, alto: 20 } : { x: 100 + 100 * i, y: 300, alto: 40 }) };
  await trompoPixi(Array.from({ length: n }, (_, i) => `P${i}`), ganan, { round: 1, randomness: "ab".repeat(32), signature: "" } as Beacon, nada, en3D ? () => vista : undefined);
  for (let i = 1; i <= 4000 && !termino; i++) {
    tic(1 / 60, (i * 1000) / 60);
    if (casa.pide && (entrada || !en3D)) mirar({ pide: casa.pide, entrada: entrada as unknown as EntradaTrompo, tintes: chips.filter((c) => c.chip.visible && c.chip.parent).map((c) => [c.nombre, c.chip.tint]), nombres: new Map(chips.filter((c) => c.chip.visible && c.chip.parent).map((c) => [c.nombre, c.chip.alpha])) });
  }
  expect(termino).toBe(true);
}

describe("las salidas del trompo", () => {
  it("nunca hay más nombres grandes que los que entran: tres a lo ancho y dos en un celular", async () => {
    for (const semilla of [7, 99, 4242]) for (const parada of [false, true]) {
      let mas = 0;
      await jugar(40, [3], semilla, parada, ({ pide }) => { mas = Math.max(mas, conLuz(pide).length); });
      expect(mas, `${semilla} ${parada}`).toBeGreaterThan(0);
      expect(mas, `${semilla} ${parada}`).toBeLessThanOrEqual(parada ? 2 : 3);
    }
  });

  it("mientras a alguien le toca, los nombres de quienes bailan se siguen leyendo", async () => {
    let cuadros = 0, menos = 1;
    await jugar(10, [3], 7, false, ({ pide, nombres, entrada }) => {
      const luz = conLuz(pide);
      if (!luz.length) return;
      const siguen = entrada.trompos.filter((x) => !x.sale && !luz.includes(x.id) && nombres.has(`P${x.id}`));
      if (siguen.length) cuadros++;
      for (const x of siguen) menos = Math.min(menos, nombres.get(`P${x.id}`) ?? 0);
    });
    expect(cuadros).toBeGreaterThan(40);
    expect(menos).toBeGreaterThanOrEqual(0.6);
  });

  it("la ficha chica de quien sale pierde el color, y la de quien baila no", async () => {
    let salieron = 0, bailan = 0;
    await jugar(18, [3], 7, false, ({ tintes, entrada }) => {
      // Mientras cabecean todos no se dice quién cayó.
      if (entrada.cabecean >= 0) return;
      const fuera = new Set(entrada.trompos.filter((x) => x.sale).map((x) => `P${x.id}`));
      for (const [nombre, tinte] of tintes) {
        if (fuera.has(nombre)) salieron++; else bailan++;
        expect(tinte, nombre).toBe(fuera.has(nombre) ? NOMBRE_SIN_COLOR : 0xffffff);
      }
    });
    expect(salieron).toBeGreaterThan(10);
    expect(bailan).toBeGreaterThan(100);
  });

  it("al 3D le llega quién tiene premio, así nadie que gana pone cara de perder", async () => {
    let premios: number[] = [];
    await jugar(10, [3, 6], 7, false, ({ entrada }) => { premios = entrada.trompos.filter((x) => x.premio).map((x) => x.id); });
    expect(premios).toEqual([3, 6]);
  });

  it("si alguien con premio sale antes del final, todas las salidas se ven igual: ninguna dice quién ganó hasta el cartel", async () => {
    const n = 70, ganan = Array.from({ length: 55 }, (_, i) => i), igual = new Set<string>();
    let conPremio = 0, apagables = 0, fin: number[] = [];
    expect(losQueLlegan(ganan, n).length).toBeLessThan(ganan.length);
    await jugar(n, ganan, 7, false, ({ pide, entrada }) => {
      if (entrada.golpe < 0) {
        // Nada le apaga el farolito a quien ya volvió, tenga premio o no: donde cuelga no hay nada que cuidar.
        const libre = pide.libre?.() ?? [];
        for (const s of pide.salen) if (s.neutra && momentoDe(pide.t - s.at, s).farol > 0.9) {
          const q = pide.donde(s.quien);
          if (!q) continue;
          if (entrada.cabecean > 0.6) apagables++;
          expect(libre.some((b) => q.x > b.x && q.x < b.x + b.w && q.arriba - 5 > b.y && q.arriba - 5 < b.y + b.h), `P${s.quien} a ${pide.t.toFixed(2)}`).toBe(false);
        }
        const fuera = entrada.trompos.filter((x) => x.sale && entrada.cabecean < 0);
        for (const x of fuera) igual.add(`premio ${x.premio}`);
        for (const s of pide.salen) if (!s.casi && !s.callada) {
          if (ganan.includes(s.quien)) conPremio++;
          const m = momentoDe(2, s);
          igual.add(`farol ${m.farol} ${m.estalla}`);
        }
      } else fin = pide.salen.filter((s) => momentoDe(pide.t - s.at, s).farol > 0.9).map((s) => s.quien);
    });
    expect(conPremio).toBeGreaterThan(0);
    expect(apagables).toBeGreaterThan(0);
    // Y se ve que su trompo ya volvió: el farolito, sin apagón.
    expect([...igual].sort()).toEqual(["farol 1 -1", "premio true"]);
    // Con el cartel, el farolito de quienes no ganaron. De todas esas personas y de nadie más.
    expect(fin.sort((a, b) => a - b)).toEqual(Array.from({ length: n - ganan.length }, (_, i) => ganan.length + i));
  });

  it("todos miran a quien tiene la luz y el nombre grande, y a nadie más", async () => {
    let miradas = 0, sinFicha = 0;
    for (const [n, parada] of [[40, true], [40, false], [12, true]] as const) await jugar(n, [3], 7, parada, ({ pide, entrada }) => {
      const luz = conLuz(pide);
      for (const o of entrada.miran ?? []) {
        miradas++;
        expect(luz, `${n} a ${pide.t.toFixed(2)}`).toContain(o.id);
      }
      if (pide.salen.some((s) => !pide.conFicha.has(s.quien) && momentoDe(pide.t - s.at, s).luz > 0)) sinFicha++;
      // Si alguien tiene la luz entera, la miran.
      if (pide.salen.some((s) => pide.conFicha.has(s.quien) && momentoDe(pide.t - s.at, s).luz === 1)) expect(entrada.miran?.length, `${n} a ${pide.t.toFixed(2)}`).toBeGreaterThan(0);
    });
    expect(miradas).toBeGreaterThan(100);
    // La prueba vale: hubo gente saliendo sin su nombre grande.
    expect(sinFicha).toBeGreaterThan(20);
  });

  it("sin el 3D y con doscientas personas, solo quienes entran en la ronda llevan farolito y cuidan su cara", async () => {
    let mas = 0, faroles = 0, fichas = 0;
    await jugar(200, [3], 7, true, ({ pide }) => {
      if (pide.t % 1 > 0.02) return;
      mas = Math.max(mas, Array.from({ length: 200 }, (_, i) => pide.donde(i)).filter((x) => x).length, (pide.libre?.() ?? []).length);
      faroles = Math.max(faroles, pide.salen.filter((s) => pide.donde(s.quien) && momentoDe(pide.t - s.at, s).farol > 0).length);
      fichas = Math.max(fichas, conLuz(pide).filter((i) => pide.donde(i)).length);
    }, false);
    expect(mas).toBeLessThanOrEqual(64);
    expect(faroles).toBeGreaterThan(20);
    expect(faroles).toBeLessThanOrEqual(62);
    expect(fichas).toBeGreaterThan(0);
  });

  it("en un celular, a cada persona que sale le cae su luz, y a las últimas ocho se les lee el nombre grande", async () => {
    for (const n of [8, 9, 10, 11, 12, 13, 14, 18, 40]) for (const semilla of n < 18 ? [7, 99, 4242] : [7, 99]) {
      let casi = false;
      const salieron: number[] = [], conLuzSuya = new Set<number>(), conNombre = new Set<number>();
      await jugar(n, [3], semilla, true, ({ pide }) => {
        casi ||= pide.salen.some((s) => s.casi);
        for (const s of pide.salen) if (!s.casi && !s.callada) {
          if (!salieron.includes(s.quien)) salieron.push(s.quien);
          if (pide.conFicha.has(s.quien) || pide.conHaz?.has(s.quien)) conLuzSuya.add(s.quien);
          if (pide.conFicha.has(s.quien)) conNombre.add(s.quien);
        }
      });
      // Con cuarenta, las primeras salen casi de a diez por segundo: alumbrarlas a todas no señalaría a nadie.
      expect((n > 18 ? salieron.slice(-8) : salieron).filter((i) => !conLuzSuya.has(i)), `${n} personas, ronda ${semilla}, sin luz`).toEqual([]);
      // Mientras alguien casi se sale, su ficha ocupa uno de los dos lugares casi dos segundos: ahí a dos o tres les queda la luz, sin el nombre.
      expect(salieron.slice(-8).filter((i) => !conNombre.has(i)).length, `${n} personas, ronda ${semilla}, sin nombre`).toBeLessThanOrEqual(casi ? 3 : 0);
    }
  });

  it("quien lleva el nombre grande es siempre alguien que se ve, también con más gente de la que entra", async () => {
    let conNombre = 0;
    await jugar(200, [150], 7, false, ({ pide }) => {
      for (const i of pide.conFicha) expect(i).toBeLessThan(60);
      conNombre = pide.conFicha.size;
    });
    expect(conNombre).toBeGreaterThan(3);
  });
});
