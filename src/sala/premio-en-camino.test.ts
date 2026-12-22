import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type NodoDePrueba, type PagoDePrueba } from "./cadena-de-prueba";
import { anotarPremio, apartarPremio, comprobarPremio, premioMandado } from "./campana-premios";
import { AHORA, GANO, ORGANIZA, S, V1, V2, montarEnLaRed } from "./mundo-premios-red";
import { VIDA_DE_UN_PAGO_MS } from "../../workers/sala/src/premios";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));
const lectura = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => lectura.valor }));

/**
 * Un premio en camino que nunca salió se vuelve a mandar, con prueba (issue 804). La sala lee la red, que acá es de mentira pero con las
 * reglas de la de verdad (`cadena-de-prueba.ts`). En cada caso, lo que importa: ¿se pudo pagar dos veces? `insistir` lo prueba.
 */
const conLaRed = (variables?: Record<string, string>) => montarEnLaRed(lectura, variables);
const UNO = "uno.example.org";
const DOS = "dos.example.org";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Una sala con el premio del primer puesto apartado para un pago que puede entrar durante 240 segundos. */
async function conUnoEnCamino(variables?: Record<string, string>) {
  const c = await conLaRed(variables);
  const p = c.armar();
  expect(await c.apartar(p)).toBe("ok");
  const nodo = (cual: string): NodoDePrueba => c.cadena.nodos[cual] as NodoDePrueba;
  return { ...c, p, nodo };
}

describe("lo que la sala mira en la red de un premio en camino", () => {
  it("el pago que entra en el último bloque posible queda mandado, y hasta entonces no se suelta", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(235);
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    // Este bloque cierra justo a la hora límite: el pago todavía puede entrar en él, y entra.
    expect(c.bloqueA(240, [c.p])).toEqual([c.p.tx]);
    vi.setSystemTime(AHORA + 250_000);
    expect(await c.comprobar(c.p)).toEqual({ como: "mandado" });
    expect(await c.estado()).toBe("mandado");
    expect(await c.insistir(c.p, 300)).toBe(1);
  });

  it("con el último bloque cerrado justo a la hora límite no hay prueba, y con el siguiente sí", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(240);
    vi.setSystemTime(AHORA + 250_000);
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");
    c.bloqueA(256);
    expect(await c.comprobar(c.p)).toEqual({ como: "no-salio" });
    expect(await c.estado()).toBe("libre");
    expect(await c.insistir(c.p, 300)).toBe(1);
  });

  it("el pago que entró y falló deja el premio libre", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(10, [c.p], true);
    expect(await c.comprobar(c.p)).toEqual({ como: "fallo" });
    expect(await c.estado()).toBe("libre");
    expect(await c.insistir(c.p, 60)).toBe(1);
  });

  it("el que nunca salió queda libre recién cuando ya no puede entrar, y antes dice en cuánto volver a probar", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(100);
    const r = await c.comprobar(c.p);
    const en = typeof r === "object" && r.como === "en-camino" ? (r.en ?? 0) : 0;
    // Le faltan 140 segundos para su hora límite, y un poco más para que cierre un bloque de después.
    expect(en).toBeGreaterThan(140);
    expect(en).toBeLessThan(200);
    expect(await c.estado()).toBe("apartado");
    c.bloqueA(260);
    expect(await c.comprobar(c.p)).toEqual({ como: "no-salio" });
    expect(await c.premios()).toEqual([{}, {}]);
    expect(await c.insistir(c.p, 300)).toBe(1);
  });

  it("los nodos atrasados no alcanzan: sigue en camino hasta que uno al día muestra que entró", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(230, [c.p]);
    c.bloqueA(260);
    c.nodo(UNO).atraso = 2;
    c.nodo(DOS).atraso = 2;
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");
    c.nodo(DOS).atraso = 0;
    vi.setSystemTime(AHORA + 300_000);
    expect(await c.comprobar(c.p)).toEqual({ como: "mandado" });
    expect(await c.insistir(c.p, 320)).toBe(1);
  });

  it("si no salió, un solo nodo al día tampoco alcanza para soltarlo", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(230);
    c.bloqueA(260);
    c.nodo(DOS).atraso = 1;
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");
  });

  it("sin la historia, que no lo tengan no prueba nada: si la cuenta ya gastó esa secuencia sigue en camino", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(20, [c.p]);
    c.bloqueA(260);
    for (const n of Object.values(c.cadena.nodos)) n.desde = c.cadena.bloques.length - 1;
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");
    expect(await c.insistir(c.p, 300)).toBe(1);
  });

  it("sin la historia, la secuencia de la cuenta sin gastar después de la hora límite sí lo prueba", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(260);
    for (const n of Object.values(c.cadena.nodos)) n.desde = c.cadena.bloques.length - 1;
    expect(await c.comprobar(c.p)).toEqual({ como: "no-salio" });
    expect(await c.insistir(c.p, 300)).toBe(1);
  });

  it("la secuencia leída en un bloque más viejo que el del pago no prueba nada", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(235, [c.p]);
    c.bloqueA(260);
    for (const n of Object.values(c.cadena.nodos)) {
      n.desde = c.cadena.bloques.length - 1;
      // Detrás de una dirección hay varios servidores: el que contesta por la cuenta está más atrás que el que contestó por el pago.
      n.dice = (metodo, r, params) => (metodo === "getLedgerEntries" ? c.cadena.contesta({ desde: 0, atraso: 2, pedidos: 0 }, metodo, params) : r);
    }
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");
  });

  it("dos nodos que se contradicen dejan el premio en camino, digan lo que digan", async () => {
    for (const [uno, dos] of [
      ["SUCCESS", "FAILED"],
      ["SUCCESS", "NOT_FOUND"],
      ["FAILED", "NOT_FOUND"],
    ] as const) {
      const c = await conUnoEnCamino();
      c.bloqueA(260);
      c.nodo(UNO).dice = (_m, r) => ({ ...r, status: uno, feeBump: true });
      c.nodo(DOS).dice = (_m, r) => ({ ...r, status: dos, feeBump: true });
      expect(await c.comprobar(c.p), `${uno} y ${dos}`).toMatchObject({ como: "en-camino" });
      expect(await c.estado()).toBe("apartado");
    }
  });

  it("que falló lo tienen que decir los dos, y que salió alcanza con uno", async () => {
    for (const falla of [true, false]) {
      const c = await conUnoEnCamino();
      c.bloqueA(20, [c.p], falla);
      c.nodo(DOS).caido = true;
      expect(await c.comprobar(c.p)).toMatchObject({ como: falla ? "en-camino" : "mandado" });
      expect(await c.estado()).toBe(falla ? "apartado" : "mandado");
    }
  });

  it("los dos nodos caídos: sigue en camino, y no sale nada de más", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(260);
    c.nodo(UNO).caido = true;
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    c.nodo(DOS).caido = true;
    vi.setSystemTime(AHORA + 280_000);
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino", en: expect.any(Number) });
    expect(await c.estado()).toBe("apartado");
    expect(await c.insistir(c.p, 300)).toBe(0);
  });

  const RARAS: Record<string, NonNullable<NodoDePrueba["dice"]>> = {
    "una falla del nodo": () => null,
    "sin estado": (_m, { status: _s, ...r }) => r,
    "un estado que no se conoce": (_m, r) => ({ ...r, status: "PENDING" }),
    "sin la hora del último bloque": (_m, { latestLedgerCloseTime: _h, ...r }) => r,
    "una hora que no es una hora": (_m, r) => ({ ...r, latestLedgerCloseTime: "mañana" }),
    "sin historia y sin la cuenta": (_m, { oldestLedgerCloseTime: _o, ...r }) => ({ ...r, entries: [] }),
    "sin historia y con la cuenta que no se lee": (_m, { oldestLedgerCloseTime: _o, ...r }) => ({ ...r, entries: [{ key: "x", xdr: "x" }] }),
  };
  for (const [nombre, dice] of Object.entries(RARAS)) {
    it(`una respuesta que no se entiende es no saber: ${nombre}`, async () => {
      const c = await conUnoEnCamino();
      c.bloqueA(260);
      c.nodo(DOS).dice = dice;
      expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
      expect(await c.estado()).toBe("apartado");
    });
  }

  it("la respuesta de otro pago no dice nada de este", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(20);
    c.nodo(UNO).caido = true;
    c.nodo(DOS).dice = (_m, r) => ({ ...r, status: "SUCCESS", txHash: "ee".repeat(32), feeBump: false });
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");
  });

  it("con una sola dirección de la red, la misma dos veces, o ninguna, no se suelta", async () => {
    for (const RPC_MAINNET of [`https://${UNO}`, `https://${UNO},https://${UNO}/`, ""]) {
      const c = await conUnoEnCamino({ RPC_MAINNET });
      c.bloqueA(260);
      expect(await c.comprobar(c.p), RPC_MAINNET).toMatchObject({ como: "en-camino" });
      expect(await c.estado()).toBe("apartado");
    }
  });

  it("otro pago con la misma secuencia entró en su lugar: este ya no puede, y queda libre después de su hora", async () => {
    const c = await conUnoEnCamino();
    const ajeno = c.armar({ destino: Keypair.random().publicKey(), llega: 10_000_000n });
    expect(c.bloqueA(20, [ajeno, c.p])).toEqual([ajeno.tx]);
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    c.bloqueA(260);
    expect(await c.comprobar(c.p)).toEqual({ como: "no-salio" });
    // El ajeno, y el premio una sola vez.
    expect(await c.insistir(c.p, 300)).toBe(2);
    expect(c.cadena.pagados).not.toContain(c.p.tx);
  });

  it("si la hora de la red y la de la sala no coinciden, no se suelta hasta que las dos pasaron el límite", async () => {
    const c = await conUnoEnCamino();
    c.cadena.cerrar(S + 260);
    vi.setSystemTime(AHORA + 100_000);
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");
    vi.setSystemTime(AHORA + 241_000);
    expect(await c.comprobar(c.p)).toEqual({ como: "no-salio" });
  });
});

describe("dos aparatos a la vez, y la conexión que se corta", () => {
  it("los dos comprueban y uno manda otra vez: la comprobación que llega tarde no suelta el pago nuevo", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(260);
    // El primer aparato pregunta, y las respuestas de la red quedan a medio camino.
    let soltarLasRespuestas = (): void => undefined;
    const puerta = new Promise<void>((r) => (soltarLasRespuestas = r));
    let pedidas = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const r = await c.cadena.pedir(url, init);
      pedidas++;
      await puerta;
      return r;
    });
    const tarde = c.comprobar(c.p);
    await vi.waitFor(() => expect(pedidas).toBe(2));
    // Mientras tanto la sala atiende todo lo demás.
    expect(await c.estado()).toBe("apartado");
    vi.stubGlobal("fetch", c.cadena.pedir);
    vi.setSystemTime(AHORA + 270_000);
    expect(await c.comprobar(c.p)).toEqual({ como: "no-salio" });
    const nuevo = c.armar({ vence: S + 510 });
    expect(await c.apartar(nuevo, { quien: V2 })).toBe("ok");
    soltarLasRespuestas();
    expect(await tarde).toEqual({ como: "distinto" });
    expect((await c.premios())[0]).toMatchObject({ estado: "apartado", tx: nuevo.tx });
    c.bloqueA(275, [c.p, nuevo]);
    expect(c.cadena.pagados).toEqual([nuevo.tx]);
  });

  it("los dos comprueban y mandan a la vez: uno solo aparta el pago nuevo", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(260);
    await Promise.all([c.comprobar(c.p), c.comprobar(c.p)]);
    expect(await c.estado()).toBe("libre");
    const r = await Promise.all([c.apartar(c.armar({ vence: S + 500 }), { quien: V1 }), c.apartar(c.armar({ vence: S + 501 }), { quien: V2 })]);
    expect([...r].sort()).toEqual(["en-camino", "ok"]);
  });

  it("un premio ya mandado no lo suelta ninguna comprobación, y comprobarlo dice que salió", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(260);
    expect(await premioMandado(c.delPanel, 0, c.p.tx, c.dep)).toBe(true);
    expect(await c.comprobar(c.p)).toEqual({ como: "mandado" });
    expect(await c.estado()).toBe("mandado");
  });

  it("si se pierde la respuesta que lo soltó, la siguiente comprobación no cambia nada y se manda uno solo", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(260);
    const sinVuelta: typeof fetch = async (url, init) => {
      await c.dep.fetch(url, init);
      throw new Error("se cortó la vuelta");
    };
    expect(await comprobarPremio(c.delPanel, 0, c.p.tx, { fetch: sinVuelta })).toBe("red");
    expect(await c.estado()).toBe("libre");
    vi.setSystemTime(AHORA + 270_000);
    expect(await c.comprobar(c.p)).toEqual({ como: "distinto" });
    expect(await c.insistir(c.p, 300)).toBe(1);
  });

  it("si se pierde la respuesta de apartar, el reintento dice que sí y ese pago se puede soltar con prueba igual", async () => {
    const c = await conLaRed();
    const p = c.armar();
    let n = 0;
    const cortada: typeof fetch = async (url, init) => {
      const r = await c.dep.fetch(url, init);
      if (n++ === 0) throw new Error("se cortó la vuelta");
      return r;
    };
    expect(await apartarPremio(c.delPanel, 0, { destino: GANO, tx: p.tx, quien: V1, cuenta: null, sobre: p.sobre }, { fetch: cortada })).toBe("ok");
    c.bloqueA(260);
    expect(await c.comprobar(p)).toEqual({ como: "no-salio" });
  });

  it("no le pregunta a la red más de una vez cada pocos segundos por el mismo premio", async () => {
    const c = await conUnoEnCamino();
    c.bloqueA(20);
    const pedidos = (): number => c.nodo(UNO).pedidos + c.nodo(DOS).pedidos;
    await c.comprobar(c.p);
    const antes = pedidos();
    expect(antes).toBeGreaterThan(0);
    for (let i = 0; i < 5; i++) expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino", en: expect.any(Number) });
    expect(pedidos()).toBe(antes);
    vi.setSystemTime(AHORA + 30_000);
    await c.comprobar(c.p);
    expect(pedidos()).toBeGreaterThan(antes);
  });

  it("un nodo que no contesta no la deja esperando: hay un tope corto, y sigue en camino", async () => {
    // El tope de verdad es de segundos. Acá vence enseguida para el nodo colgado, y se mira de cuánto era.
    const topes: number[] = [];
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      topes.push(ms);
      const corte = new AbortController();
      setTimeout(() => corte.abort(), 50);
      return corte.signal;
    });
    const c = await conUnoEnCamino();
    c.bloqueA(260);
    c.nodo(UNO).colgado = true;
    expect(await c.comprobar(c.p)).toMatchObject({ como: "en-camino" });
    expect(topes.length).toBeGreaterThan(0);
    expect(Math.max(...topes)).toBeLessThanOrEqual(6_000);
    expect(await c.estado()).toBe("apartado");
  });
});

describe("el panel de antes y la sala de antes", () => {
  it("el panel que manda solo la huella se sigue aceptando: si entró se sabe, y si no, no se suelta ni se promete cuándo", async () => {
    const c = await conLaRed();
    const p = c.armar();
    expect(await c.apartar(p, { sinSobre: true })).toBe("ok");
    c.bloqueA(260);
    c.bloqueA(3_600);
    expect(await c.comprobar(p)).toEqual({ como: "en-camino" });
    expect(await c.estado()).toBe("apartado");

    const d = await conLaRed();
    const q = d.armar();
    await d.apartar(q, { sinSobre: true });
    d.bloqueA(20, [q]);
    expect(await d.comprobar(q)).toEqual({ como: "mandado" });
  });

  it("una sala de antes no entiende el pago entero ni comprobar: se le manda solo la huella y el panel sigue como siempre", async () => {
    const c = await conLaRed();
    const p = c.armar();
    const cuerpos: Record<string, unknown>[] = [];
    // La sala de antes lee hasta 400 bytes y no conoce ese paso.
    const deAntes: typeof fetch = async (url, init) => {
      const texto = String(init?.body ?? "");
      if (init?.method === "POST") {
        const x = JSON.parse(texto) as Record<string, unknown>;
        cuerpos.push(x);
        if (texto.length > 400 || x.paso === "comprobar") return Response.json({ error: "forma" }, { status: 400 });
      }
      return c.dep.fetch(url, init);
    };
    expect(await apartarPremio(c.delPanel, 0, { destino: GANO, tx: p.tx, quien: V1, cuenta: null, sobre: p.sobre }, { fetch: deAntes })).toBe("ok");
    expect(cuerpos.map((x) => "sobre" in x)).toEqual([true, false]);
    expect(await comprobarPremio(c.delPanel, 0, p.tx, { fetch: deAntes })).toBe("sin-paso");
    expect(await c.estado()).toBe("apartado");
  });

  it("un almacén de antes, sin las columnas nuevas, conserva su premio en camino y se sigue usando", async () => {
    const c = await conUnoEnCamino();
    const sala = `sala:${c.sala.id}`;
    const deAntes = "linea, cuenta, dejada, letras, estado, destino, tx, quien, apartado";
    c.mundo.ejecutar(sala, `CREATE TABLE vieja AS SELECT ${deAntes} FROM campana_premios`);
    c.mundo.ejecutar(sala, "DROP TABLE campana_premios");
    c.mundo.ejecutar(
      sala,
      "CREATE TABLE campana_premios (linea TEXT PRIMARY KEY, cuenta TEXT, dejada INTEGER, letras TEXT, estado TEXT, destino TEXT, tx TEXT UNIQUE, quien TEXT, apartado INTEGER)",
    );
    c.mundo.ejecutar(sala, `INSERT INTO campana_premios (${deAntes}) SELECT ${deAntes} FROM vieja`);
    c.bloqueA(260);
    expect((await c.premios())[0]).toMatchObject({ estado: "apartado", tx: c.p.tx });
    // De ese no se guardó la hora límite: no se suelta con prueba.
    expect(await c.comprobar(c.p)).toEqual({ como: "en-camino" });
    c.mundo.ejecutar(sala, "DELETE FROM campana_premios");
    const q = c.armar({ vence: S + 500 });
    expect(await c.apartar(q)).toBe("ok");
    c.bloqueA(510);
    expect(await c.comprobar(q)).toEqual({ como: "no-salio" });
  });

  it("comprobar pide el token de quien organiza y la forma de siempre, y sin eso no le pregunta nada a la red", async () => {
    const c = await conUnoEnCamino();
    const cuerpo = { puesto: 0, paso: "comprobar", tx: c.p.tx };
    expect((await c.pedir("/campana/premios", cuerpo, {})).status).toBe(403);
    expect((await c.pedir("/campana/premios", { ...cuerpo, tx: "x" })).status).toBe(400);
    expect((await c.pedir("/campana/premios", { ...cuerpo, puesto: 2 })).status).toBe(400);
    expect(c.nodo(UNO).pedidos + c.nodo(DOS).pedidos).toBe(0);
    const r = await c.pedir("/campana/premios", cuerpo);
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("ya lo pagué por otro lado, con el premio en camino", () => {
  it("se puede recién cuando ese pago ya no puede entrar por su hora, y el premio queda mandado", async () => {
    for (const sinSobre of [false, true]) {
      const c = await conLaRed();
      const p: PagoDePrueba = c.armar();
      await c.apartar(p, { sinSobre });
      vi.setSystemTime(AHORA + VIDA_DE_UN_PAGO_MS - 1);
      expect((await c.premios())[0]).not.toHaveProperty("vencio");
      expect(await anotarPremio(c.delPanel, 0, null, c.dep)).toBe("en-camino");
      vi.setSystemTime(AHORA + VIDA_DE_UN_PAGO_MS);
      expect((await c.premios())[0]).toMatchObject({ estado: "apartado", vencio: true });
      expect(await anotarPremio(c.delPanel, 0, null, c.dep)).toBe("ok");
      // Repetido porque se perdió la respuesta.
      expect(await anotarPremio(c.delPanel, 0, null, c.dep)).toBe("ok");
      expect((await c.premios())[0]).toEqual({ estado: "mandado" });
      // Y desde la página ya no sale nada más.
      expect(await c.apartar(c.armar({ vence: S + 600 }), { quien: V2 })).toBe("mandado");
      expect(await c.comprobar(p)).toEqual({ como: "distinto" });
      expect(await c.estado()).toBe("mandado");
    }
  });

  it("eso es de quien organiza: el celular de quien ganó no recibe nada de ese pago", async () => {
    const c = await conUnoEnCamino();
    vi.setSystemTime(AHORA + VIDA_DE_UN_PAGO_MS);
    expect(await c.mirar(c.ganadoras[0] as string)).toEqual({ d: "x", estado: "apartado", destino: GANO });
    expect(ORGANIZA).not.toBe(GANO);
  });
});
