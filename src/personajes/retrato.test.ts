// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Encargo, Estudio } from "../games/tres/gente/estudio";
import { clave, type Clave } from "./clave";

/** Un estudio de mentira: anota qué se le pide, y tarda lo que se le diga. */
const banco = vi.hoisted(() => ({ vez: 0, pasadas: [] as { quienes: string[]; lado: number; fino: boolean | undefined; oro: boolean[] }[], prendedores: [] as (string | null)[], sinPieza: false, piezas: 0, mezcladas: 0, abiertos: 0, sueltos: 0, sinPlaca: 0, vacios: 0, tarda: 1, moldea: 0, hora: 0, caben: 8, moldeados: [] as [string, boolean][], traidos: [] as string[], alMoldear: null as (() => void) | null }));
vi.mock("../games/tres/gente/estudio", () => ({
  abrirEstudio: (): Estudio | null => {
    banco.abiertos++;
    const vez = banco.vez;
    if (banco.sinPlaca-- > 0) return null;
    return {
      caben: () => banco.caben,
      calentar: async () => undefined,
      traer: async (ks) => {
        await new Promise((listo) => setTimeout(listo));
        banco.traidos.push(...ks.map((k) => `${k} ${banco.moldeados.some(([m]) => m === k) ? "tarde" : "antes"}`));
      },
      traerPrendedor: async () => {
        banco.piezas++;
        return !banco.sinPieza;
      },
      moldear(k: Clave, fino: boolean) {
        banco.moldeados.push([k, fino]);
        banco.hora += fino ? banco.moldea : banco.moldea / 5;
        banco.alMoldear?.();
      },
      retratar(encargos: readonly Encargo[], lado: number, fino?: boolean) {
        banco.prendedores.push(...encargos.map((e) => (e.prendedor ? `${e.clave} ${e.prendedor}` : null)));
        if (new Set(encargos.map((e) => !e.prendedor)).size > 1) banco.mezcladas++;
        banco.pasadas.push({ quienes: encargos.map((e) => e.clave), lado, fino, oro: encargos.map((e) => e.oro) });
        banco.hora += banco.tarda * encargos.length;
        const vacio = banco.vacios-- > 0;
        return encargos.map(() => (vacio ? null : Object.assign(document.createElement("canvas"), { width: lado, height: lado })));
      },
      // El de una prueba anterior se suelta solo un rato después: ese no cuenta en la que sigue.
      soltar: () => void (vez === banco.vez && banco.sueltos++),
    };
  },
}));

type Modulo = typeof import("./retrato");
let m: Modulo;
const nombres = (n: number): (Clave | null)[] => Array.from({ length: n }, (_, i) => clave(`Persona ${i}`));
const llegan = (que: () => void): Promise<void> => vi.waitFor(que, { timeout: 5000, interval: 5 });

beforeEach(async () => {
  banco.vez++;
  Object.assign(banco, { pasadas: [], prendedores: [], sinPieza: false, piezas: 0, mezcladas: 0, abiertos: 0, sueltos: 0, sinPlaca: 0, vacios: 0, tarda: 1, moldea: 0, hora: 0, caben: 8, moldeados: [], traidos: [], alMoldear: null });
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

  it("prepara la lista entera en su orden, hasta el tope, y otra lista reemplaza lo que faltaba", async () => {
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

  it("con más gente de la que entra van todos en chico: con 251 no le falta a nadie, y los nítidos de la lista no sacan a ninguno", async () => {
    const lista = nombres(m.TODOS + 1), estan = m.prepararRetratosDe(lista);
    expect(estan()).toBe(false);
    await llegan(() => expect(estan()).toBe(true));
    expect(lista.every((k) => m.retratoListo(k)?.width === m.LADO_CHICO)).toBe(true);
    // Lo que pide un renglón es el nítido, y desde ahí es el que se usa.
    const [r] = await m.pedirRetratos([lista[0] ?? null]);
    expect(r?.width).toBe(m.LADO);
    expect(m.retratoListo(lista[0] ?? null)).toBe(r);
    await m.pedirRetratos(nombres(400).slice(m.TODOS + 1));
    expect(lista.every((k) => m.retratoListo(k) !== null)).toBe(true);
  });

  it("con cientos, a quien gana se le abre el suyo nítido, sin dibujar a nadie de nuevo y sin que se note en el juego", async () => {
    // Comprimir y abrir, de mentira: acá no hay con qué.
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, f) {
      f(new Blob([`de ${this.width}`]));
    });
    vi.stubGlobal("createImageBitmap", async () => ({ close: () => undefined }));
    const lista = nombres(m.TODOS + 1), estan = m.prepararRetratosDe(lista);
    await llegan(() => expect(estan()).toBe(true));
    // Se dibujan nítidos y se guardan en chico.
    expect(new Set(banco.pasadas.map((p) => p.lado))).toEqual(new Set([m.LADO]));
    const antes = banco.pasadas.length, gana = lista[200] ?? null;
    expect(m.retratoListo(gana)?.width).toBe(m.LADO_CHICO);
    await m.abrirNitidos([gana, null, clave("Alguien que no estaba")]);
    expect(m.retratoNitido(gana)?.width).toBe(m.LADO);
    // En el juego va igual que todos: una cara más nítida que las otras diría quién gana.
    expect(lista.every((k) => m.retratoListo(k)?.width === m.LADO_CHICO)).toBe(true);
    expect(banco.pasadas).toHaveLength(antes);
    // Si no se pudo abrir, queda el chico.
    vi.stubGlobal("createImageBitmap", async () => { throw new Error("no se pudo"); });
    await m.abrirNitidos([lista[1] ?? null]);
    expect(m.retratoNitido(lista[1] ?? null)?.width).toBe(m.LADO_CHICO);
    vi.unstubAllGlobals();
  });

  it("avisa que ya están, o que no van a estar: donde no van, si el aparato va lento o con más gente de la que entra", async () => {
    const pocos = m.prepararRetratosDe(nombres(9));
    expect(pocos()).toBe(false);
    await llegan(() => expect(pocos()).toBe(true));
    expect(m.prepararRetratosDe(nombres(m.MUCHOS + 1))()).toBe(true);
    m.cuandoSePuede(() => true, () => false);
    expect(m.prepararRetratosDe(nombres(9))()).toBe(true);
  });

  it("con el prendedor es otro retrato: no se mezcla con el de siempre, ni en lo guardado ni en la fila", async () => {
    const [ana, beto] = nombres(2), con = m.pedirRetratos([ana ?? null], { prendedor: true }), sin = m.pedirRetratos([ana ?? null, beto ?? null]);
    const [[suyo], [deSiempre]] = await Promise.all([con, sin]);
    expect(suyo).not.toBe(deSiempre);
    expect(banco.prendedores.filter(Boolean)).toEqual([`${ana} true`]);
    expect(banco.prendedores).toHaveLength(3);
    // Los juegos, el video y la lista preguntan sin decir nada: les toca el de siempre.
    expect(m.retratoListo(ana ?? null)).toBe(deSiempre);
    expect(m.retratoDeLaLista(ana ?? null)).toBe(deSiempre);
    expect(m.retratoListo(ana ?? null, { prendedor: true })).toBe(suyo);
    // Quien todavía no lo tiene con prendedor no recibe otro creyendo que sí.
    expect(m.retratoListo(beto ?? null, { prendedor: true })).toBeNull();
  });

  it("el del prendedor cuesta más y no dice cómo va el aparato: por él nadie se queda sin retrato, y no viaja mezclado", async () => {
    const [ana, beto] = nombres(2);
    // Una primera pasada común, sin medida todavía, y después el lento.
    await m.pedirRetratos([ana ?? null]);
    banco.tarda = 900;
    expect((await m.pedirRetratos([ana ?? null], { prendedor: true })).every(Boolean)).toBe(true);
    expect((await m.pedirRetratos([beto ?? null], { prendedor: true })).every(Boolean)).toBe(true);
    expect(m.hayRetratos()).toBe(true);
    expect(m.retratoListo(ana ?? null)).not.toBeNull();
    // Los de siempre siguen yendo de a varios, y el del prendedor en su propia pasada.
    banco.tarda = 1;
    await m.pedirRetratos(nombres(30));
    banco.pasadas = [];
    const otros = Array.from({ length: 4 }, (_, i) => clave(`Otra ${i}`));
    await Promise.all([m.pedirRetratos(otros), m.pedirRetratos(otros.slice(0, 1), { prendedor: true })]);
    expect(banco.pasadas.map((p) => p.quienes.length).sort()).toEqual([1, 4]);
    expect(banco.mezcladas).toBe(0);
  });

  it("sin pedirlo, el prendedor no baja. En dorado y en los chicos de los juegos no va nunca", async () => {
    await m.pedirRetratos(nombres(3));
    await m.pedirRetratos(nombres(1), { vista: "entero", pose: "gana", oro: true, lado: 512, ya: true, prendedor: true });
    await m.pedirRetratos(nombres(1), { lado: m.LADO_CHICO, prendedor: true });
    expect(banco.piezas).toBe(0);
    expect(banco.prendedores.every((p) => p === null)).toBe(true);
  });

  it("si el prendedor no baja, quien lo pidió recibe que no, y los demás tienen su retrato igual", async () => {
    banco.sinPieza = true;
    const quienes = nombres(3), [con, sin] = await Promise.all([m.pedirRetratos(quienes.slice(0, 1), { prendedor: true }), m.pedirRetratos(quienes)]);
    expect(con).toEqual([null]);
    expect(sin.every(Boolean)).toBe(true);
    expect(m.hayRetratos()).toBe(true);
    // Cuando hay internet, baja.
    banco.sinPieza = false;
    expect((await m.pedirRetratos(quienes.slice(0, 1), { prendedor: true })).every(Boolean)).toBe(true);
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

  it("lo que se pidió ya sale en el orden en que se pidió: quien ganó no espera a los demás, aunque el 3D tarde en abrir", async () => {
    m.cuandoSePuede(() => false, () => true);
    m.prepararRetratosDe(nombres(4));
    const gano = clave("Nora Flores"), otros = Array.from({ length: 9 }, (_, i) => clave(`Otra ${i}`));
    await Promise.all([m.pedirRetratos([gano], { vista: "entero", oro: true, lado: 512, ya: true }), m.pedirRetratos(otros, { ya: true }), m.pedirRetratos([gano], { ya: true })]);
    expect(banco.pasadas.flatMap((p) => p.quienes)).toEqual([gano, ...otros, gano]);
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

  it("en un aparato justo, lo que se pide ya también va con menos detalle: el final no se traba", async () => {
    banco.moldea = 200;
    await m.pedirRetratos(nombres(12));
    banco.moldeados = [];
    const [r] = await m.pedirRetratos(nombres(1), { vista: "entero", pose: "gana", oro: true, lado: 512, ya: true });
    expect(r).not.toBeNull();
    expect(banco.moldeados.map(([, fino]) => fino)).toEqual([false]);
    expect(banco.pasadas.at(-1)?.fino).toBe(false);
  });

  it("los del final se hacen aunque el aparato vaya lento, y aunque ya se hayan dejado los de la lista", async () => {
    banco.tarda = 400;
    expect((await m.pedirRetratos(nombres(12))).every((r) => r === null)).toBe(true);
    expect(m.hayRetratos()).toBe(false);
    expect((await m.pedirRetratos(nombres(3), { ya: true })).every(Boolean)).toBe(true);
    // Son de esa pantalla: en la lista sigue sin tenerlo nadie.
    expect(nombres(3).every((k) => m.retratoListo(k) !== null && m.retratoDeLaLista(k) === null)).toBe(true);
    expect((await m.pedirRetratos(nombres(1), { vista: "entero", pose: "gana", oro: true, lado: 512, ya: true })).every(Boolean)).toBe(true);
  });

  it("en un aparato flojo van con menos detalle desde el primero, y con el doble de paciencia", async () => {
    m.cuandoSePuede(() => true, () => true, () => false, () => true);
    banco.tarda = 250;
    expect((await m.pedirRetratos(nombres(12))).every(Boolean)).toBe(true);
    expect(banco.moldeados.every(([, fino]) => !fino)).toBe(true);
    expect(banco.pasadas.every((p) => p.fino === false)).toBe(true);
    // Van de a uno: lo que traba la página es la pasada entera.
    expect(banco.pasadas.at(-1)?.quienes).toHaveLength(1);
    // Quien ganó se ve grande: con todo el detalle, si moldear no tarda.
    await m.pedirRetratos(nombres(1), { vista: "entero", pose: "gana", oro: true, lado: 512, ya: true });
    expect(banco.pasadas.at(-1)?.fino).toBe(true);
  });

  it("si la placa falló, enseguida se vuelve a probar, y si sigue mal cada vez con más aire: no queda dicho que no para siempre", async () => {
    const espera = vi.spyOn(globalThis, "setTimeout");
    // La primera vez se prueba dos veces seguidas antes de dejarlos, y después de a una.
    const falla = async (ms: number, veces = 1): Promise<void> => {
      banco.sinPlaca = veces;
      espera.mockClear();
      expect(await m.pedirRetratos(nombres(2))).toEqual([null, null]);
      expect(m.hayRetratos()).toBe(false);
      const vuelve = espera.mock.calls.find(([, cuanto]) => cuanto === ms)?.[0] as () => void;
      vuelve();
    };
    await falla(4_000, 2);
    await falla(12_000);
    await falla(60_000);
    await falla(60_000);
    expect((await m.pedirRetratos(nombres(2))).every(Boolean)).toBe(true);
  });

  it("si se empieza a sortear mientras se moldea, no se dibuja, y después sigue con todos", async () => {
    let si = true;
    banco.moldea = 20;
    m.cuandoSePuede(() => si, () => true);
    banco.alMoldear = () => {
      if (banco.moldeados.length === 2) si = false;
    };
    const pedido = m.pedirRetratos(nombres(3));
    // El estudio de la prueba anterior se suelta por su reloj, y puede caer acá: se espera a que este haya moldeado.
    await llegan(() => {
      expect(banco.moldeados.length).toBeGreaterThanOrEqual(2);
      expect(banco.sueltos).toBeGreaterThan(0);
    });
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

  it("aunque en la placa entren muchos, no van más de ocho juntos: una pasada larga traba la página", async () => {
    banco.caben = 64;
    await m.pedirRetratos(nombres(100));
    expect(Math.max(...banco.pasadas.map((p) => p.quienes.length))).toBe(8);
  });

  it("si empieza otro sorteo, lo que se pidió ya se suelta sin dibujar: los cuadros son del juego", async () => {
    let corre = false;
    banco.moldea = 20;
    m.cuandoSePuede(() => !corre, () => true, () => corre);
    banco.alMoldear = () => void (corre = true);
    expect(await m.pedirRetratos(nombres(3), { ya: true, lado: 512 })).toEqual([null, null, null]);
    expect(banco.pasadas).toEqual([]);
    expect(banco.moldeados).toHaveLength(1);
    // Y con el sorteo corriendo ni se empieza.
    expect(await m.pedirRetratos(nombres(3), { ya: true })).toEqual([null, null, null]);
    expect(banco.moldeados).toHaveLength(1);
    corre = false;
    banco.alMoldear = null;
    expect((await m.pedirRetratos(nombres(3), { ya: true })).every(Boolean)).toBe(true);
  });

  it("un dorado del tamaño de la lista no ocupa el lugar de los de la lista", async () => {
    await m.pedirRetratos(nombres(3), { oro: true, ya: true });
    expect(m.RETRATOS.ocupa()).toBe(0);
  });

  it("con nombres que llegan de a uno también se nota que el aparato va lento, y se dejan todos", async () => {
    const seFueron = vi.fn();
    banco.tarda = 400;
    m.alDejarlos(seFueron);
    const [a = null, b = null, c = null] = nombres(3);
    for (const k of [a, b]) {
      expect((await m.pedirRetratos([k]))[0]).not.toBeNull();
      m.soltarElEstudio();
    }
    expect(seFueron).not.toHaveBeenCalled();
    expect(await m.pedirRetratos([c])).toEqual([null]);
    expect(m.hayRetratos()).toBe(false);
    // Los que ya estaban no quedan: media lista de cada uno se vería rota.
    expect([a, b].map((k) => m.retratoListo(k))).toEqual([null, null]);
    expect(seFueron).toHaveBeenCalledTimes(1);
  });

  it("los de una lista entera entran en lo que se guarda, y nunca pasa del tope", async () => {
    await m.pedirRetratos(nombres(m.TODOS));
    expect(m.RETRATOS.ocupa()).toBe(m.TODOS * m.LADO * m.LADO * 4);
    expect(m.RETRATOS.ocupa()).toBeLessThan(m.RETRATOS.tope);
    await m.pedirRetratos(nombres(320));
    expect(m.RETRATOS.ocupa()).toBeLessThanOrEqual(m.RETRATOS.tope);
  });

});

describe("si el 3D no baja", () => {
  /** Cada pedido del 3D, contestado como diga `baja`. Los relojes largos se guardan para adelantarlos. */
  const red = { baja: false, pedidos: 0, hay: true };
  let largos: { ms: number; f: () => void }[] = [];
  const alRato = async (): Promise<void> => {
    largos.shift()?.f();
    await quieto();
  };
  /** Deja que la página haga lo que tenía pendiente. */
  const quieto = (): Promise<void> => new Promise((listo) => ponerReloj(listo, 60));
  const ponerReloj = globalThis.setTimeout;

  beforeEach(async () => {
    Object.assign(red, { baja: false, pedidos: 0, hay: true });
    largos = [];
    vi.stubGlobal("setTimeout", (f: () => void, ms = 0) => (ms >= 2000 && ms !== 4000 ? largos.push({ ms, f }) + 1e6 : ponerReloj(f, ms)));
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => red.hay);
    vi.resetModules();
    vi.doMock("../carga-opcional", () => ({ cargaOpcional: async (c: Promise<unknown>) => {
      red.pedidos++;
      const m = await c;
      return red.baja ? m : undefined;
    } }));
    m = await import("./retrato");
  });
  afterEach(async () => {
    // Lo que quedó esperando internet termina acá, y no en la prueba que sigue.
    red.baja = true;
    dispatchEvent(new Event("online"));
    await quieto();
    vi.doUnmock("../carga-opcional");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("se prueba de nuevo al rato, y los que esperaban reciben su retrato", async () => {
    const van = m.pedirRetratos(nombres(3));
    await quieto();
    expect([red.pedidos, largos.map((l) => l.ms)]).toEqual([1, [2000]]);
    expect(m.hayRetratos()).toBe(true);
    red.baja = true;
    await alRato();
    expect((await van).every(Boolean)).toBe(true);
    expect(red.pedidos).toBe(2);
  });

  it("sin internet no se gasta en probar: espera a que vuelva, y ahí lo pide", async () => {
    red.hay = false;
    const van = m.pedirRetratos(nombres(3));
    await quieto();
    expect([red.pedidos, largos]).toEqual([1, []]);
    Object.assign(red, { hay: true, baja: true });
    dispatchEvent(new Event("online"));
    expect((await van).every(Boolean)).toBe(true);
    // Volver a oírlo no pide nada de más.
    dispatchEvent(new Event("online"));
    await quieto();
    expect(red.pedidos).toBe(2);
  });

  it("si vuelve internet antes de la próxima vez, no se espera el resto ni se prueba dos veces", async () => {
    const van = m.pedirRetratos(nombres(2));
    await quieto();
    red.baja = true;
    dispatchEvent(new Event("online"));
    expect((await van).every(Boolean)).toBe(true);
    await alRato();
    expect(red.pedidos).toBe(2);
  });

  it("mientras tanto nadie espera: lo que está a la vista va con la figura en el acto, y el sorteo no se demora", async () => {
    void m.pedirRetratos(nombres(2));
    const yaPedido = m.pedirRetratos(nombres(2), { ya: true, vista: "entero" });
    await quieto();
    expect(await yaPedido).toEqual([null, null]);
    expect(await m.pedirRetratos(nombres(2), { ya: true })).toEqual([null, null]);
    expect(m.prepararRetratosDe(nombres(9))()).toBe(true);
    expect(red.pedidos).toBe(1);
  });

  it("después de varias veces con internet se deja, sin avisar de nada: queda la figura", async () => {
    const van = m.pedirRetratos(nombres(2));
    await quieto();
    const esperas: number[] = [];
    while (esperas.length < 4) {
      esperas.push(largos[0]?.ms ?? 0);
      await alRato();
    }
    expect(esperas).toEqual([2000, 6000, 20000, 60000]);
    expect([await van, red.pedidos, m.hayRetratos()]).toEqual([[null, null], 5, false]);
    dispatchEvent(new Event("online"));
    await quieto();
    expect(red.pedidos).toBe(5);
    // Pero no queda dicho para siempre: al minuto, lo que se pida se vuelve a probar.
    await alRato();
    expect(m.hayRetratos()).toBe(true);
  });
});
