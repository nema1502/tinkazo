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
import { acercaHasta } from "./pinata-ronda";
import { POCAS, lugarDeLaFicha, momentoDe, pisa } from "./salida";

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
async function jugar(semilla: number, ganan: readonly number[], mirar: (v: Vista) => void, o: { lista?: readonly string[]; parada?: boolean } = {}): Promise<void> {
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
  await pinataPixi([...(o.lista ?? NOMBRES)], ganan, { randomness: "ab".repeat(32) } as unknown as Beacon, nada);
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

  it("quien pega ataja el suyo recién con el último palo: nadie sigue dando palos después de salir", async () => {
    let salio = 0;
    for (const semilla of [7, 99, 4242]) {
      // Quien pega es siempre la misma persona: sale de los nombres.
      const pega = NOMBRES.join("|").split("").reduce((a, ch) => (Math.imul(a, 31) + ch.charCodeAt(0)) >>> 0, 7) % NOMBRES.length, horas = new Map<number, number>();
      await jugar(semilla, [(pega + 1) % NOMBRES.length], ({ t, pide }) => { for (const s of pide.salen) if (!s.casi && !s.callada && t >= s.at) horas.set(s.quien, s.at); });
      const suya = horas.get(pega);
      if (suya === undefined) continue;
      salio++;
      expect(suya).toBeGreaterThanOrEqual(Math.max(...horas.values()) - 1e-6);
    }
    expect(salio).toBeGreaterThan(0);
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
});
