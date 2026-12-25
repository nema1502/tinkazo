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
import { borrarEvento, guardarEventos, leerEventos, quitarDeEvento, renombrarEvento, sumarAEvento } from "../ui/eventos";

/** Con la batería entera corriendo a la vez, un segundo no siempre alcanza. */
const pronto = (f: () => unknown) => vi.waitFor(f, { timeout: 10_000 });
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
  const { fetch: suyo } = s;
  vi.stubGlobal("fetch", (...que: Parameters<typeof fetch>) => {
    movimientos++;
    enVuelo++;
    return suyo(...que).finally(() => (movimientos++, enVuelo--));
  });
  // El Blob de jsdom no se puede comprimir: el enlace va sin comprimir, que también vale.
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubEnv("VITE_NOMBRES", "1");
  vi.resetModules();
  cual = await import("./cual");
  cual.conQuienOrganiza(() => cuenta);
  j = await import("./juntar");
  laApp = (await import("../state")).app;
});
/** Lo que va y vuelve de la red en esta prueba. */
let enVuelo = 0, movimientos = 0;
/** Ya no queda nada yendo ni por ir: lo que sigue solo, como dejar una dirección, no pasa a la prueba que viene. */
async function quieto(): Promise<void> {
  for (let vueltas = 0, van = -1; vueltas < 40 && (enVuelo > 0 || van !== movimientos); vueltas++) {
    van = movimientos;
    await new Promise((r) => setTimeout(r, 25));
  }
}
afterEach(async () => {
  laApp.frozen = laApp.drawn = null;
  // Lo que quedó viajando termina acá, y no en la prueba que sigue: sacar una dirección va a la misma cola, y sin evento no hace nada.
  localStorage.clear();
  s.sinInternet(false);
  await j.sacarLaDireccion();
  await quieto();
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
    // Mientras tanto no hay nada para mandar: un enlace corto queda con los sorteos de ese momento.
    expect(j.loQueAbre()).toBe("");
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

  /** Se sella y sale uno, como en la herramienta. */
  async function saleUno(n: number): Promise<Frozen> {
    const f = aLaVista(), s = await sorteo(n);
    cual.nombreDelEvento(f);
    laApp.drawn = {} as never;
    cual.juntarAlEvento(f, s.enlace, s.ganadores);
    await vi.dynamicImportSettled();
    return f;
  }

  it("después de muchas horas ni le pone el nombre a nada ni se le suma nada, y los que salieron entran cuando la persona dice que sigue", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    ahora += cual.PAUSA_MS + 1;
    await saleUno(2);
    ahora += cual.PAUSA_MS + 1;
    await saleUno(3);
    const f = await saleUno(4);
    expect([cual.nombreDelEvento(f), cual.nombreDelEvento(), cual.eventoDeAhora()?.nombre]).toEqual(["", "", "Feria"]);
    await pronto(() => expect(j.losQueEsperan(cual.eventoDeAhora() as never)).toHaveLength(2));
    expect([j.cuantosSorteos(cual.eventoDeAhora() as never), (await loQueAbre("feria")).premios]).toEqual([1, ["Premio 1"]]);
    // Sigue: entran los de hace poco, y no el de hace más de doce horas. El nombre vuelve.
    j.seguirConEste();
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(3));
    await listo();
    expect([(await loQueAbre("feria")).premios, cual.nombreDelEvento(f), cual.eventoDeAhora()?.esperan]).toEqual([["Premio 1", "Premio 3", "Premio 4"], "Feria", undefined]);
  });

  it.each(["antes de que vuelva la cuenta", "con la cuenta puesta y otro evento empezado dos veces"])("el que se selló en pausa no se publica solo al recargar, %s", async (como) => {
    cuenta = "GANA";
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    const id = elId();
    ahora += cual.PAUSA_MS + 1;
    const f = aLaVista(), uno = await sorteo(2);
    cual.nombreDelEvento(f);
    expect(f.evento).toBe(`?${id}`);
    laApp.drawn = {} as never;
    if (como === "antes de que vuelva la cuenta") cuenta = "";
    else for (const nombre of ["Cena", "Fiesta"]) j.empezar(nombre);
    // La página se recargó y lo vuelve a juntar.
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await vi.dynamicImportSettled();
    await j.juntar(uno, f.evento);
    await quieto();
    expect(leerEventos(network.name).find((e) => e.id === id)?.sorteos).toHaveLength(1);
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
    if (como !== "antes de que vuelva la cuenta") return;
    // Vuelve la cuenta: sigue esperando, una sola vez, y entra con Sigue.
    cuenta = "GANA";
    expect(j.losQueEsperan(cual.eventoDeAhora() as never).map((x) => x.enlace)).toEqual([uno.enlace]);
    j.seguirConEste();
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(2));
    await listo();
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1", "Premio 2"]);
  });

  it.each(["cambiarle el nombre", "ponerle una dirección"])("en pausa, %s es decir que sigue: entran los que esperaban", async (que) => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    if (que === "ponerle una dirección") await j.sacarLaDireccion();
    ahora += cual.PAUSA_MS + 1;
    await saleUno(2);
    await pronto(() => expect(j.losQueEsperan(cual.eventoDeAhora() as never)).toHaveLength(1));
    if (que === "cambiarle el nombre") j.renombrar("Feria del libro");
    else void j.ponerAlDia("feria-del-libro");
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(2));
    await listo();
    expect([(await loQueAbre("feria-del-libro")).premios, cual.eventoDeAhora()?.esperan]).toEqual([["Premio 1", "Premio 2"], undefined]);
  });

  it("el que se preparó el día anterior y todavía no tuvo sorteos no está en pausa", async () => {
    j.empezar("Feria");
    await listo();
    ahora += 30 * 3_600_000;
    const f = await saleUno(1);
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    expect(cual.nombreDelEvento(f)).toBe("Feria");
    j.empezar("Cena");
    ahora += cual.SIN_USAR_MS + 1;
    expect(cual.nombreDelEvento()).toBe("");
  });

  it("el que se selló sin evento no se suma al que se crea en otra pestaña, tampoco después de recargar", async () => {
    const f = aLaVista(), uno = await sorteo(1);
    expect(cual.nombreDelEvento(f)).toBe("");
    // Otra pestaña lo empieza mientras esta espera el número.
    j.empezar("Feria");
    expect(cual.nombreDelEvento(f)).toBe("");
    const vuelto = JSON.parse(JSON.stringify(f)) as Frozen;
    laApp.frozen = vuelto;
    expect(cual.nombreDelEvento(vuelto)).toBe("");
    laApp.drawn = {} as never;
    cual.juntarAlEvento(vuelto, uno.enlace, uno.ganadores);
    await vi.dynamicImportSettled();
    await j.juntar(await sorteo(2));
    expect(leerEventos(network.name)[0]?.sorteos).toEqual([await sorteo(2)]);
  });

  it("el de la campaña de una empresa no lleva el nombre del evento ni se le suma", async () => {
    j.empezar("Feria");
    cual.conQuienOrganiza(() => cuenta, () => true);
    const f = await saleUno(1);
    expect([cual.nombreDelEvento(f), (await import("./nombre")).elNombreDelEvento(f), cual.nombreDelEvento()]).toEqual(["", "", "Feria"]);
    await j.juntar(await sorteo(2));
    expect(leerEventos(network.name)[0]?.sorteos).toEqual([await sorteo(2)]);
  });

  it("empezar otro antes de que vuelva la cuenta no pierde el que estaba", async () => {
    cuenta = "GANA";
    j.empezar("Feria");
    cuenta = "";
    j.empezar("Cena");
    cuenta = "GANA";
    expect([cual.eventoDeAhora()?.nombre, cual.eventoDeAntes()?.nombre]).toEqual(["Cena", "Feria"]);
  });

  it("un nombre solo de dibujos, o en otra escritura, tiene su dirección, la misma que se mostró", async () => {
    for (const nombre of ["\u{1F389}\u{1F389}", "\u62BD\u9078\u4F1A"]) {
      const dir = j.direccionPara(nombre);
      expect(dir).toMatch(/^evento-[2-9]{4}$/);
      j.empezar(nombre);
      await listo();
      expect(cual.eventoDeAhora()).toMatchObject({ nombre, dir });
      j.cerrarElEvento();
    }
    expect(j.direccionPara("  ")).toBe("");
  });

  it("el que no puede ser una dirección ofrece otras dos", async () => {
    j.empezar("Banco Uni\u00f3n");
    await listo();
    const va = j.comoVa();
    if (va.como !== "no") throw new Error(va.como);
    expect(va.otras).toHaveLength(2);
    await j.ponerAlDia(va.otras[0]);
    expect((await loQueAbre(va.otras[0] as string)).titulo).toBe("Banco Uni\u00f3n");
  });

  it("con una sola palabra muy larga, las que se ofrecen abren, y elegir una no deja al evento sin dirección", async () => {
    const larga = "Supercalifragilisticoespialidoso", dir = j.direccionPara(larga);
    expect(dir).toHaveLength(30);
    await deOtro("otra-noche", dir);
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    j.renombrar(larga);
    await listo();
    const va = j.comoVa();
    if (va.como !== "no") throw new Error(va.como);
    expect(va.otras).toHaveLength(2);
    for (const x of va.otras) expect([x, x.length <= 30]).toEqual([expect.stringMatching(/^supercalifragilisticoespi-[2-9]{4}$/), true]);
    const elegida = va.otras[0] as string;
    await j.ponerAlDia(elegida);
    expect([cual.eventoDeAhora()?.dir, j.comoVa().como]).toEqual([elegida, "listo"]);
    expect((await loQueAbre(elegida)).premios).toEqual(["Premio 1"]);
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

  it.each([["tk:ana", "GANA"], ["GANA", "tk:ana"]])("es de la persona: el que empezó con %s sigue con su otra dirección, %s, y el de otra persona no", async (una, otra) => {
    cual.conQuienOrganiza(() => cuenta, () => false, (de) => (de === una ? otra : de === otra ? una : null));
    cuenta = una;
    j.empezar("Feria");
    await listo();
    cuenta = otra;
    expect(cual.nombreDelEvento()).toBe("Feria");
    const f = aLaVista(), uno = await sorteo(1);
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    await listo();
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
    cuenta = una;
    expect(cual.nombreDelEvento()).toBe("Feria");
    cuenta = "GBETO";
    expect(cual.eventoDeAhora()).toBeNull();
  });

  it("si entra otra persona antes del resultado, el sorteo queda en su evento y el evento sigue siendo de quien era", async () => {
    cuenta = "GANA";
    j.empezar("Feria");
    const id = elId();
    cuenta = "GBETO";
    await j.juntar(await sorteo(1), id);
    expect(leerEventos(network.name).map((e) => [e.organizer, e.sorteos.length])).toEqual([["GANA", 1]]);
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
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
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
    const colgados: Array<(e: Error) => void> = [];
    vi.stubGlobal("fetch", () => new Promise((_, no) => void colgados.push(no)));
    const [uno, dos] = [await sorteo(1), await sorteo(2)];
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      await j.juntar(uno);
      await j.juntar(dos);
    } finally {
      vi.useRealTimers();
    }
    expect(leerEventos(network.name)[0]?.sorteos).toHaveLength(2);
    // Se corta del todo, y así no queda nada esperando para la prueba que sigue.
    vi.stubGlobal("fetch", s.fetch);
    for (const no of colgados) no(new TypeError("Failed to fetch"));
  }, 10_000);

  it("si se corta internet con la dirección puesta lo dice, y al volver lo último llega", async () => {
    j.empezar("Feria");
    await listo();
    s.sinInternet(true);
    await j.juntar(await sorteo(1));
    await pronto(() => expect([j.comoVa().como, cual.eventoDeAhora()?.falta]).toEqual(["red", true]));
    s.sinInternet(false);
    j.alAbrir();
    await pronto(() => expect([j.comoVa().como, cual.eventoDeAhora()?.falta]).toEqual(["listo", undefined]));
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it("lo que no llegó antes de la pausa llega igual al volver a abrir, y sin nadie llevándolo se dice", async () => {
    j.empezar("Feria");
    await listo();
    s.sinInternet(true);
    await j.juntar(await sorteo(1));
    await pronto(() => expect(j.comoVa().como).toBe("red"));
    ahora += cual.PAUSA_MS + 1;
    // Otra vez la página, desde cero.
    vi.resetModules();
    cual = await import("./cual");
    cual.conQuienOrganiza(() => cuenta);
    j = await import("./juntar");
    expect([cual.enPausa(cual.eventoDeAhora() as never), j.comoVa().como]).toEqual([true, "red"]);
    s.sinInternet(false);
    j.alAbrir();
    await pronto(() => expect([j.comoVa().como, cual.eventoDeAhora()?.falta]).toEqual(["listo", undefined]));
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it("empezar otro evento no deja sin llegar lo del anterior", async () => {
    const { OTRA_VEZ_MS } = await import("../nombre/mio"), deVerdad = globalThis.setTimeout, vueltas = new Map<unknown, () => void>();
    j.empezar("Feria");
    await listo();
    vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
      if (ms !== OTRA_VEZ_MS[0]) return deVerdad(f, ms);
      const reloj = { vuelta: true };
      vueltas.set(reloj, f);
      return reloj;
    });
    const parar = globalThis.clearTimeout;
    vi.stubGlobal("clearTimeout", (reloj: never) => (vueltas.delete(reloj), typeof reloj === "object" && reloj && "vuelta" in reloj ? undefined : parar(reloj)));
    s.sinInternet(true);
    await j.juntar(await sorteo(1));
    await pronto(() => expect(vueltas.size).toBe(1));
    j.cerrarElEvento();
    s.sinInternet(false);
    j.empezar("Cena");
    await listo();
    expect(vueltas.size).toBe(1);
    for (const f of [...vueltas.values()]) f();
    await pronto(() => expect(cual.eventoDeAntes()?.falta).toBeUndefined());
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it("lo que se suma mientras viaja el anterior sigue faltando hasta que llega, aunque se cierre la página", async () => {
    j.empezar("Feria");
    await listo();
    /** El servicio contesta de a uno, cuando la prueba lo dice. */
    const esperan: Array<() => void> = [];
    vi.stubGlobal("fetch", async (...x: Parameters<typeof fetch>) => (await new Promise<void>((r) => void esperan.push(r)), s.fetch(...x)));
    const sigueUno = async (): Promise<void> => {
      await pronto(() => expect(esperan.length).toBeGreaterThan(0));
      esperan.shift()?.();
    };
    await j.juntar(await sorteo(1));
    await pronto(() => expect(esperan).toHaveLength(1));
    await j.juntar(await sorteo(2));
    // El enlace del primero y su dirección. Lo que sigue ya es del segundo.
    await sigueUno();
    await sigueUno();
    await pronto(() => expect(esperan).toHaveLength(1));
    expect(cual.eventoDeAhora()?.falta).toBe(true);
    await sigueUno();
    await sigueUno();
    await pronto(() => expect(cual.eventoDeAhora()?.falta).toBeUndefined());
    vi.stubGlobal("fetch", s.fetch);
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1", "Premio 2"]);
  });

  it("el sorteo sellado con un evento es de ese, aunque otra pestaña empiece otro antes del resultado", async () => {
    j.empezar("Feria");
    const f = aLaVista(), feria = elId(), uno = await sorteo(1);
    expect(cual.nombreDelEvento(f)).toBe("Feria");
    j.cerrarElEvento();
    j.empezar("Cena");
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await pronto(() => expect(leerEventos(network.name).find((e) => e.id === feria)?.sorteos).toHaveLength(1));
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

describe("lo que abre es lo mismo que se comparte desde Mis sorteos", () => {
  const anotarEnMisSorteos = async (...filas: Array<[n: number, mas: object]>): Promise<void> =>
    localStorage.setItem(`tinkazo.history.${network.name}`, JSON.stringify(await Promise.all(filas.map(async ([n, mas]) => ({ organizer: "GANA", listHash: String(n), count: 3, numWinners: 1, round: 1_000 + n, sealedAt: 1_790_000_000 + n, prize: `Premio ${n}`, winners: ["Ana"], proof: await comprobante(n), ...mas })))));

  it("con el logo de la comunidad, la dirección está al día y es la que se manda", async () => {
    const { guardarLogo, LOGO_DE_PRUEBA } = await import("../logo-guardado"), { huella } = guardarLogo({ logo: LOGO_DE_PRUEBA, w: 8, h: 8 } as never);
    await anotarEnMisSorteos([1, { logo: huella }], [2, { logo: huella }]);
    j.empezar("Feria");
    // Al revés de como salieron: los dos lados los ordenan igual.
    await j.juntar(await sorteo(2));
    await j.juntar(await sorteo(1));
    await listo();
    const [{ prepararEvento }, { paraSuPagina }, { sorteosDelEvento }] = await Promise.all([import("../ui/compartir"), import("../ui/history"), import("../ui/eventos")]);
    const { ev, logo } = paraSuPagina(leerEventos(network.name)[0] as never);
    expect(logo).toEqual(LOGO_DE_PRUEBA);
    expect((await prepararEvento("Feria", await sorteosDelEvento(ev), "es", { logo, de: claveDelEvento(elId()) })).enlaces).toBe(`${location.origin}/feria`);
  });

  it("un sorteo que no coincide con lo grabado sale de la página, y los que siguen no lo vuelven a mostrar", async () => {
    j.empezar("Feria");
    const f = aLaVista(), uno = await sorteo(1);
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await pronto(() => expect(cual.eventoDeAhora()?.usado).toBe(true));
    await listo();
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
    await anotarEnMisSorteos([1, { noCoincide: true }]);
    const antes = s.pedidos.length;
    cual.yaNoVaASuPagina(f);
    // Se pide solo, sin que nadie toque nada.
    await pronto(() => expect(s.pedidos.length).toBeGreaterThan(antes));
    await listo();
    expect((await loQueAbre("feria")).premios).toEqual([]);
    await j.juntar(await sorteo(2));
    await listo();
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 2"]);
  });
});

describe("lo que se suma o se saca a mano en Mis sorteos", () => {
  const enSuPagina = async (dir: string): Promise<Array<string | undefined>> => {
    await pronto(() => expect(cual.eventoDeAhora()?.falta).toBeUndefined());
    // El servicio recuerda unos segundos lo que alguien abre, y acá el reloj está quieto.
    ahora += 60_000;
    return (await loQueAbre(dir)).premios;
  };

  it("el que se suma aparece en su página, y el que se saca deja de estar", async () => {
    const c = await import("./cambiar"), uno = await sorteo(1);
    j.empezar("Feria");
    await listo();
    guardarEventos(network.name, sumarAEvento(leerEventos(network.name), elId(), uno));
    c.cambiaronSusSorteos(elId());
    expect(await enSuPagina("feria")).toEqual(["Premio 1"]);
    guardarEventos(network.name, quitarDeEvento(leerEventos(network.name), elId(), uno.enlace));
    c.cambiaronSusSorteos(elId(), uno.enlace);
    expect(await enSuPagina("feria")).toEqual([]);
  });

  it("el que se sacó y sigue a la vista deja de llevar su nombre, y no vuelve a entrar al guardarse en la red ni al recargar", async () => {
    const c = await import("./cambiar"), uno = await sorteo(1), guardado = await sorteo(1, { net: "testnet", contract: "C", id: "7" }), f = aLaVista();
    j.empezar("Feria");
    const feria = elId();
    laApp.drawn = {} as never;
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    f.evento = feria;
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    guardarEventos(network.name, quitarDeEvento(leerEventos(network.name), feria, uno.enlace));
    c.cambiaronSusSorteos(feria, uno.enlace);
    await pronto(() => expect(cual.nombreDelEvento(f)).toBe(""));
    // Se guardó en la red: su comprobante es otro, y el sorteo es el mismo. Recargada la página, su sello vuelve a decir de cuál era.
    const vuelto = { ...f, evento: feria } as Frozen;
    laApp.frozen = vuelto;
    cual.juntarAlEvento(vuelto, guardado.enlace, guardado.ganadores);
    await pronto(() => expect(vuelto.evento).not.toBe(feria));
    expect(cual.nombreDelEvento(vuelto)).toBe("");
    expect(await j.juntar(guardado, feria)).toBeNull();
    // Volver a decir que el evento sigue tampoco lo trae.
    ahora += cual.PAUSA_MS + 1;
    j.seguirConEste();
    await j.juntar(await sorteo(2));
    expect(leerEventos(network.name)[0]?.sorteos).toEqual([await sorteo(2)]);
    // Sumado otra vez a mano, se queda.
    guardarEventos(network.name, sumarAEvento(leerEventos(network.name), feria, guardado));
    expect(await j.juntar(guardado, feria)).toBe(feria);
  });
});

describe("lo que se cambia sin internet en un evento que ya no es el de ahora ni el anterior", () => {
  it("queda anotado, y su página lo muestra al volver a abrir", async () => {
    const c = await import("./cambiar"), uno = await sorteo(1), { OTRA_VEZ_MS } = await import("../nombre/mio");
    j.empezar("Feria");
    const feria = elId();
    await j.juntar(uno);
    await j.juntar(await sorteo(2));
    await listo();
    for (const otro of ["Cena", "Fiesta"]) {
      j.cerrarElEvento();
      j.empezar(otro);
      await listo();
    }
    expect([cual.loAnotado().ahora?.nombre, cual.loAnotado().antes?.nombre, localStorage.getItem("tinkazo.eventos-por-llevar.testnet")]).toEqual(["Fiesta", "Cena", null]);
    // Las vueltas que da sola no llegan a salir: se cierra la página antes.
    const deVerdad = globalThis.setTimeout;
    vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => ((OTRA_VEZ_MS as readonly number[]).includes(ms ?? 0) ? 0 : deVerdad(f, ms)));
    s.sinInternet(true);
    guardarEventos(network.name, quitarDeEvento(leerEventos(network.name), feria, uno.enlace));
    c.cambiaronSusSorteos(feria, uno.enlace);
    expect(localStorage.getItem("tinkazo.eventos-por-llevar.testnet")).toBe(JSON.stringify([feria]));
    await vi.dynamicImportSettled();
    await quieto();
    vi.resetModules();
    cual = await import("./cual");
    cual.conQuienOrganiza(() => cuenta);
    j = await import("./juntar");
    s.sinInternet(false);
    j.alAbrir();
    await pronto(() => expect(localStorage.getItem("tinkazo.eventos-por-llevar.testnet")).toBeNull());
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 2"]);
  });
});

describe("lo que nadie pidió publicar", () => {
  /** Uno que terminó y sigue a la vista. */
  async function salio(n: number): Promise<Frozen> {
    const f = aLaVista(), uno = await sorteo(n);
    cual.nombreDelEvento(f);
    laApp.drawn = {} as never;
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await vi.dynamicImportSettled();
    return f;
  }

  it("cambiarle el nombre a un evento sin dirección cambia solo el nombre", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    expect(await j.sacarLaDireccion()).toBe(true);
    const antes = s.pedidos.length;
    j.renombrar("Feria del libro");
    await listo();
    await quieto();
    expect([cual.nombreDelEvento(), leerEventos(network.name)[0]?.nombre, j.comoVa().como, s.pedidos.length - antes]).toEqual(["Feria del libro", "Feria del libro", "quieta", 0]);
    // La dirección se pide aparte, y es la del nombre nuevo.
    await j.ponerAlDia(j.laDeSuNombre(cual.eventoDeAhora() as never));
    expect((await loQueAbre("feria-del-libro")).premios).toEqual(["Premio 1"]);
  });

  it("Seguir con el de antes no suma el sorteo que está a la vista", async () => {
    j.empezar("Feria");
    await j.juntar(await sorteo(1));
    await listo();
    j.cerrarElEvento();
    const f = await salio(2);
    j.volverAlDeAntes();
    await vi.dynamicImportSettled();
    await listo();
    expect([j.cuantosSorteos(cual.eventoDeAhora() as never), cual.nombreDelEvento(f)]).toEqual([1, ""]);
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it.each(["con él a la vista", "después de recargar"])("el que se sacó a mano no entra solo en un evento nuevo, %s", async (como) => {
    const c = await import("./cambiar"), uno = await sorteo(1);
    j.empezar("Feria");
    const feria = elId(), f = await salio(1);
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    guardarEventos(network.name, quitarDeEvento(leerEventos(network.name), feria, uno.enlace));
    c.cambiaronSusSorteos(feria, uno.enlace);
    await pronto(() => expect(cual.nombreDelEvento(f)).toBe(""));
    j.cerrarElEvento();
    if (como === "con él a la vista") {
      // Aunque el evento del que se sacó ya no esté.
      guardarEventos(network.name, borrarEvento(leerEventos(network.name), feria));
      j.empezar("Cena");
    } else {
      j.empezar("Cena");
      expect(await j.juntar(uno, elId())).toBeNull();
    }
    await vi.dynamicImportSettled();
    await listo();
    expect([j.cuantosSorteos(cual.eventoDeAhora() as never), cual.nombreDelEvento(f)]).toEqual([0, ""]);
  });
});

describe("la dirección que se cambia o se saca", () => {
  it("si se perdió la respuesta al pedirla y mientras tanto salió otro sorteo, sigue siendo suya", async () => {
    let perdida = false;
    // El servicio la guarda y lo que contesta no llega.
    vi.stubGlobal("fetch", async (...x: Parameters<typeof fetch>) => {
      const r = await s.fetch(...x);
      if (perdida || x[1]?.method !== "POST" || new URL(String(x[0])).pathname === "/v1") return r;
      perdida = true;
      throw new TypeError("Failed to fetch");
    });
    j.empezar("Feria");
    await pronto(() => expect(j.comoVa().como).toBe("red"));
    expect(perdida).toBe(true);
    await j.juntar(await sorteo(1));
    await listo();
    expect([j.comoVa().como, cual.eventoDeAhora()?.dir, localStorage.getItem(POR_SABER)]).toEqual(["listo", "feria", null]);
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  const POR_SABER = "tinkazo.direcciones-por-saber.testnet";
  /** Se pide la del evento, el servicio la guarda y lo que contesta no llega: queda abierta sin que nadie de acá lo sepa. */
  async function abiertaSinSaber(nombre: string, dir: string): Promise<void> {
    let perdida = false;
    vi.stubGlobal("fetch", async (...x: Parameters<typeof fetch>) => {
      const r = await s.fetch(...x);
      if (perdida || x[1]?.method !== "POST" || new URL(String(x[0])).pathname === "/v1") return r;
      perdida = true;
      throw new TypeError("Failed to fetch");
    });
    j.empezar(nombre);
    await pronto(() => expect([perdida, j.comoVa().como]).toEqual([true, "red"]));
    expect((await loQueAbre(dir)).titulo).toBe(nombre);
    expect(anotado(claveDelEvento(elId()))).toBeNull();
    // Lo que se abrió recién queda unos segundos en la memoria del servicio.
    ahora += 60_000;
  }
  for (const que of ["se le cambia el nombre", "se borra", "se empiezan otros"] as const) it(`la que se guardó sin que llegara la respuesta deja de abrir si al evento ${que}`, async () => {
    await abiertaSinSaber("Feria", "feria");
    const id = elId();
    if (que === "se le cambia el nombre") {
      j.renombrar("Cena");
      await listo();
      expect((await loQueAbre("cena")).titulo).toBe("Cena");
    } else if (que === "se borra") {
      guardarEventos(network.name, []);
      (await import("./cambiar")).seBorroElEvento(id);
    } else for (const otro of ["Cena", "Fiesta"]) {
      j.cerrarElEvento();
      j.empezar(otro);
      await listo();
    }
    await pronto(() => expect(localStorage.getItem(POR_SABER)).toBeNull());
    await expect(loQueAbre("feria")).rejects.toThrow();
  });

  it("si se vuelve al nombre de antes sin haber sabido, la dirección es la misma y queda puesta", async () => {
    await abiertaSinSaber("Feria", "feria");
    s.sinInternet(true);
    j.renombrar("Cena");
    // Con un sorteo más, el enlace con que se la vuelve a pedir ya no es el de entonces.
    await j.juntar(await sorteo(1));
    await pronto(() => expect(j.comoVa().como).toBe("red"));
    s.sinInternet(false);
    j.renombrar("Feria");
    await listo();
    await pronto(() => expect(localStorage.getItem(POR_SABER)).toBeNull());
    expect([cual.eventoDeAhora()?.dir, (await loQueAbre("feria")).premios]).toEqual(["feria", ["Premio 1"]]);
  });

  it("sacar la dirección saca la del evento que se veía, aunque mientras espera su turno se empiece otro", async () => {
    j.empezar("Feria");
    await listo();
    // Un envío lento de ese evento tiene la fila ocupada.
    let suelta = (): void => undefined;
    const frena = new Promise<void>((r) => (suelta = r));
    vi.stubGlobal("fetch", async (...x: Parameters<typeof fetch>) => (await frena, s.fetch(...x)));
    await j.juntar(await sorteo(1));
    const saca = j.sacarLaDireccion();
    j.cerrarElEvento();
    j.empezar("Cena");
    suelta();
    expect(await saca).toBe(true);
    await listo();
    await expect(loQueAbre("feria")).rejects.toThrow();
    expect([cual.eventoDeAhora()?.dir, (await loQueAbre("cena")).titulo]).toEqual(["cena", "Cena"]);
  });

  it("la que se puso antes de que cambiaran solas lleva lo nuevo recién al mandarla, y lo que se saca deja de verse enseguida", async () => {
    const c = await import("./cambiar"), { acortar } = await import("../enlace-corto"), { eventoUrl } = await import("../protocol/evento"), { sorteosDelEvento } = await import("../ui/eventos"), { cualEs } = await import("../nombre/en-compartir");
    const uno = await sorteo(1);
    guardarEventos(network.name, [{ id: "viejo", nombre: "Feria", organizer: "", sorteos: [uno, await sorteo(2)] }]);
    const sorteos = await sorteosDelEvento(leerEventos(network.name)[0] as never), corto = await acortar(await eventoUrl("Feria", sorteos));
    expect(await ponerNombre("evento:Feria", "feria", { id: corto?.id as string, clave: corto?.corto.split("#")[1] ?? "", permiso: corto?.borrar as string, sorteos: sorteos.map(cualEs) })).toBe("listo");
    guardarEventos(network.name, sumarAEvento(renombrarEvento(leerEventos(network.name), "viejo", "Feria del libro"), "viejo", await sorteo(3)));
    c.seRenombroElEvento("viejo", "Feria del libro");
    c.cambiaronSusSorteos("viejo");
    await pronto(() => expect([localStorage.getItem("tinkazo.eventos-por-llevar.testnet"), anotado(claveDelEvento("viejo"))?.dir]).toEqual([null, "feria"]));
    expect([await loQueAbre("feria"), c.dondeSeVe("viejo")]).toEqual([{ titulo: "Feria", premios: ["Premio 1", "Premio 2"], ganaron: ["Beto", "Nora"] }, ""]);
    ahora += 60_000;
    guardarEventos(network.name, quitarDeEvento(leerEventos(network.name), "viejo", uno.enlace));
    c.cambiaronSusSorteos("viejo", uno.enlace);
    await pronto(() => expect(localStorage.getItem("tinkazo.eventos-por-llevar.testnet")).toBeNull());
    // El que se había sumado y todavía no se mandó no aparece por sacar otro.
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 2"]);
  });

  it("mientras se elige otra porque la del nombre nuevo tiene dueño, la de antes sigue trayendo los sorteos que salen", async () => {
    await deOtro("cena");
    j.empezar("Feria");
    await listo();
    j.renombrar("Cena");
    await listo();
    await j.juntar(await sorteo(1));
    await listo();
    expect([j.comoVa().como, cual.eventoDeAhora()?.era]).toEqual(["no", "feria"]);
    expect((await loQueAbre("feria")).premios).toEqual(["Premio 1"]);
  });

  it.each(["en la ventana", "desde Mis sorteos"])("sacada %s mientras la del nombre nuevo no abre, deja de abrir y tampoco se pide la nueva", async (donde) => {
    await deOtro("cena");
    j.empezar("Feria");
    await listo();
    j.renombrar("Cena");
    await listo();
    expect([j.comoVa().como, j.laQueAbreHoy(cual.eventoDeAhora() as never)]).toEqual(["no", "feria"]);
    expect(await (donde === "en la ventana" ? j.sacarLaDireccion() : dejarNombre(claveDelEvento(elId())))).toBe(true);
    const antes = s.pedidos.length;
    j.alAbrir();
    await listo();
    expect([j.comoVa().como, cual.eventoDeAhora()?.pide, j.laQueAbreHoy(cual.eventoDeAhora() as never), s.pedidos.length - antes]).toEqual(["quieta", undefined, "", 0]);
    await expect(loQueAbre("feria")).rejects.toThrow();
  });

  it("la de antes, anotada con su nombre: borrar el evento la nombra y la cierra", async () => {
    const c = await import("./cambiar"), { acortar } = await import("../enlace-corto"), { eventoUrl } = await import("../protocol/evento"), { sorteosDelEvento } = await import("../ui/eventos"), { cualEs } = await import("../nombre/en-compartir");
    guardarEventos(network.name, [{ id: "viejo", nombre: "Feria", organizer: "", sorteos: [await sorteo(1)] }]);
    const sorteos = await sorteosDelEvento(leerEventos(network.name)[0] as never), corto = await acortar(await eventoUrl("Feria", sorteos));
    expect(await ponerNombre("evento:Feria", "feria", { id: corto?.id as string, clave: corto?.corto.split("#")[1] ?? "", permiso: corto?.borrar as string, sorteos: sorteos.map(cualEs) })).toBe("listo");
    expect(await c.direccionDeEse("viejo")).toBe("feria");
    guardarEventos(network.name, []);
    c.seBorroElEvento("viejo");
    await pronto(() => expect([s.pedidos.some((x) => x.startsWith("DELETE")), localStorage.getItem("tinkazo.direcciones-por-dejar")]).toEqual([true, null]));
    await expect(loQueAbre("feria")).rejects.toThrow();
  });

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

  it("con la herramienta abierta en otra pestaña, la dirección que nace es una sola y queda puesta", async () => {
    vi.resetModules();
    (await import("./cual")).conQuienOrganiza(() => cuenta);
    const otra = await import("./juntar"), { CAMBIO_EL_NOMBRE } = await import("../nombre/bandera"), mira = (): void => otra.emparejar();
    document.addEventListener(CAMBIO_EL_NOMBRE, mira);
    try {
      j.empezar("Feria");
      await listo();
      expect(cual.eventoDeAhora()).toMatchObject({ dir: "feria" });
      expect([cual.eventoDeAhora()?.era, cual.eventoDeAhora()?.pide, cual.eventoDeAhora()?.falta, j.comoVa().como]).toEqual([undefined, undefined, undefined, "listo"]);
    } finally {
      document.removeEventListener(CAMBIO_EL_NOMBRE, mira);
    }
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
    await pronto(() => expect([s.pedidos.some((x) => x.startsWith("DELETE")), localStorage.getItem("tinkazo.direcciones-por-dejar")]).toEqual([true, null]));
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
    await pronto(() => expect(localStorage.getItem("tinkazo.direcciones-por-dejar")).toBe('["feria"]'));
    s.sinInternet(false);
    j.alAbrir();
    await pronto(() => expect(localStorage.getItem("tinkazo.direcciones-por-dejar")).toBeNull());
    expect(s.pedidos.slice(antes).some((x) => x.startsWith("DELETE"))).toBe(true);
    await expect(loQueAbre("feria")).rejects.toThrow();
  });

  it("con otro nombre desde Mis sorteos la dirección es la misma, y la herramienta, la página y el sorteo dicen el nuevo", async () => {
    const c = await import("./cambiar"), f = aLaVista(), uno = await sorteo(1);
    j.empezar("Feria");
    await listo();
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
    guardarEventos(network.name, renombrarEvento(leerEventos(network.name), elId(), "Feria del libro"));
    c.seRenombroElEvento(elId(), "Feria del libro");
    expect([cual.eventoDeAhora()?.nombre, cual.nombreDelEvento(f)]).toEqual(["Feria del libro", "Feria del libro"]);
    await pronto(() => expect(cual.eventoDeAhora()?.falta).toBeUndefined());
    expect(await loQueAbre("feria")).toMatchObject({ titulo: "Feria del libro", premios: ["Premio 1"] });
  });

  it.each(["sin internet", "con la primera ya tomada"])("con otro nombre desde Mis sorteos antes de tener dirección, %s, la que se pide es la del nombre nuevo", async (como) => {
    const c = await import("./cambiar");
    if (como === "con la primera ya tomada") await deOtro("feria");
    else s.sinInternet(true);
    j.empezar("Feria");
    await listo();
    expect([cual.eventoDeAhora()?.pide, cual.eventoDeAhora()?.dir, c.dondeSeVe(elId())]).toEqual(["feria", undefined, ""]);
    s.sinInternet(false);
    guardarEventos(network.name, renombrarEvento(leerEventos(network.name), elId(), "Feria del libro"));
    c.seRenombroElEvento(elId(), "Feria del libro");
    await pronto(() => expect(cual.eventoDeAhora()?.dir).toBe("feria-del-libro"));
    await listo();
    expect([(await loQueAbre("feria-del-libro")).titulo, c.dondeSeVe(elId())]).toEqual(["Feria del libro", "feria-del-libro"]);
    if (como === "sin internet") await expect(loQueAbre("feria")).rejects.toThrow();
  });

  it("corregir el nombre después de un sorteo lo corrige también en ese, aunque ya haya otro evento", async () => {
    j.empezar("Feira");
    const f = aLaVista(), uno = await sorteo(1);
    cual.juntarAlEvento(f, uno.enlace, uno.ganadores);
    await pronto(() => expect(j.cuantosSorteos(cual.eventoDeAhora() as never)).toBe(1));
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
    // Sacada y puesta otra vez, sigue siendo una que no se adivina. Con un nombre propio, la de ese nombre.
    expect(await j.sacarLaDireccion()).toBe(true);
    expect(j.laDeSuNombre(cual.eventoDeAhora() as never)).toMatch(/^sorteo-del-jueves-[2-9]{4}$/);
    await j.ponerAlDia(j.laDeSuNombre(cual.eventoDeAhora() as never));
    expect(cual.eventoDeAhora()?.dir).toMatch(/^sorteo-del-jueves-[2-9]{4}$/);
    j.renombrar("Feria");
    expect(j.laDeSuNombre(cual.eventoDeAhora() as never)).toBe("feria");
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
