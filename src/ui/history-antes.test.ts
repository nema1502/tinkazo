// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Mis sorteos de quien entra con el ingreso propio (#557): los que este equipo guardó con su cuenta de antes (la G de la sesión del
 * proveedor) se siguen viendo junto a los nuevos, sin copiarlos ni borrarlos. A la cadena se le pregunta también por esa cuenta, y
 * si se supo mientras se preguntaba, se le pregunta otra vez.
 */

const TK = `tk:${"a".repeat(64)}`;
const G = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const OTRA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

const h = vi.hoisted(() => ({ preguntas: [] as string[][], poner: null as null | ((got: { raffles: unknown[]; truncated: boolean }) => void), preguntar: null as null | (() => Promise<{ raffles: unknown[]; truncated: boolean } | null>), sinRespuesta: false, cortada: false, espera: null as Promise<void> | null }));

vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: `tk:${"a".repeat(64)}` }) }));
vi.mock("./llave-historia", () => ({
  sellosDeLaPersona: async (persona: string) => {
    const { loDeAntes } = await import("../ingreso/las-de-antes");
    h.preguntas.push([persona, ...loDeAntes(persona).cuentas]);
    if (h.espera) await h.espera;
    if (h.sinRespuesta) return null;
    return { raffles: [], truncated: h.cortada };
  },
  pintarLaOferta: (o: { poner: (got: { raffles: unknown[]; truncated: boolean }) => void; preguntar: () => Promise<{ raffles: unknown[]; truncated: boolean } | null> }) => {
    h.poner = o.poner;
    h.preguntar = o.preguntar;
  },
}));

const calma = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  h.preguntas = [];
  h.poner = null;
  h.preguntar = null;
  h.sinRespuesta = false;
  h.cortada = false;
  h.espera = null;
  (await import("../ingreso/las-de-antes")).olvidarLoDeAntes();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function conFilas() {
  const hist = await import("./history");
  const fila = { listHash: "aa", count: 2, numWinners: 1, round: 100, prize: "", names: ["Ana", "Beto"], winners: ["Ana"] };
  hist.remember({ ...fila, organizer: G, sealedAt: 1_000, id: "7" });
  hist.remember({ ...fila, organizer: TK, sealedAt: 2_000, id: "8", listHash: "bb" });
  hist.remember({ ...fila, organizer: OTRA, sealedAt: 3_000, id: "9", listHash: "cc" });
  return hist;
}

describe("Mis sorteos con las cuentas de antes", () => {
  it("sin saber su cuenta de antes, solo los nuevos", async () => {
    const hist = await conFilas();
    expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["8"]);
  });

  it("con su cuenta de antes, los de antes y los nuevos, y nunca los de otra persona", async () => {
    const hist = await conFilas();
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["8", "7"]);
    // Las filas de antes siguen a nombre de su cuenta de antes.
    expect(hist.historyOf(G).map((e) => e.id)).toEqual(["7"]);
  });

  it("a la cadena se le pregunta también por su cuenta de antes, y otra vez si se supo mientras tanto", async () => {
    const hist = await conFilas();
    await hist.askChain(TK);
    expect(h.preguntas).toEqual([[TK]]);
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    await hist.askChain(TK);
    await calma();
    expect(h.preguntas).toEqual([[TK], [TK, G]]);
    // Con lo mismo, no se vuelve a preguntar.
    await hist.askChain(TK);
    expect(h.preguntas).toHaveLength(2);
  });

  it("los eventos con nombre de su cuenta de antes se ven, y nunca los de otra persona", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
    document.body.innerHTML = html.slice(desde, html.indexOf("</section>", desde) + "</section>".length);
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const ev = await import("./eventos");
    const { network } = await import("../stellar/config");
    ev.guardarEventos(network.name, [...ev.crearEvento([], G, "Fiesta de antes", "e1"), ...ev.crearEvento([], OTRA, "Fiesta ajena", "e2")]);
    const hist = await conFilas();
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    hist.renderHistory(TK);
    await vi.waitFor(() => expect(document.getElementById("sec-history")?.innerHTML).toContain("Fiesta de antes"));
    expect(document.getElementById("sec-history")?.innerHTML).not.toContain("Fiesta ajena");
    vi.unstubAllGlobals();
  });

  it("con la bandera apagada, como hoy", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    const hist = await conFilas();
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["8"]);
  });

  it("lo que trae Buscar los de otros aparatos no se descarta: con las mismas cuentas de antes no se vuelve a preguntar", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
    document.body.innerHTML = html.slice(desde, html.indexOf("</section>", desde) + "</section>".length);
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const hist = await conFilas();
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    hist.renderHistory(TK);
    await calma();
    expect(h.preguntas).toHaveLength(1);
    await vi.waitFor(() => expect(h.poner).not.toBeNull());
    // Buscarlo: pregunta, y pone la respuesta.
    const got = await h.preguntar?.();
    expect(h.preguntas).toHaveLength(2);
    h.poner?.(got ?? { raffles: [], truncated: false });
    await hist.askChain(TK);
    await calma();
    expect(h.preguntas).toHaveLength(2);
    vi.unstubAllGlobals();
  });

  it("la respuesta de Buscarlo queda con las cuentas de antes de cuando se preguntó: si se supo otra en el medio, se pregunta otra vez", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
    document.body.innerHTML = html.slice(desde, html.indexOf("</section>", desde) + "</section>".length);
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const hist = await conFilas();
    hist.renderHistory(TK);
    await calma();
    await vi.waitFor(() => expect(h.poner).not.toBeNull());
    const got = await h.preguntar?.();
    // Mientras se preguntaba, el estado trajo su cuenta de antes.
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    h.poner?.(got ?? { raffles: [], truncated: false });
    const antes = h.preguntas.length;
    await hist.askChain(TK);
    await calma();
    expect(h.preguntas.slice(antes)).toEqual([[TK, G]]);
    vi.unstubAllGlobals();
  });

  it("si la pregunta con las cuentas de antes no contesta, Mis sorteos sigue con lo que ya había traído", async () => {
    const hist = await conFilas();
    h.cortada = true;
    await hist.askChain(TK);
    expect(hist.chainTruncated(TK)).toBe(true);
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    h.sinRespuesta = true;
    await hist.askChain(TK);
    expect(h.preguntas).toEqual([[TK], [TK, G]]);
    expect(hist.chainTruncated(TK)).toBe(true);
    // Y la vez siguiente se vuelve a preguntar con ellas.
    h.sinRespuesta = false;
    await hist.askChain(TK);
    expect(h.preguntas).toEqual([[TK], [TK, G], [TK, G]]);
  });

  it("si hay otra cuenta de antes sin unir, Mis sorteos lo dice con el botón que la abre", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
    document.body.innerHTML = html.slice(desde, html.indexOf("</section>", desde) + "</section>".length);
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const hist = await conFilas();
    (await import("../ingreso/por-unir")).anotarPorUnir("testnet", TK, true, localStorage);
    (await import("../ingreso/por-unir")).anotarPorUnir("mainnet", TK, true, localStorage);
    hist.renderHistory(TK);
    await vi.waitFor(() => expect(document.querySelector("#sec-history #in-por-unir button")).not.toBeNull());
    // Arriba de las tarjetas: al final de una lista larga no se encuentra.
    expect(document.getElementById("in-por-unir")?.nextElementSibling?.id).toBe("hist-list");
    vi.unstubAllGlobals();
  });
});

describe("la vuelta de la revisión de Mis sorteos", () => {
  it("mientras se pregunta otra vez con las cuentas de antes, lo que la cadena ya había traído sigue a la vista", async () => {
    const hist = await conFilas();
    h.cortada = true;
    await hist.askChain(TK);
    expect(hist.chainTruncated(TK)).toBe(true);
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    let soltar: () => void = () => undefined;
    h.espera = new Promise<void>((r) => (soltar = r));
    const pregunta = hist.askChain(TK);
    await calma();
    expect(h.preguntas).toEqual([[TK], [TK, G]]);
    // La respuesta anterior no se descarta mientras llega la nueva.
    expect(hist.chainTruncated(TK)).toBe(true);
    h.cortada = false;
    soltar();
    await pregunta;
    expect(hist.chainTruncated(TK)).toBe(false);
  });

  it("Ver el show de uno de su cuenta de antes completa esa fila, y lo que la sala ya vio no se olvida (#955)", async () => {
    const hist = await import("./history"), fila = { listHash: "aa", count: 3, numWinners: 3, round: 100, prize: "", names: ["Ana", "Beto", "Nora"], winners: ["Ana", "Nora", "Beto"], sealedAt: 1_000, id: "7" };
    hist.remember({ ...fila, organizer: G, vistos: 2 });
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    hist.remember({ ...fila, organizer: TK, vistos: 0 });
    expect(hist.historyOf(TK).map((e) => [e.id, e.vistos])).toEqual([["7", 2]]);
    hist.remember({ ...fila, organizer: TK, vistos: 3 });
    expect(hist.historyOf(TK).map((e) => [e.id, e.vistos])).toEqual([["7", 3]]);
  });

  it("Borrar de este navegador no toca lo guardado a nombre de su cuenta de antes, y deja de mostrarlo", async () => {
    const hist = await conFilas();
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["8", "7"]);
    hist.forget(TK);
    expect(hist.historyOf(TK)).toEqual([]);
    // Lo de la cuenta de antes queda como estaba, para la vuelta atrás.
    expect(hist.historyOf(G).map((e) => e.id)).toEqual(["7"]);
    // Y lo nuevo que se selle después sí se ve.
    hist.remember({ listHash: "dd", count: 2, numWinners: 1, round: 101, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], organizer: TK, sealedAt: Date.now() + 1_000, id: "10" });
    expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["10"]);
  });

  it("Borrar de este navegador se lleva también los nombres enteros de los premios de esos sorteos, y deja los de otra cuenta y los del otro modo", async () => {
    const hist = await conFilas(), nombres = await import("./lugares-de-meta");
    const suyo = "3 en orden: Premio 1, Premio 2, Premio 3.", ajeno = "2 en orden: Premio 1, Premio 2.", enOficial = "4 en orden: Premio 1, - x3.";
    const fila = { listHash: "ff", count: 2, numWinners: 1, round: 103, names: ["Ana", "Beto"], winners: ["Ana"], premios: ["Una cena para Nora"] };
    hist.remember({ ...fila, prize: suyo, organizer: TK, sealedAt: 4_000, id: "20" });
    hist.remember({ ...fila, listHash: "gg", prize: ajeno, organizer: OTRA, sealedAt: 5_000, id: "21" });
    localStorage.setItem("tinkazo.history.mainnet", JSON.stringify([{ ...fila, prize: enOficial, organizer: TK, sealedAt: 6_000, id: "22" }]));
    (await import("./nombres-de-premios")).ponerLosDelHistorial();
    expect([...nombres.enteros.keys()].sort()).toEqual([ajeno, suyo, enOficial]);
    hist.forget(TK);
    expect([...nombres.enteros.keys()].sort()).toEqual([ajeno, enOficial]);
    expect(localStorage.getItem("tinkazo.history.testnet")).not.toContain(suyo);
  });

  it("lo que su cuenta de antes selló después de Borrar sí se ve: la hora del borrado va en segundos, como la del sello", async () => {
    const hist = await conFilas();
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    hist.forget(TK);
    expect(hist.historyOf(TK)).toEqual([]);
    hist.remember({ listHash: "ee", count: 2, numWinners: 1, round: 102, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], organizer: G, sealedAt: Math.floor(Date.now() / 1000) + 5, id: "11" });
    expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["11"]);
  });

  it("Borrar anota la hora corregida, la misma de cada sello: con el reloj del aparato atrasado, lo sellado antes de Borrar no reaparece (#647)", async () => {
    // El reloj del aparato va diez minutos atrasado: la hora corregida le suma eso, y con ella se anota cada sello.
    const atraso = 600;
    vi.doMock("../stellar/hora-de-la-red", async (orig) => ({ ...(await orig<typeof import("../stellar/hora-de-la-red")>()), ahoraEnLaRed: () => Date.now() / 1000 + atraso }));
    try {
      const hist = await conFilas();
      (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
      // Sellado con su cuenta de antes cinco minutos antes de Borrar, en la hora corregida: el reloj del aparato todavía no llegó ahí.
      hist.remember({ listHash: "ff", count: 2, numWinners: 1, round: 103, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], organizer: G, sealedAt: Math.floor(Date.now() / 1000) + atraso - 300, id: "14" });
      expect(hist.historyOf(TK).map((e) => e.id)).toContain("14");
      hist.forget(TK);
      expect(hist.historyOf(TK)).toEqual([]);
      // Lo que su cuenta de antes selle después de Borrar, en esa misma hora, sí se ve.
      hist.remember({ listHash: "gg", count: 2, numWinners: 1, round: 104, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], organizer: G, sealedAt: Math.floor(Date.now() / 1000) + atraso + 5, id: "15" });
      expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["15"]);
    } finally {
      vi.doUnmock("../stellar/hora-de-la-red");
    }
  });

  it("Borrar con la cuenta del proveedor a la que se siguió desde el ingreso propio borra también lo de la sesión propia, y nada de otra cuenta", async () => {
    const hist = await conFilas();
    const { network } = await import("../stellar/config");
    const red = network.name === "mainnet" ? "mainnet" : "testnet";
    const sesion = { sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: "a".repeat(64), google: Date.now(), acepto: Date.now(), nombre: "Ana", foto: "", correo: "ana@example.org" };
    localStorage.setItem(`tinkazo.ingreso.sesion.${red}`, JSON.stringify(sesion));
    localStorage.setItem(`tinkazo.ingreso.por-el-proveedor.${red}`, "1");
    localStorage.setItem(`tinkazo.ingreso.por-el-proveedor.cuenta.${red}`, G);
    const ev = await import("./eventos");
    ev.guardarEventos(network.name, [...ev.crearEvento([], TK, "Fiesta propia", "e1"), ...ev.crearEvento([], OTRA, "Fiesta ajena", "e2")]);
    expect(hist.historyOf(G).map((e) => e.id)).toEqual(["8", "7"]);
    hist.forget(G);
    expect(hist.historyOf(G)).toEqual([]);
    expect(hist.historyOf(TK)).toEqual([]);
    expect(ev.leerEventos(network.name).map((e) => e.id)).toEqual(["e2"]);
    // Lo de otra cuenta queda.
    expect(hist.historyOf(OTRA).map((e) => e.id)).toEqual(["9"]);
  });

  it("lo de una cuenta de antes que se supo después de Borrar tampoco reaparece", async () => {
    const hist = await conFilas();
    hist.forget(TK);
    // El estado contesta después de borrar: recién ahí se sabe la cuenta de antes.
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    expect(hist.historyOf(TK)).toEqual([]);
  });

  it("con la cuenta del proveedor a la que se siguió desde el ingreso propio, también se ve lo sellado con la sesión propia", async () => {
    const hist = await conFilas();
    const { network } = await import("../stellar/config");
    const red = network.name === "mainnet" ? "mainnet" : "testnet";
    const sesion = { sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: "a".repeat(64), google: Date.now(), acepto: Date.now(), nombre: "Ana", foto: "", correo: "ana@example.org" };
    localStorage.setItem(`tinkazo.ingreso.sesion.${red}`, JSON.stringify(sesion));
    // Sin haber seguido por el proveedor desde la sesión propia, no.
    expect(hist.historyOf(G).map((e) => e.id)).toEqual(["7"]);
    localStorage.setItem(`tinkazo.ingreso.por-el-proveedor.${red}`, "1");
    localStorage.setItem(`tinkazo.ingreso.por-el-proveedor.cuenta.${red}`, G);
    expect(hist.historyOf(G).map((e) => e.id)).toEqual(["8", "7"]);
    // Otra cuenta, que no es la que se abrió desde la sesión propia, nunca ve lo de esa sesión.
    expect(hist.historyOf(OTRA).map((e) => e.id)).toEqual(["9"]);
  });
});

describe("Mis sorteos con el ingreso propio, sin lo de la llave", () => {
  it("si lo de la llave no baja, no se pregunta por la clave de la sesión propia ni se guarda una lista vacía", async () => {
    const preguntas: string[] = [];
    vi.doMock("./llave-historia", () => {
      throw new Error("no bajó");
    });
    vi.doMock("../stellar/seals", () => ({ sealsOfAccount: async (a: string) => (preguntas.push(a), { raffles: [], truncated: false }) }));
    try {
      const hist = await conFilas();
      await hist.askChain(TK);
      await hist.askChain(TK);
      expect(preguntas).toEqual([]);
    } finally {
      vi.doUnmock("../stellar/seals");
      vi.doMock("./llave-historia", () => ({
        sellosDeLaPersona: async () => ({ raffles: [], truncated: false }),
        pintarLaOferta: () => undefined,
      }));
    }
  });
});

describe("Retomar un sorteo de una cuenta de antes con el ingreso propio", () => {
  const sellada = { listHash: "dd", count: 2, numWinners: 1, round: 200, prize: "Torta", names: ["Ana", "Beto"], sealedAt: 5_000, id: "12", contract: "C1" };

  it("lo que se anota al sortearlo completa la fila de la cuenta de antes, sin crear otra", async () => {
    const hist = await import("./history");
    hist.remember({ ...sellada, organizer: G });
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    // Al retomarla y sortearla, la página anota a nombre de quien está adentro.
    hist.remember({ ...sellada, organizer: TK, winners: ["Beto"], porGrabar: false, drawTx: "tx1" });
    const deLaPersona = hist.historyOf(TK);
    expect(deLaPersona).toHaveLength(1);
    expect(deLaPersona[0]?.winners).toEqual(["Beto"]);
    // Sigue a nombre de la cuenta de antes, completa: con la bandera apagada esa cuenta la ve sorteada y no la ofrece retomar.
    expect(hist.historyOf(G).map((e) => [e.organizer, e.winners, e.porGrabar])).toEqual([[G, ["Beto"], false]]);
  });

  it("una fila de antes que Borrar dejó oculta no se completa: el sorteo hecho después se ve, a nombre de la sesión", async () => {
    const hist = await import("./history");
    hist.remember({ ...sellada, organizer: G });
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    hist.forget(TK);
    expect(hist.historyOf(TK)).toEqual([]);
    hist.remember({ ...sellada, organizer: TK, winners: ["Beto"], porGrabar: false });
    expect(hist.historyOf(TK).map((e) => [e.organizer, e.winners])).toEqual([[TK, ["Beto"]]]);
    // Lo de la cuenta de antes queda como estaba.
    expect(hist.historyOf(G)[0]?.winners).toBeUndefined();
  });

  it("con otro número de sorteo, o de una cuenta que no es suya, son dos filas", async () => {
    const hist = await import("./history");
    hist.remember({ ...sellada, organizer: G });
    hist.remember({ ...sellada, organizer: OTRA });
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    hist.remember({ ...sellada, organizer: TK, id: "13", winners: ["Ana"] });
    expect(hist.historyOf(TK)).toHaveLength(2);
    expect(hist.historyOf(OTRA)[0]?.winners).toBeUndefined();
  });

  it("con la bandera apagada, como hoy", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    const hist = await import("./history");
    hist.remember({ ...sellada, organizer: G });
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    hist.remember({ ...sellada, organizer: TK, winners: ["Beto"] });
    expect(hist.historyOf(G)[0]?.winners).toBeUndefined();
    expect(hist.historyOf(TK)).toHaveLength(1);
  });
});
