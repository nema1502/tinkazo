// @vitest-environment jsdom
// El evento de ahora (#854) contra el código del servicio de enlaces: lo que abre su dirección es lo que se juntó.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abrir, olvidarMemoria } from "../enlace-corto";
import { servicioDeVerdad } from "../nombre/ayuda-de-pruebas";
import { claveDelEvento } from "../nombre/de-evento";
import { anotado, dejarNombre, ponerNombre } from "../nombre/mio";
import { abrirNombre } from "../nombre/red";
import { decodeEvento } from "../protocol/evento";
import { proofUrl } from "../protocol/proof";
import { network } from "../stellar/config";
import { app, type Frozen } from "../state";
import { borrarEvento, guardarEventos, leerEventos, renombrarEvento } from "../ui/eventos";

let cuenta = "";

let s: Awaited<ReturnType<typeof servicioDeVerdad>>;
let ahora = Date.UTC(2029, 0, 1);
let cual: typeof import("./cual"), j: typeof import("./juntar"), laApp: typeof app;
beforeEach(async () => {
  ahora += 40 * 86_400_000;
  vi.spyOn(Date, "now").mockImplementation(() => ahora);
  cuenta = "";
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
  olvidarMemoria();
  app.frozen = null;
  s = await servicioDeVerdad();
  vi.stubGlobal("fetch", s.fetch);
  // El Blob de jsdom no se puede comprimir: el enlace va sin comprimir, que también vale.
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubEnv("VITE_NOMBRES", "1");
  vi.resetModules();
  cual = await import("./cual");
  cual.conQuienOrganiza(() => cuenta);
  j = await import("./juntar");
  laApp = (await import("../state")).app;
});
afterEach(() => {
  laApp.frozen = laApp.drawn = null;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const GENTE = ["Ana", "Beto", "Nora"];
const comprobante = (n: number, mas: object = {}): Promise<string> => proofUrl({ v: 1, names: GENTE, prize: `Premio ${n}`, round: 1_000 + n, sealedAt: 1_790_000_000 + n, ...mas } as never);
const sorteo = async (n: number, mas?: object): Promise<{ enlace: string; ganadores: string[] }> => ({ enlace: await comprobante(n, mas), ganadores: [GENTE[n % 3] as string] });
/** Todo lo pedido, terminado: lo de la cola va de a uno, así que alcanza con pedir lo último. */
const listo = async (): Promise<void> => {
  await j.ponerAlDia();
};

/** Lo que ve otra persona, desde otra conexión, al abrir esa dirección. */
let ip = 1;
async function loQueAbre(dir: string): Promise<{ titulo: string; premios: Array<string | undefined>; ganaron: string[] }> {
  s.desde(`181.2.2.${ip++}`);
  const d = await abrirNombre(dir);
  if ("error" in d) throw new Error(d.error);
  const r = await abrir(d.id, d.clave);
  if ("error" in r) throw new Error(r.error);
  const ev = await decodeEvento(r.ruta.slice(r.ruta.indexOf("#")));
  s.desde("190.1.1.1");
  return { titulo: ev.titulo, premios: ev.sorteos.map((x) => x.prize), ganaron: ev.sorteos.flatMap((x) => x.ganadores) };
}

const elId = (): string => cual.eventoDeAhora()?.id ?? "";
/** Un sorteo sellado en esta página. */
function aLaVista(): Frozen {
  const f = { names: GENTE } as unknown as Frozen;
  laApp.frozen = f;
  laApp.drawn = null;
  return f;
}
/** Otra persona tiene esa dirección. */
async function deOtro(...dirs: string[]): Promise<void> {
  s.desde("200.1.1.1");
  const { acortar } = await import("../enlace-corto");
  for (const [n, dir] of dirs.entries()) {
    const otro = await acortar(await comprobante(90 + n));
    if (!otro?.borrar) throw new Error("falta el enlace de la otra persona");
    expect(await ponerNombre("noche", dir, { id: otro.id, clave: otro.corto.split("#")[1] ?? "", permiso: otro.borrar })).toBe("listo");
    localStorage.clear();
    olvidarMemoria();
  }
  s.desde("190.1.1.1");
}

describe("el evento con nombre", () => {
  it("sin aceptar un nombre no hay evento ni sale nada para el servicio", async () => {
    expect(cual.eventoDeAhora()).toBeNull();
    expect(cual.nombreDelEvento()).toBe("");
    j.alAbrir();
    await j.juntar(await sorteo(1));
    await listo();
    expect(leerEventos(network.name)).toEqual([]);
    expect(s.pedidos).toEqual([]);
  });

  it("al aceptarlo nace su dirección, y los sorteos que se hacen se ven todos en ella, en su orden", async () => {
    j.empezar("  Feria   de ciencias ");
    expect([cual.nombreDelEvento(), j.comoVa().como]).toEqual(["Feria de ciencias", "naciendo"]);
    await listo();
    expect([cual.eventoDeAhora()?.dir, j.comoVa().como, j.loQueAbre()]).toEqual(["feria-de-ciencias", "listo", `${location.origin}/feria-de-ciencias`]);
    expect(await loQueAbre("feria-de-ciencias")).toEqual({ titulo: "Feria de ciencias", premios: [], ganaron: [] });
    await j.juntar(await sorteo(1));
    await j.juntar(await sorteo(2));
    await listo();
    expect(await loQueAbre("feria-de-ciencias")).toEqual({ titulo: "Feria de ciencias", premios: ["Premio 1", "Premio 2"], ganaron: ["Beto", "Nora"] });
    expect(cual.eventoDeAhora()?.falta).toBeUndefined();
  });

  it("el mismo sorteo, ya guardado en la red, cambia su comprobante y no se suma otra vez", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await j.juntar(await sorteo(1, { net: "testnet", contract: "C", id: "7" }));
    expect(leerEventos(network.name)[0]?.sorteos).toEqual([await sorteo(1, { net: "testnet", contract: "C", id: "7" })]);
  });

  it("con Otro evento, el sorteo que sigue ya no va al de antes, y se puede volver a él", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    j.cerrarElEvento();
    expect([cual.eventoDeAhora(), cual.eventoDeAntes()?.nombre]).toEqual([null, "Feria"]);
    j.empezar("Cena");
    await j.juntar(await sorteo(2));
    await listo();
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
    expect((await loQueAbre("cena")).premios).toEqual(["Premio 2"]);
    j.cerrarElEvento();
    j.volverAlDeAntes();
    expect(cual.nombreDelEvento()).toBe("Cena");
  });

  it("si la dirección ya tiene dueño ofrece dos que están libres, y la elegida abre el evento con su nombre de siempre", async () => {
    s.desde("200.1.1.1");
    const { acortar } = await import("../enlace-corto");
    const otro = await acortar(await comprobante(9));
    if (!otro?.borrar) throw new Error("falta el enlace de la otra persona");
    expect(await ponerNombre("noche", "feria", { id: otro.id, clave: otro.corto.split("#")[1] ?? "", permiso: otro.borrar })).toBe("listo");
    localStorage.clear();
    olvidarMemoria();
    s.desde("190.1.1.1");
    j.empezar("Feria");
    await listo();
    const va = j.comoVa();
    if (va.como !== "no") throw new Error(va.como);
    expect([va.dir, va.otras.length, new Set(va.otras).size, va.otras.includes("feria")]).toEqual(["feria", 2, 2, false]);
    // Mientras tanto, lo que se manda y el QR abren igual.
    expect(j.loQueAbre()).toMatch(/\/c\/[0-9A-Za-z]{8}#/);
    await j.ponerAlDia(va.otras[1]);
    expect([cual.eventoDeAhora()?.dir, cual.nombreDelEvento()]).toEqual([va.otras[1], "Feria"]);
    expect((await loQueAbre(va.otras[1] as string)).titulo).toBe("Feria");
  });

  it("sin internet los sorteos se juntan igual, y al volver la dirección los trae todos", async () => {
    s.sinInternet(true);
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    expect([j.comoVa().como, j.cuantosSorteos(cual.eventoDeAhora() as never)]).toEqual(["red", 1]);
    s.sinInternet(false);
    await j.ponerAlDia();
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it("al cambiar el nombre la dirección nueva trae lo mismo y la de antes deja de abrir", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    j.renombrar("Feria del libro");
    await listo();
    expect(await loQueAbre("feria-del-libro")).toMatchObject({ titulo: "Feria del libro", premios: ["Premio 1"] });
    await expect(loQueAbre("feria")).rejects.toThrow();
    expect(anotado(claveDelEvento(cual.eventoDeAhora()?.id as string))?.dir).toBe("feria-del-libro");
  });

  it("si se cambia mientras la primera todavía nacía, queda solo la del nombre nuevo", async () => {
    j.empezar("Feria");
    await new Promise((r) => setTimeout(r, 0));
    j.renombrar("Feria del libro");
    await listo();
    expect([cual.eventoDeAhora()?.dir, cual.eventoDeAhora()?.nombre]).toEqual(["feria-del-libro", "Feria del libro"]);
    expect((await loQueAbre("feria-del-libro")).titulo).toBe("Feria del libro");
    await expect(loQueAbre("feria")).rejects.toThrow();
  });

  it("después de muchas horas es como si no hubiera: ni le pone el nombre a nada ni se le suma nada, hasta que la persona dice que sigue", async () => {
    j.empezar("Feria");
    await listo();
    ahora += cual.PAUSA_MS + 1;
    const f = aLaVista(), uno = await sorteo(1);
    expect([cual.nombreDelEvento(f), cual.nombreDelEvento(), cual.eventoDeAhora()?.nombre]).toEqual(["", "", "Feria"]);
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await vi.dynamicImportSettled();
    await j.juntar(await sorteo(2));
    expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(0);
    // Sigue: el que está a la vista entra, y el nombre vuelve.
    j.seguirConEste();
    await vi.waitFor(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    await listo();
    expect([(await loQueAbre("feria")).premios, cual.nombreDelEvento(f)]).toEqual([["Premio 1"], "Feria"]);
  });

  it("es de su cuenta: con otra en el mismo aparato no se ve ni se le suma nada", async () => {
    cuenta = "GANA";
    j.empezar("Feria");
    cuenta = "GBETO";
    expect([cual.eventoDeAhora(), cual.eventoDeAntes(), cual.nombreDelEvento()]).toEqual([null, null, ""]);
    await j.juntar(await sorteo(1));
    cuenta = "GANA";
    expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(0);
  });

  it("el que se empezó sin cuenta sigue siendo el de quien entra", async () => {
    j.empezar("Feria");
    cuenta = "GANA";
    await j.juntar(await sorteo(1));
    expect([cual.eventoDeAhora()?.cuenta, leerEventos(network.name)[0]?.organizer]).toEqual(["GANA", "GANA"]);
  });

  it("en un ejemplo no hay evento", async () => {
    j.empezar("Feria");
    history.replaceState(null, "", "/?demo=race#sortear");
    expect([cual.eventoDeAhora(), cual.nombreDelEvento()]).toEqual([null, ""]);
  });

  it("en el celular de quien mira no se lee ningún evento, aunque ahí mismo se haya organizado otro", async () => {
    j.empezar("Feria");
    vi.resetModules();
    const enElCelular = await import("./cual");
    expect([enElCelular.nombreDelEvento(), enElCelular.loAnotado().ahora?.nombre]).toEqual(["", "Feria"]);
  });

  it("el sorteo que acaba de salir entra en el evento que se empieza con él a la vista, y el nombre se queda con él", async () => {
    const f = aLaVista(), uno = await sorteo(1);
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    j.empezar("Feria");
    await vi.waitFor(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    j.cerrarElEvento();
    j.empezar("Cena");
    expect([cual.nombreDelEvento(f), cual.nombreDelEvento()]).toEqual(["Feria", "Cena"]);
    await listo();
    expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(0);
  });
});

describe("lo que se guarda no espera a la red", () => {
  it("con la red colgada, el sorteo que sigue ya está en su evento", async () => {
    j.empezar("Feria");
    await listo();
    // El servicio no contesta nunca, y el reloj que lo daría por perdido está quieto: lo que va a la red queda esperando.
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const [uno, dos] = [await sorteo(1), await sorteo(2)];
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      await j.juntar(uno);
      await j.juntar(dos);
    } finally {
      vi.useRealTimers();
    }
    expect(leerEventos(network.name)[0]?.sorteos).toHaveLength(2);
  }, 10_000);

  it("si se corta internet con la dirección puesta lo dice, y al volver lo último llega", async () => {
    j.empezar("Feria");
    await listo();
    s.sinInternet(true);
    await j.juntar(await sorteo(1));
    await vi.waitFor(() => expect([j.comoVa().como, cual.eventoDeAhora()?.falta]).toEqual(["red", true]));
    s.sinInternet(false);
    j.alAbrir();
    await vi.waitFor(() => expect([j.comoVa().como, cual.eventoDeAhora()?.falta]).toEqual(["listo", undefined]));
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it("el sorteo sellado con un evento es de ese, aunque otra pestaña empiece otro antes del resultado", async () => {
    j.empezar("Feria");
    const f = aLaVista(), feria = elId(), uno = await sorteo(1);
    expect(cual.nombreDelEvento(f)).toBe("Feria");
    j.cerrarElEvento();
    j.empezar("Cena");
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await vi.waitFor(() => expect(leerEventos(network.name).find((e) => e.id === feria)?.sorteos).toHaveLength(1));
    expect([cual.nombreDelEvento(f), j.cuantosSorteos(cual.eventoDeAhora() as never)]).toEqual(["Feria", 0]);
  });

  it("si no entran todos en una página van los últimos, y dice cuántos", async () => {
    j.empezar("Feria");
    for (const n of [1, 2, 3, 4]) await j.juntar(await sorteo(n));
    await listo();
    j.CABE.letras = 700;
    await listo();
    const abre = (await loQueAbre("feria")).premios, n = cual.eventoDeAhora()?.entran as number;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(4);
    expect(abre).toEqual(["Premio 1", "Premio 2", "Premio 3", "Premio 4"].slice(-n));
    j.CABE.letras = 250_000;
    await listo();
    expect([cual.eventoDeAhora()?.entran, (await loQueAbre("feria")).premios.length]).toEqual([undefined, 4]);
  });
});

describe("la dirección que se cambia o se saca", () => {
  it("la que se saca deja de abrir, y el sorteo que sigue no la vuelve a pedir", async () => {
    j.empezar("Feria");
    await listo();
    expect(await j.sacarLaDireccion()).toBe(true);
    expect([cual.eventoDeAhora()?.dir, j.comoVa().como, j.loQueAbre()]).toEqual([undefined, "quieta", ""]);
    await j.juntar(await sorteo(1));
    await listo();
    await expect(loQueAbre("feria")).rejects.toThrow();
    // Con un toque vuelve, con todos.
    await j.ponerAlDia(j.direccionPara("Feria"));
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it("sacada al compartir desde Mis sorteos, tampoco vuelve sola", async () => {
    j.empezar("Feria");
    await listo();
    expect(await dejarNombre(claveDelEvento(elId()))).toBe(true);
    await j.juntar(await sorteo(1));
    await listo();
    expect([cual.eventoDeAhora()?.dir, j.comoVa().como]).toEqual([undefined, "quieta"]);
    await expect(loQueAbre("feria")).rejects.toThrow();
  });

  it("la que se eligió al compartir desde Mis sorteos es la que sigue recibiendo los sorteos", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    const m = anotado(claveDelEvento(elId())), { acortar } = await import("../enlace-corto"), { eventoUrl } = await import("../protocol/evento"), { sorteosDelEvento } = await import("../ui/eventos");
    const c = await acortar(await eventoUrl("Feria", await sorteosDelEvento(leerEventos(network.name)[0] as never)));
    expect(m?.enlace).toBe(c?.id);
    expect(await ponerNombre(claveDelEvento(elId()), "mi-feria", { id: c?.id as string, clave: c?.corto.split("#")[1] ?? "", permiso: c?.borrar as string })).toBe("listo");
    await j.juntar(await sorteo(2));
    await listo();
    expect(cual.eventoDeAhora()?.dir).toBe("mi-feria");
    expect((await loQueAbre("mi-feria")).premios).toEqual(["Premio 1", "Premio 2"]);
  });

  it("borrado en Mis sorteos, su dirección deja de abrir y el sorteo que sigue no lo trae de vuelta", async () => {
    const c = await import("./cambiar");
    j.empezar("Feria");
    await listo();
    const id = elId();
    expect(await c.direccionDeEse(id)).toBe("feria");
    guardarEventos(network.name, borrarEvento(leerEventos(network.name), id));
    c.seBorroElEvento(id);
    expect(cual.eventoDeAhora()).toBeNull();
    // Se mira recién cuando terminó: el servicio recuerda unos segundos lo que alguien abre mientras se deja, y acá el reloj está quieto.
    await vi.waitFor(() => expect([s.pedidos.some((x) => x.startsWith("DELETE")), localStorage.getItem("tinkazo.direcciones-por-dejar")]).toEqual([true, null]));
    await expect(loQueAbre("feria")).rejects.toThrow();
    await j.juntar(await sorteo(1), id);
    expect(leerEventos(network.name)).toEqual([]);
  });

  it("borrado sin internet, la dirección se deja al volver a abrir la herramienta", async () => {
    const c = await import("./cambiar");
    j.empezar("Feria");
    await listo();
    s.sinInternet(true);
    const id = elId(), antes = s.pedidos.length;
    guardarEventos(network.name, []);
    c.seBorroElEvento(id);
    await vi.waitFor(() => expect(localStorage.getItem("tinkazo.direcciones-por-dejar")).toBe('["feria"]'));
    s.sinInternet(false);
    j.alAbrir();
    await vi.waitFor(() => expect(localStorage.getItem("tinkazo.direcciones-por-dejar")).toBeNull());
    expect(s.pedidos.slice(antes).some((x) => x.startsWith("DELETE"))).toBe(true);
    await expect(loQueAbre("feria")).rejects.toThrow();
  });

  it("con otro nombre desde Mis sorteos la dirección es la misma, y la herramienta, la página y el sorteo dicen el nuevo", async () => {
    const c = await import("./cambiar"), f = aLaVista(), uno = await sorteo(1);
    j.empezar("Feria");
    await listo();
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await vi.waitFor(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    guardarEventos(network.name, renombrarEvento(leerEventos(network.name), elId(), "Feria del libro"));
    c.seRenombroElEvento(elId(), "Feria del libro");
    expect([cual.eventoDeAhora()?.nombre, cual.nombreDelEvento(f)]).toEqual(["Feria del libro", "Feria del libro"]);
    await vi.waitFor(() => expect(cual.eventoDeAhora()?.falta).toBeUndefined());
    expect(await loQueAbre("feria")).toMatchObject({ titulo: "Feria del libro", premios: ["Premio 1"] });
  });

  it("corregir el nombre después de un sorteo lo corrige también en ese, aunque ya haya otro evento", async () => {
    j.empezar("Feira");
    const f = aLaVista(), uno = await sorteo(1);
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await vi.waitFor(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    j.renombrar("Feria");
    expect(cual.nombreDelEvento(f)).toBe("Feria");
    j.cerrarElEvento();
    j.empezar("Cena");
    j.cerrarElEvento();
    expect(cual.nombreDelEvento(f)).toBe("Feria");
  });
});

describe("Prueba y Oficial", () => {
  /** La misma página, abierta en la otra red. */
  async function enLaOtraRed(red: "testnet" | "mainnet"): Promise<void> {
    vi.resetModules();
    const { network: laRed } = await import("../stellar/config");
    (laRed as { name: string }).name = red;
    cual = await import("./cual");
    cual.conQuienOrganiza(() => cuenta);
    j = await import("./juntar");
    laApp = (await import("../state")).app;
  }

  it("la dirección del ensayo pasa al evento de verdad, y la del evento de verdad nunca se va con un ensayo", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    await enLaOtraRed("mainnet");
    j.empezar("Feria");
    await j.juntar(await sorteo(2));
    await listo();
    expect(cual.eventoDeAhora()?.dir).toBe("feria");
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 2"]);
    // De vuelta en Prueba, el ensayo quedó sin dirección, y pedirla ofrece otras.
    await enLaOtraRed("testnet");
    j.alAbrir();
    expect([cual.eventoDeAhora()?.nombre, j.comoVa().como]).toEqual(["Feria", "quieta"]);
    await j.ponerAlDia(j.direccionPara("Feria"));
    expect(j.comoVa().como).toBe("no");
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 2"]);
  });
});

describe("el nombre que ya viene puesto", () => {
  it("cada quien tiene su dirección: lleva un número, y si justo está tomada va otra sin preguntar", async () => {
    const dir = j.direccionPuesta("Sorteo del jueves");
    expect(dir).toMatch(/^sorteo-del-jueves-[2-9]{4}$/);
    expect(j.direccionPuesta("Sorteo del jueves")).toBe(dir);
    await deOtro("sorteo-del-jueves", dir);
    j.empezar("Sorteo del jueves", dir);
    await listo();
    expect([j.comoVa().como, cual.nombreDelEvento()]).toEqual(["listo", "Sorteo del jueves"]);
    expect(cual.eventoDeAhora()?.dir).toMatch(/^sorteo-del-jueves-[2-9]{4}$/);
    expect(cual.eventoDeAhora()?.dir).not.toBe(dir);
  });

  const MIERCOLES = new Date(2026, 11, 23, 12);
  it("es el día, y si ya se usó, la fecha, y después con un número", () => {
    expect([j.sugerir("es", MIERCOLES), j.sugerir("en", MIERCOLES)]).toEqual(["Sorteo del miércoles", "Wednesday draw"]);
    j.empezar("Sorteo del miércoles");
    expect(j.sugerir("es", MIERCOLES)).toBe("Sorteo del 23 de diciembre");
    j.empezar("Sorteo del 23 de diciembre");
    expect(j.sugerir("es", MIERCOLES)).toBe("Sorteo del 23 de diciembre 2");
  });
});
