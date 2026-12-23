// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El QR de quien mira desde el resultado en grande (`pantalla.ts`, el botón del espectador): con una campaña lleva la
 * marca de que la sala muestra todos los premios en un solo show (`c: 1`), como el de la espera, y el celular que lo
 * escanea encadena los giros de la ruleta igual que la sala (issue 424). Con el sorteo de a uno, sin la marca. Sin guardar
 * todavía, con la marca de que la sala ya mostró quién gana (`f: 1`, issue 573).
 */

const h = vi.hoisted(() => ({
  campana: false,
  preguntas: [] as unknown[][],
  datos: null as Record<string, unknown> | null,
  /** Lo que da el servicio al pedir un enlace que puede cambiar. */
  nuevo: null as Record<string, unknown> | null,
  pedidos: [] as string[],
  panel: [] as unknown[][],
}));

vi.mock("../enlace-corto", () => ({
  acortar: async () => null,
  acortarEspectador: async (largo: string) => {
    h.pedidos.push(largo);
    return h.nuevo;
  },
  enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }),
}));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
vi.mock("./logo-sorteo", () => ({ piezaEnGrande: () => null }));
vi.mock("./sorteo-de-campana", () => ({
  sorteoDeCampana: (...a: unknown[]) => {
    h.preguntas.push(a);
    return h.campana;
  },
}));
// Un contrato oficial de Prueba, como el de la sala.
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "testnet", contractId: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" } };
});
// El panel del QR: se anotan los datos con que se arma el enlace.
vi.mock("./espectador", () => ({
  enlaceEspectador: (d: Record<string, unknown>) => {
    h.datos = d;
    return "https://tinkazo.app/#espectador=x";
  },
  abrirPanelQrEspectador: (...a: unknown[]) => void h.panel.push(a),
}));

const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fede"];

/** Abre el resultado en grande de un sorteo sellado con tres premios y toca el QR de quien mira. */
async function tocarElQr(o: { guardado?: boolean; revelados?: number; juntosDesde?: number; premio?: string } = {}): Promise<Record<string, unknown> | null> {
  vi.resetModules();
  document.body.innerHTML = "";
  h.datos = null;
  h.preguntas = [];
  h.pedidos = [];
  h.panel = [];
  const { app } = await import("../state");
  app.game = "wheel";
  app.frozen = { names: [...NOMBRES], listHash: "ab".repeat(32), ts: 1, at: "", prize: o.premio ?? "Termo", round: 7, raffleId: 42n } as never;
  app.drawn = { beacon: { round: 7, randomness: "00".repeat(32), signature: "" }, winners: [1, 3, 5], ...(o.guardado ? { guardado: true } : {}), ...(o.revelados !== undefined ? { revelados: o.revelados } : {}), ...(o.juntosDesde !== undefined ? { juntosDesde: o.juntosDesde } : {}) } as never;
  // Con todos los lugares a la vista, el QR para ver en vivo ya no está en la pantalla grande: va en Más, con la misma función.
  const { abrirQrDelEspectador } = await import("./pantalla");
  abrirQrDelEspectador();
  await vi.waitFor(() => expect(h.datos).not.toBeNull());
  return h.datos;
}

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  h.campana = false;
  h.nuevo = null;
});

describe("el QR de quien mira desde el resultado en grande", () => {
  it("con una campaña de tres premios lleva c: 1, con la misma condición que el sorteo", async () => {
    h.campana = true;
    const d = await tocarElQr();
    expect(d).toMatchObject({ w: 3, c: 1, i: "42" });
    expect(h.preguntas[0]).toEqual([42n, "ab".repeat(32)]);
  });

  it("con el sorteo de a uno, sin la marca: el celular gira una vez, como la sala en cada show", async () => {
    const d = await tocarElQr();
    expect(d?.w).toBe(3);
    expect(d?.c).toBeUndefined();
  });

  it("sin guardar todavía, lleva la marca de que la sala ya mostró quién gana: el celular no espera el toque de Guardar el sorteo", async () => {
    // Con la billetera propia, lo grabado espera ese toque, después del anuncio (issue 573). El QR sale del resultado: la
    // sala ya coronó, y el celular que lo escanea suelta su final al ver el sello de esta lista, sin esperar sin tope.
    const d = await tocarElQr();
    expect(d?.f).toBe(1);
  });

  it("con el sorteo ya guardado, sin la marca: el celular lo ve grabado", async () => {
    const d = await tocarElQr({ guardado: true });
    expect(d?.f).toBeUndefined();
  });

  it("con los premios de a uno, lleva cuántos lugares ya mostró la sala: el celular no muestra uno más (issue 627)", async () => {
    expect((await tocarElQr({ revelados: 2 }))?.l).toBe(2);
    // Sin la progresión de a uno, nada que decir: todos los lugares ya están a la vista.
    expect((await tocarElQr())?.l).toBeUndefined();
  });

  it("si los que faltaban salieron juntos, dice desde cuál: el celular los repite en un solo juego, como la sala", async () => {
    expect(await tocarElQr({ revelados: 3, juntosDesde: 1 })).toMatchObject({ l: 3, y: 1 });
    expect((await tocarElQr({ revelados: 3 }))?.y).toBeUndefined();
  });
});

describe("el QR de quien llega tarde, con lugares por mostrar (issue 627)", () => {
  const ENLACE = { id: "Ab12Cd34", clave: "k".repeat(22), permiso: "p", cambia: true, version: '"3"', largo: 512, n: 3 };
  /** El enlace corto que recibe el panel, cuando llega. */
  const cortoDelPanel = async (): Promise<unknown> => {
    await vi.waitFor(() => expect(h.panel.length).toBe(1));
    const pedido = h.panel[0]?.[1] as Promise<{ corto: string } | null> | undefined;
    return pedido ? await pedido : undefined;
  };

  it("con un enlace que este QR ya armó y que la sala reescribe, el QR lleva ese: el celular sigue los lugares que faltan", async () => {
    // Lo que la sala anotó queda en el almacenamiento: `tocarElQr` recarga los módulos.
    const r = await import("./espectadores-de-la-sala");
    r.olvidarEspectadores();
    r.anotarQrMostrado({ raffleId: 42n }, "wheel", "normal", { ...ENLACE, desde: Date.now() - 60_000 });
    await tocarElQr({ revelados: 1 });
    expect(await cortoDelPanel()).toMatchObject({ corto: `${location.origin}/c/${ENLACE.id}#${ENLACE.clave}`, id: ENLACE.id });
    expect(h.pedidos).toEqual([]);
  });

  it("un enlace de la espera no se usa: no se sabe si la sala pudo marcarlo, y el nuevo nace con la marca", async () => {
    const r = await import("./espectadores-de-la-sala");
    r.olvidarEspectadores();
    r.anotarQrMostrado({ raffleId: 42n }, "wheel", "normal", ENLACE);
    h.nuevo = { corto: "https://tinkazo.app/c/Qq11Ww22#" + "z".repeat(22), id: "Qq11Ww22", borrar: "perm", clave: "z".repeat(22), cambia: true, version: '"1"', largo: 512, n: 1 };
    const d = await tocarElQr({ revelados: 1 });
    expect(await cortoDelPanel()).toMatchObject({ id: "Qq11Ww22" });
    expect(h.pedidos).toHaveLength(1);
    // Sin guardar todavía: el enlace nuevo se arma con los datos de ahora, que llevan la marca y el lugar.
    expect(d).toMatchObject({ f: 1, l: 1 });
  });

  it("uno que armó hace casi seis horas no se usa: el servicio ya no dejaría escribir los lugares que faltan", async () => {
    const r = await import("./espectadores-de-la-sala");
    r.olvidarEspectadores();
    r.anotarQrMostrado({ raffleId: 42n }, "wheel", "normal", { ...ENLACE, desde: Date.now() - r.REESCRIBIR_HASTA_MS + 30 * 60_000 });
    await tocarElQr({ revelados: 1 });
    expect(await cortoDelPanel()).toBeNull();
    expect(h.pedidos).toHaveLength(1);
  });

  it("sin uno, pide uno que pueda cambiar y lo anota con el sello, así la sala también lo reescribe", async () => {
    h.nuevo = { corto: "https://tinkazo.app/c/Qq11Ww22#" + "z".repeat(22), id: "Qq11Ww22", borrar: "perm", clave: "z".repeat(22), cambia: true, version: '"1"', largo: 512, n: 1 };
    await tocarElQr({ revelados: 1 });
    expect(await cortoDelPanel()).toMatchObject({ id: "Qq11Ww22" });
    expect(h.pedidos).toHaveLength(1);
    const r = await import("./espectadores-de-la-sala");
    expect(r.delSello({ raffleId: 42n })?.enlaces).toEqual([
      expect.objectContaining({ id: "Qq11Ww22", cambia: true, permiso: "perm", desde: expect.any(Number), f: 1 }),
    ]);
  });

  it("anota la versión con la que nació, y no cuenta como celulares de la espera (issues #663 y #632)", async () => {
    const r = await import("./espectadores-de-la-sala");
    for (const [premio, v] of [["Termo", 1], ["1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", 2]] as const) {
      r.olvidarEspectadores();
      h.nuevo = { corto: "https://tinkazo.app/c/Qq11Ww22#" + "z".repeat(22), id: "Qq11Ww22", borrar: "perm", clave: "z".repeat(22), cambia: true, version: '"1"', largo: 512, n: 1 };
      await tocarElQr({ revelados: 1, premio });
      expect(await cortoDelPanel()).toMatchObject({ id: "Qq11Ww22" });
      r.olvidarEspectadores({ soloMemoria: true });
      expect(r.delSello({ raffleId: 42n })?.enlaces[0]?.v, premio).toBe(v);
      expect(r.hayEspectadores({ raffleId: 42n })).toBe(false);
    }
  });

  it("con el sorteo ya guardado, el enlace nuevo se anota sin la marca: la línea no lo cuenta como ya visto en el celular", async () => {
    // La marca (`f: 1`) solo va cuando el enlace nació con ella. Si se anotara siempre, la línea de la página diría que los
    // celulares ya ven el final sin esperar el toque, aunque ese enlace no lo diga.
    const r = await import("./espectadores-de-la-sala");
    r.olvidarEspectadores();
    h.nuevo = { corto: "https://tinkazo.app/c/Ee33Rr44#" + "y".repeat(22), id: "Ee33Rr44", borrar: "perm", clave: "y".repeat(22), cambia: true, version: '"1"', largo: 512, n: 1 };
    await tocarElQr({ guardado: true, revelados: 1 });
    expect(await cortoDelPanel()).toMatchObject({ id: "Ee33Rr44" });
    const enlaces = r.delSello({ raffleId: 42n })?.enlaces ?? [];
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]?.id).toBe("Ee33Rr44");
    expect(enlaces[0]?.f).toBeUndefined();
  });

  it("un enlace anotado sin escrituras que le queden no se usa", async () => {
    const r = await import("./espectadores-de-la-sala");
    r.olvidarEspectadores();
    r.anotarQrMostrado({ raffleId: 42n }, "wheel", "normal", { ...ENLACE, n: r.ESCRITURAS_POR_ENLACE + 1, desde: Date.now() });
    await tocarElQr({ revelados: 1 });
    expect(await cortoDelPanel()).toBeNull();
    expect(h.pedidos).toHaveLength(1);
  });

  it("con todos los lugares a la vista, el corto de siempre", async () => {
    await tocarElQr({ revelados: 3 });
    expect(await cortoDelPanel()).toBeUndefined();
    expect(h.pedidos).toEqual([]);
  });
});
