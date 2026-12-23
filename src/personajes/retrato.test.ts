// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Encargo, Estudio } from "../games/tres/gente/estudio";
import { clave, type Clave } from "./clave";

/** Un estudio de mentira: anota qué se le pide, y tarda lo que se le diga. */
const banco = vi.hoisted(() => ({ pasadas: [] as { quienes: string[]; lado: number; fino: boolean | undefined; oro: boolean[] }[], abiertos: 0, sueltos: 0, sinPlaca: 0, vacios: 0, tarda: 1, moldea: 0, hora: 0, moldeados: [] as [string, boolean][], traidos: [] as string[], alMoldear: null as (() => void) | null }));
vi.mock("../games/tres/gente/estudio", () => ({
  abrirEstudio: (): Estudio | null => {
    banco.abiertos++;
    if (banco.sinPlaca-- > 0) return null;
    return {
      caben: () => 8,
      calentar: async () => undefined,
      traer: async (ks) => {
        await new Promise((listo) => setTimeout(listo));
        banco.traidos.push(...ks.map((k) => `${k} ${banco.moldeados.some(([m]) => m === k) ? "tarde" : "antes"}`));
      },
      moldear(k: Clave, fino: boolean) {
        banco.moldeados.push([k, fino]);
        banco.hora += fino ? banco.moldea : banco.moldea / 5;
        banco.alMoldear?.();
      },
      retratar(encargos: readonly Encargo[], lado: number, fino?: boolean) {
        banco.pasadas.push({ quienes: encargos.map((e) => e.clave), lado, fino, oro: encargos.map((e) => e.oro) });
        banco.hora += banco.tarda * encargos.length;
        const vacio = banco.vacios-- > 0;
        return encargos.map(() => (vacio ? null : Object.assign(document.createElement("canvas"), { width: lado, height: lado })));
      },
      soltar: () => void banco.sueltos++,
    };
  },
}));

type Modulo = typeof import("./retrato");
let m: Modulo;
const nombres = (n: number): (Clave | null)[] => Array.from({ length: n }, (_, i) => clave(`Persona ${i}`));
const llegan = (que: () => void): Promise<void> => vi.waitFor(que, { timeout: 5000, interval: 5 });

beforeEach(async () => {
  Object.assign(banco, { pasadas: [], abiertos: 0, sueltos: 0, sinPlaca: 0, vacios: 0, tarda: 1, moldea: 0, hora: 0, moldeados: [], traidos: [], alMoldear: null });
  vi.resetModules();
  vi.spyOn(performance, "now").mockImplementation(() => banco.hora);
  m = await import("./retrato");
});

describe("los retratos", () => {
  it("da a cada quien el suyo, en su orden, y lo guarda para la próxima", async () => {
    const quienes = [...nombres(6), null], r = await m.pedirRetratos(quienes);
    expect(r).toHaveLength(7);
    expect(r[6]).toBeNull();
    expect(new Set(r.slice(0, 6)).size).toBe(6);
    quienes.forEach((k, i) => expect(m.retratoListo(k)).toBe(r[i]));
    const antes = banco.pasadas.length;
    expect(await m.pedirRetratos(quienes)).toEqual(r);
    expect(banco.pasadas).toHaveLength(antes);
  });

  it("lo que alguien lleva hecho a medida llega antes de moldearlo: su retrato se hace una sola vez", async () => {
    await m.pedirRetratos(nombres(3));
    expect(banco.traidos).toEqual(nombres(3).map((k) => `${k} antes`));
  });

  it("se hacen de a varios en un solo contexto, y no uno por persona", async () => {
    await m.pedirRetratos(nombres(60));
    expect(banco.abiertos).toBe(1);
    expect(banco.pasadas.length).toBeLessThan(16);
  });

  it("prepara la lista entera en su orden, hasta doscientos, y otra lista reemplaza lo que faltaba", async () => {
    let si = false;
    m.cuandoSePuede(() => si, () => true);
    m.prepararRetratosDe(nombres(900));
    const otra = Array.from({ length: 5 }, (_, i) => clave(`Otra ${i}`));
    m.prepararRetratosDe(otra);
    si = true;
    m.prepararRetratosDe(otra);
    await llegan(() => expect(m.retratoListo(otra[4] ?? null)).not.toBeNull());
    expect(banco.pasadas.flatMap((p) => p.quienes)).toEqual(otra);
    m.prepararRetratosDe(nombres(900));
    await llegan(() => expect(m.retratoListo(nombres(m.TODOS)[m.TODOS - 1] ?? null)).not.toBeNull());
    expect(banco.pasadas.flatMap((p) => p.quienes)).toEqual([...otra, ...nombres(m.TODOS)]);
  });

  it("no dibuja mientras se sortea, y sigue cuando termina", async () => {
    let si = false;
    m.cuandoSePuede(() => si, () => true);
    const pedido = m.pedirRetratos(nombres(3));
    await new Promise((r) => setTimeout(r, 60));
    expect(banco.pasadas).toEqual([]);
    si = true;
    await m.pedirRetratos(nombres(4));
    expect((await pedido).every(Boolean)).toBe(true);
  });

  it("lo que alguien está esperando va primero, también con el juego a la vista", async () => {
    m.cuandoSePuede(() => false, () => true);
    m.prepararRetratosDe(nombres(30));
    const gano = clave("Nora Flores"), [r] = await m.pedirRetratos([gano], { vista: "entero", pose: "gana", oro: true, lado: 512, ya: true });
    expect(r?.width).toBe(512);
    expect(banco.pasadas).toEqual([{ quienes: [gano], lado: 512, fino: true, oro: [true] }]);
    // El dorado no queda guardado como el retrato de siempre.
    expect(m.retratoListo(gano)).toBeNull();
  });

  it("donde no van contesta enseguida, sin bajar nada", async () => {
    m.cuandoSePuede(() => true, () => false);
    expect(await m.pedirRetratos(nombres(3))).toEqual([null, null, null]);
    m.prepararRetratosDe(nombres(3));
    expect(banco.abiertos).toBe(0);
  });

  it("si el aparato va lento no muestra a nadie a medias: queda la figura de todos", async () => {
    banco.tarda = 400;
    expect((await m.pedirRetratos(nombres(12))).every((r) => r === null)).toBe(true);
    expect(nombres(12).every((k) => m.retratoListo(k) === null)).toBe(true);
    expect(m.hayRetratos()).toBe(false);
    expect(banco.sueltos).toBe(1);
  });

  it("si dibujar va justo, sigue de a menos", async () => {
    banco.tarda = 70;
    expect((await m.pedirRetratos(nombres(20))).every(Boolean)).toBe(true);
    expect(banco.pasadas.at(-1)?.quienes).toHaveLength(1);
  });

  it("se moldea a cada uno por separado, antes de dibujarlos juntos: ninguno frena la página por los demás", async () => {
    banco.moldea = 20;
    const paso: string[] = [], quienes = nombres(3);
    // Lo que la página tenía para hacer corre entre uno y otro, y no después de todos.
    banco.alMoldear = () => {
      paso.push("moldea");
      setTimeout(() => paso.push(banco.pasadas.length ? "ya dibujó" : "respira"), 0);
    };
    await m.pedirRetratos(quienes);
    expect(paso).toEqual(["moldea", "respira", "moldea", "respira", "moldea", "respira"]);
    expect(banco.moldeados.map(([k]) => k)).toEqual(quienes);
    expect(banco.pasadas).toHaveLength(1);
  });

  it("si moldear va lento, a la segunda vez siguen con menos detalle", async () => {
    banco.moldea = 200;
    expect((await m.pedirRetratos(nombres(12))).every(Boolean)).toBe(true);
    expect(banco.moldeados.map(([, fino]) => fino)).toEqual([true, true, ...Array<boolean>(10).fill(false)]);
    expect(banco.pasadas.every((p) => p.fino === false)).toBe(true);
  });

  it("si se empieza a sortear mientras se moldea, no se dibuja, y después sigue con todos", async () => {
    let si = true;
    banco.moldea = 20;
    m.cuandoSePuede(() => si, () => true);
    banco.alMoldear = () => {
      if (banco.moldeados.length === 2) si = false;
    };
    const pedido = m.pedirRetratos(nombres(3));
    await llegan(() => expect(banco.sueltos).toBe(1));
    expect(banco.pasadas).toEqual([]);
    expect(banco.moldeados).toHaveLength(2);
    banco.alMoldear = null;
    si = true;
    expect((await pedido).every(Boolean)).toBe(true);
  });

  it("quien pide lo mismo mientras se moldea también lo recibe, y otra lista no lo deja esperando", async () => {
    const [ana = null] = nombres(1);
    let otro: Promise<unknown> | undefined;
    banco.moldea = 20;
    m.prepararRetratosDe([ana]);
    banco.alMoldear = () => {
      banco.alMoldear = null;
      m.prepararRetratosDe([]);
      otro = m.pedirRetratos([ana]);
    };
    await llegan(() => expect(otro).toBeDefined());
    expect(await otro).toEqual([m.retratoListo(ana)]);
    expect(m.retratoListo(ana)).not.toBeNull();
  });

  it("si la placa falla una vez prueba de nuevo, y si falla otra lo deja", async () => {
    banco.vacios = 1;
    expect((await m.pedirRetratos(nombres(2))).every(Boolean)).toBe(true);
    expect(banco.abiertos).toBe(2);
    vi.resetModules();
    m = await import("./retrato");
    banco.sinPlaca = 2;
    expect(await m.pedirRetratos(nombres(2))).toEqual([null, null]);
    expect(m.hayRetratos()).toBe(false);
  });

  it("doscientos entran en lo que se guarda, y nunca pasa del tope", async () => {
    await m.pedirRetratos(nombres(m.TODOS));
    expect(m.RETRATOS.ocupa()).toBe(m.TODOS * m.LADO * m.LADO * 4);
    expect(m.RETRATOS.ocupa()).toBeLessThan(m.RETRATOS.tope);
    await m.pedirRetratos(nombres(320));
    expect(m.RETRATOS.ocupa()).toBeLessThanOrEqual(m.RETRATOS.tope);
  });
});
