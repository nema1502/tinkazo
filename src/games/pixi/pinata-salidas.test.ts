// @vitest-environment jsdom
import { Container, Texture } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caja } from "./encuadre";
import type { CuadroDeSalidas } from "./salida-vista";

/** La piñata entera sin pantalla: se mira qué pide dibujar de cada salida y cómo quedan los nombres de quienes siguen. */
const casa = vi.hoisted(() => ({ estadio: null as unknown, cuadro: (_dt: number, _ahora: number): void => undefined, pide: null as CuadroDeSalidas | null, encima: false, puestos: new Map<number, number>() }));
vi.mock("./stage", async (de) => ({ ...(await de<object>()), mountPixi: async () => casa.estadio }));
vi.mock("../../sound", async (de) => ({ ...(await de<object>()), beep: () => undefined, fanfare: () => undefined }));
/** Las fichas grandes van en una esquina donde no hay nadie: ningún nombre queda debajo. O, con `encima`, donde van de verdad: cerca de su persona. */
vi.mock("./salida-vista", () => ({
  crearSalidas: () => ({
    cuadro(c: CuadroDeSalidas) {
      casa.pide = c;
      if (casa.encima) return fichasDeVerdad(c);
      return new Map<number, Caja>(c.salen.filter((s) => c.conFicha.has(s.quien) && momentoDe(c.t - s.at, s).luz > 0).map((s) => [s.quien, { x: 1200, y: 60, w: 20, h: 8 }]));
    },
  }),
}));

import type { Beacon } from "../../state";
import { Camera } from "./camera";
import { pinataPixi } from "./pinata";
import { PASE, conElPalo } from "./pinata-plan";
import { acercaHasta } from "./pinata-ronda";
import { POCAS, caraDe, lugarDeLaFicha, momentoDe, pisa } from "./salida";
import type { EntradaPinata, VistaPinata3D } from "../tres/pinata-3d-tipos";

function fichasDeVerdad(c: CuadroDeSalidas): Map<number, Caja> {
  const van = new Map<number, Caja>();
  for (const s of c.salen) {
    const q = c.conFicha.has(s.quien) && momentoDe(c.t - s.at, s).luz > 0 ? c.donde(s.quien) : null;
    if (!q) continue;
    const f = lugarDeLaFicha(q, 170, 52, c.zona, [{ ...c.contador, peso: 20 }, ...c.cuida(), ...[...van.values()].map((x) => ({ ...x, peso: 9 }))], 10, casa.puestos.get(s.quien));
    casa.puestos.set(s.quien, f.puesto);
    van.set(s.quien, f);
  }
  return van;
}

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Sol", "Mar", "Iris", "Hugo", "Rosa", "Tito", "Elsa", "Omar"];
/** Un nombre con menos opacidad que esta ya no se lee bien. */
const SE_LEE = 0.6;
interface Vista { t: number; nombres: Map<string, number>; pide: CuadroDeSalidas; dicho: string; cajas: Map<string, Caja>; contador: Container | undefined; cam: Camera }

/** Juega hasta un momento después del cartel y mira cada cuadro. */
async function jugar(semilla: number, ganan: readonly number[], mirar: (v: Vista) => void, o: { lista?: readonly string[]; parada?: boolean; vista?: VistaPinata3D } = {}): Promise<void> {
  let x = semilla, dicho = "";
  const cam = new Camera();
  const [w, h] = o.parada ? [390, 844] : [1280, 720], hud = new Container();
  casa.puestos.clear();
  const nada = (): void => undefined, chips: { nombre: string; chip: Container }[] = [];
  casa.estadio = {
    rng: () => (x = (x * 16807) % 2147483647) / 2147483647,
    cam, dark: true, bg: new Container(), scene: new Container(), hud, palabra: { decir: nada, viva: () => false, cuadro: nada, caja: () => null },
    sw: () => w, sh: () => h, u: () => 1, portrait: () => !!o.parada, top: () => 60, bottom: () => 60, piso: () => h - 60, color: () => 0xe93d9c,
    text: () => Object.assign(new Container(), { text: "", anchor: { set: nada }, style: {} }), chip: (nombre: string) => { const chip = new Container(); Object.defineProperties(chip, { width: { value: 90 }, height: { value: 24 } }); chips.push({ nombre, chip }); return chip; },
    face: () => Texture.EMPTY, crown: () => ({ at: nada }), mark: nada, decisivoEn: nada, breath: nada, despejarGanador: nada, cleanup: nada, onCleanup: nada, onResize: nada, ganadorEn: nada,
    say: (s: string) => void (dicho = s), run: (f: typeof casa.cuadro) => void (casa.cuadro = f),
  };
  await pinataPixi([...(o.lista ?? NOMBRES)], ganan, { randomness: "ab".repeat(32) } as unknown as Beacon, nada, o.vista ? () => o.vista as VistaPinata3D : undefined);
  for (let i = 1; i < 700; i++) {
    casa.cuadro(0.05, i * 50);
    if (casa.pide) mirar({ t: casa.pide.t, nombres: new Map(chips.filter((c) => c.chip.visible && !c.chip.destroyed).map((c) => [c.nombre, c.chip.alpha])), pide: casa.pide, dicho, cam, contador: hud.getChildByLabel("contador") ?? undefined,
      cajas: new Map(chips.filter((c) => c.chip.visible && !c.chip.destroyed).map((c) => [c.nombre, { x: c.chip.x, y: c.chip.y - 12, w: 90, h: 24 }])) });
  }
}

describe("las salidas de la piñata", () => {
  beforeEach(() => {
    casa.pide = null;
    casa.encima = false;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("los nombres de quienes siguen se leen siempre, también mientras a otra persona le toca", async () => {
    let conLuz = 0;
    await jugar(7, [2], ({ t, nombres, pide }) => {
      const luz = Math.max(0, ...pide.salen.filter((s) => pide.conFicha.has(s.quien)).map((s) => momentoDe(t - s.at, s).luz));
      if (luz < 1) return;
      conLuz++;
      const siguen = NOMBRES.filter((_, i) => !pide.salen.some((s) => s.quien === i));
      expect(siguen.filter((n) => (nombres.get(n) ?? 0) >= SE_LEE).length, `${t}`).toBeGreaterThan(0);
      for (const n of siguen) if (nombres.has(n)) expect(nombres.get(n), `${n} ${t}`).toBeGreaterThanOrEqual((siguen.length + pide.salen.filter((s) => t < s.at).length <= POCAS ? 1 - 1e-6 : SE_LEE));
    });
    expect(conLuz).toBeGreaterThan(20);
  });

  it("con el cartel, quien se quedó sin estrella también tiene su farolito, y quienes ganan nunca", async () => {
    for (const ganan of [[2], [2, 5]]) {
      let ultimo: CuadroDeSalidas | null = null;
      await jugar(11, ganan, ({ pide }) => { if (pide.salen.length) ultimo = { ...pide, salen: [...pide.salen] }; });
      const salieron = (ultimo as CuadroDeSalidas | null)?.salen.map((s) => s.quien).sort((a, b) => a - b);
      expect(salieron).toEqual(NOMBRES.map((_, i) => i).filter((i) => !ganan.includes(i)));
    }
  });

  it("el dulce que casi sale se asoma con la luz sobre su persona, y ninguna otra la tiene", async () => {
    let vistos = 0;
    for (let semilla = 1; semilla < 40 && vistos < 3; semilla++) {
      let dicho = false;
      await jugar(semilla * 7919, [2], (v) => {
        if (dicho || !/^¡Casi lo ataja|almost got one/.test(v.dicho)) return;
        dicho = true;
        vistos++;
        expect(v.pide.salen.filter((s) => momentoDe(v.t - s.at, s).luz > 0).map((s) => s.casi)).toEqual([true]);
      });
    }
    expect(vistos).toBe(3);
  });

  it("la ficha grande no borra el nombre de nadie que sigue, ni en un celular ni en una compu, y menos el de las últimas personas", async () => {
    casa.encima = true;
    const lista = [...NOMBRES, "Raúl", "Vera"];
    let miradas = 0, conPocas = 0;
    for (const parada of [true, false]) for (const semilla of [7, 99, 4242, 31337]) await jugar(semilla, [2], ({ t, nombres, pide, cajas }) => {
      const luz = pide.salen.filter((s) => pide.conFicha.has(s.quien) && momentoDe(t - s.at, s).luz >= 1);
      if (!luz.length) return;
      miradas++;
      const siguen = lista.filter((_, i) => !pide.salen.some((s) => s.quien === i && !s.casi) && !luz.some((s) => s.quien === i));
      if (siguen.length <= 3) conPocas++;
      for (const n of siguen) expect(nombres.get(n) ?? 0, `${n} a ${t.toFixed(2)} con ${semilla}`).toBeGreaterThanOrEqual(SE_LEE);
      const fichas = [...fichasDeVerdad(pide).values()];
      for (const n of siguen) for (const f of fichas) expect(pisa(cajas.get(n) as Caja, f), `${n} a ${t.toFixed(2)}`).toBeLessThan(0.2 * 90 * 24);
    }, { lista, parada });
    expect(miradas).toBeGreaterThan(100);
    expect(conPocas).toBeGreaterThan(5);
  });

  it("quien pega nunca está marcado como afuera: si le cae su dulce, el palo ya es de otra persona, y quien la abre sigue en juego", async () => {
    let pases = 0, abiertas = 0;
    for (const semilla of [7, 99, 4242, 31337]) for (const parada of [true, false]) {
      let e: EntradaPinata | null = null, abrio = false;
      const vista: VistaPinata3D = { frame: (x) => void (e = x), destruir: () => undefined, cajaParaDespejar: () => null, cajaDestacada: () => null, pantallaDe: () => null, dondeEsta: (i) => ({ x: 20 + 18 * i, arriba: 500, pie: 560, fila: 0 }) };
      await jugar(semilla, [2], ({ t, pide }) => {
        const r = (e as EntradaPinata | null)?.ronda;
        if (!r) return;
        pases = Math.max(pases, r.pases?.length ?? 0);
        const pega = conElPalo(r.pega, r.pases ?? [], t), suya = pide.salen.find((s) => s.quien === pega && !s.casi && !s.callada);
        // Le puede tocar, y verse que le cae: recién después lo da. Con el palo en alto para el que sigue, ya no lo tiene quien salió.
        if (suya) expect(t, `ronda ${semilla} a ${t.toFixed(2)}`).toBeLessThan(suya.at + PASE.da + 0.06);
        if (!abrio && (e as EntradaPinata | null)!.rotura >= 0) {
          abrio = true;
          abiertas++;
          expect(r.sale[pega]).toBe(-1);
        }
      }, { parada, vista });
    }
    expect(pases).toBeGreaterThan(0);
    expect(abiertas).toBe(8);
  });

  it("con doce personas en un celular, a cada una que sale le cae su luz, y casi a todas se les lee el nombre grande", async () => {
    const conLuz = new Set<string>(), conNombre = new Set<string>(), salieron = new Set<string>();
    for (const semilla of [7, 99, 4242]) await jugar(semilla, [2], ({ pide }) => {
      for (const s of pide.salen) if (!s.casi && !s.callada) {
        const quien = `${semilla} ${s.quien}`;
        salieron.add(quien);
        if (pide.conFicha.has(s.quien) || pide.conHaz?.has(s.quien)) conLuz.add(quien);
        if (pide.conFicha.has(s.quien)) conNombre.add(quien);
      }
    }, { parada: true });
    expect(salieron.size).toBe(30);
    expect(conLuz.size).toBe(30);
    expect(conNombre.size).toBeGreaterThanOrEqual(26);
  });

  it("en una pantalla parada entra toda la gente mientras le pegan: la cámara no se corre más de lo que sobra", async () => {
    // Hasta dónde llega quien está en la punta, y un margen chico: la cámara llega de a poco.
    const w = 390, h = 844, llega = w / 2 / acercaHasta(222, -122, w, h), margen = 8;
    let miradas = 0;
    for (const semilla of [7, 99, 4242]) await jugar(semilla, [2], ({ t, pide, cam }) => {
      if (t < 4 || !pide.salen.some((s) => t > s.at - 0.7 && t < s.at + s.llega && !s.callada)) return;
      miradas++;
      expect(cam.toScreen(w / 2 - llega, 0, w, h).x, `a ${t.toFixed(2)}`).toBeGreaterThan(-margen);
      expect(cam.toScreen(w / 2 + llega, 0, w, h).x, `a ${t.toFixed(2)}`).toBeLessThan(w + margen);
    }, { parada: true });
    expect(miradas).toBeGreaterThan(100);
  });

  it("late el número del contador, y la fila de marcas queda quieta: así se cuenta y no se sale de la pantalla", async () => {
    let late = 1;
    await jugar(7, [2], ({ contador }) => {
      const [cifra, marcas] = contador?.children ?? [];
      late = Math.max(late, cifra?.scale.x ?? 0);
      expect(contador?.scale.x).toBe(1);
      expect(marcas?.scale.x).toBe(1);
    }, { parada: true });
    expect(late).toBeGreaterThan(1.05);
  });

  it("en el 3D todos miran a quien tiene la luz y el nombre grande, aunque salgan más con esa persona", async () => {
    const lista = Array.from({ length: 40 }, (_, i) => `P${i}`);
    for (const parada of [true, false]) {
      const luz = new Set<number>();
      let entrada: EntradaPinata | null = null, miradas = 0, sinFicha = 0;
      const vista: VistaPinata3D = { frame: (e) => void (entrada = e), destruir: () => undefined, cajaParaDespejar: () => null, cajaDestacada: () => null, pantallaDe: () => null, dondeEsta: (i) => (i < 19 ? { x: 20 + 18 * i, arriba: 500, pie: 560, fila: 0 } : null) };
      await jugar(7, [2], ({ t, pide }) => {
        luz.clear();
        for (const s of pide.salen) if (momentoDe(t - s.at, s).luz > 0) { if (pide.conFicha.has(s.quien)) luz.add(s.quien); else sinFicha++; }
        for (const o of (entrada as EntradaPinata | null)?.ronda.miran ?? []) {
          miradas++;
          expect([...luz], `a ${t.toFixed(2)}`).toContain(o.id);
        }
      }, { lista, parada, vista });
      expect(miradas).toBeGreaterThan(20);
      expect(sinFicha).toBeGreaterThan(20);
    }
  });

  it("cuando se abre, ningún farolito le tapa la cara a quien gana, tampoco en las filas de atrás de un celular", async () => {
    const ganan = [2, 7, 9, 10, 11];
    let miradas = 0;
    for (const semilla of [7, 99]) await jugar(semilla, ganan, ({ t, pide }) => {
      const libre = pide.libre?.() ?? [];
      for (const i of ganan) {
        const q = pide.donde(i);
        if (!q) continue;
        const c = caraDe(q), x = c.x + c.w / 2, y = c.y + c.h / 2;
        miradas++;
        expect(libre.some((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h), `${NOMBRES[i]} a ${t.toFixed(2)}`).toBe(true);
      }
    }, { parada: true });
    expect(miradas).toBeGreaterThan(1000);
  });
});
