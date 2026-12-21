import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { ESPERA_DEL_VEREDICTO_MS, RETENCION_DEL_CONTRATO_S, anclaDeLaNoche, hayNocheQueDecir, laNocheDespues, nochesDe, type AnclaDeLaNoche } from "./noche-buscar";
import { NOCHE_SEGUNDOS, type SelloDeLaNoche } from "./noche";
import type { ChainRaffle } from "./stellar/seals";
import { contratosOficiales } from "./stellar/oficiales";

/**
 * De dónde sale la noche: del contrato mientras guarda los sorteos, del historial
 * cuando vencieron, y de ningún lado si no se pudo leer (y entonces no se afirma nada).
 */

const ANA = "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU";
const BETO = "GANI2NEENDLM6ZATXKFJ4DM5J63BCOUAY2XAFQQUSNVRIKESRYL7VEYH";
const OFICIAL = contratosOficiales("testnet").find((c) => c.vigente);
const CONTRATO = OFICIAL?.contractId as string;
const T0 = 1_797_000_000;
const huella = (n: number): string => n.toString(16).padStart(64, "0");
/** Una fuente del código con los saltos de línea de Linux: en la copia de Windows los archivos llegan con \r\n. */
const fuente = (f: string): string => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
/** Una hora después del primer sello: el contrato todavía guarda toda la noche. */
const RECIEN = { ahora: () => T0 + 3600 };

const raffle = (id: number, en: number, extra: Partial<ChainRaffle> = {}): ChainRaffle => ({
  id: String(id),
  contract: CONTRATO,
  organizer: ANA,
  listHash: huella(id),
  count: 40,
  numWinners: 1,
  round: 30_000_000 + id,
  sealedAt: T0 + en,
  prize: "",
  drawn: true,
  ...extra,
});
const ancla = (x: ChainRaffle, delHistorial: AnclaDeLaNoche["delHistorial"] = null): AnclaDeLaNoche => ({
  red: "testnet",
  delHistorial,
  sello: { id: x.id, contract: CONTRATO, organizer: x.organizer, listHash: x.listHash, round: x.round, count: x.count, sealedAt: x.sealedAt, drawn: x.drawn },
});

describe("la noche, de dónde sale", () => {
  it("del contrato, cuando los sorteos del evento todavía están en él", async () => {
    const todos = [raffle(1, 0), raffle(2, 600), raffle(3, 900), raffle(4, 1200, { organizer: BETO })];
    const r = await nochesDe(
      [ancla(todos[0] as ChainRaffle), ancla(todos[1] as ChainRaffle)],
      {
        delContrato: (c) => (c === CONTRATO ? { todos, truncated: false } : null),
        historial: async () => Promise.reject(new Error("no se pide")),
      },
      RECIEN,
    );
    expect(r.sinMirar).toBe(0);
    expect(r.noches[0]?.completo).toBe(true);
    expect(r.noches).toHaveLength(1);
    expect(r.noches[0]?.escondidos.map((s) => s.id)).toEqual(["3"]);
  });

  it("con el contrato cortado antes de la noche, la noche queda incompleta", async () => {
    const todos = [raffle(1, 0), raffle(2, 600)];
    const r = await nochesDe([ancla(todos[0] as ChainRaffle)], { delContrato: () => ({ todos, truncated: true }) }, RECIEN);
    expect(r.noches[0]?.completo).toBe(false);
    const conViejos = [...todos, raffle(0, -NOCHE_SEGUNDOS - 10)];
    const r2 = await nochesDe([ancla(todos[0] as ChainRaffle)], { delContrato: () => ({ todos: conViejos, truncated: true }) }, RECIEN);
    expect(r2.noches[0]?.completo).toBe(true);
  });

  it("cerca de que el contrato borre el principio de la noche, la noche no se da por completa", async () => {
    // El sorteo escondido se selló antes que el del evento, así que el contrato lo borra antes.
    const todos = [raffle(1, 0), raffle(2, 600)];
    const leer = { delContrato: () => ({ todos, truncated: false }) };
    const casiVencido = { ahora: () => T0 - NOCHE_SEGUNDOS + RETENCION_DEL_CONTRATO_S.testnet - 3600 };
    expect((await nochesDe([ancla(todos[1] as ChainRaffle)], leer, casiVencido)).noches[0]?.completo).toBe(false);
    const aTiempo = { ahora: () => T0 + 3 * 86_400 };
    expect((await nochesDe([ancla(todos[1] as ChainRaffle)], leer, aTiempo)).noches[0]?.completo).toBe(true);
  });

  it("un evento de más de 12 horas se lee hasta 12 horas después de su última tanda", async () => {
    const pedidos: { desde: number; hasta: number }[] = [];
    const h = (x: ChainRaffle) => ancla(x, { ledger: 900, closedAt: x.sealedAt });
    await nochesDe([h(raffle(1, 0)), h(raffle(2, 16 * 3600))], {
      historial: async (op) => {
        pedidos.push({ desde: op.desde, hasta: op.hasta });
        return { ok: true, sellos: [], completo: true };
      },
    });
    expect(pedidos).toEqual([{ desde: T0 - NOCHE_SEGUNDOS, hasta: T0 + 16 * 3600 + NOCHE_SEGUNDOS }]);
  });

  it("en Comprobar, una tanda hermana de hace 14 horas de un evento largo cuenta en la noche", async () => {
    const vieja = raffle(1, 0);
    const propio = raffle(2, 14 * 3600);
    const todos = [vieja, propio];
    const r = await nochesDe([ancla(propio)], { delContrato: () => ({ todos, truncated: false }) }, { hermanas: [{ id: "1" }, { id: "2" }], ahora: () => T0 + 86_400 });
    expect(r.noches[0]?.enElEvento.map((s) => s.id)).toEqual(["1", "2"]);
    // Sin hermanas, ese sorteo queda antes de la noche del propio.
    const sin = await nochesDe([ancla(propio)], { delContrato: () => ({ todos, truncated: false }) }, { ahora: () => T0 + 86_400 });
    expect(sin.noches[0]?.enElEvento.map((s) => s.id)).toEqual(["2"]);
  });

  it("las cuentas del evento se leen a la vez: una lenta no hace esperar a la otra", async () => {
    const empezadas: string[] = [];
    let soltar: () => void = () => undefined;
    const freno = new Promise<void>((r) => (soltar = r));
    const fin = nochesDe([ancla(raffle(1, 0), { ledger: 1, closedAt: T0 }), ancla(raffle(2, 60, { organizer: BETO }), { ledger: 2, closedAt: T0 + 60 })], {
      historial: async (op) => {
        empezadas.push(op.organizer);
        await freno;
        return { ok: true, sellos: [], completo: true };
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(empezadas).toEqual([ANA, BETO]);
    soltar();
    expect((await fin).noches).toHaveLength(2);
  });

  it("del historial, cuando el sello salió de ahí, con la noche alrededor del primero", async () => {
    const pedidos: unknown[] = [];
    const delHistorial: SelloDeLaNoche[] = [
      { stx: "c".repeat(64), organizer: ANA, listHash: huella(1), round: 30_000_001, count: 40, sealedAt: T0, drawn: null },
      { stx: "d".repeat(64), organizer: ANA, listHash: huella(5), round: 30_000_005, count: 40, sealedAt: T0 + 50, drawn: true },
    ];
    const r = await nochesDe([ancla(raffle(1, 0), { ledger: 900, closedAt: T0 })], {
      delContrato: () => null,
      historial: async (op) => {
        pedidos.push(op);
        return { ok: true, sellos: delHistorial, completo: true };
      },
    });
    expect(pedidos).toEqual([{ red: "testnet", organizer: ANA, desde: T0 - NOCHE_SEGUNDOS, hasta: T0 + NOCHE_SEGUNDOS, cerca: { ledger: 900, closedAt: T0 } }]);
    expect(r.noches[0]?.enElEvento).toHaveLength(1);
    expect(r.noches[0]?.escondidos.map((s) => s.listHash)).toEqual([huella(5)]);
  });

  it("en Comprobar, del historial, una tanda hermana de hace 14 horas se pide por su hash y estira la noche", async () => {
    const stx = (c: string): string => c.repeat(64);
    const propio: SelloDeLaNoche = { stx: stx("a"), contract: CONTRATO, organizer: ANA, listHash: huella(2), round: 30_000_002, count: 40, sealedAt: T0 + 14 * 3600, drawn: null };
    const vieja: SelloDeLaNoche = { ...propio, stx: stx("b"), listHash: huella(1), round: 30_000_001, sealedAt: T0 };
    const ajena: SelloDeLaNoche = { ...vieja, stx: stx("c"), organizer: BETO };
    const pedidos: { desde: number; hasta: number }[] = [];
    const porHash: string[] = [];
    const r = await nochesDe(
      [{ red: "testnet", delHistorial: { ledger: 900, closedAt: propio.sealedAt }, sello: propio }],
      {
        historial: async (op) => {
          pedidos.push({ desde: op.desde, hasta: op.hasta });
          return { ok: true, sellos: [], completo: false };
        },
        porHash: async (_red, h) => {
          porHash.push(h);
          return h === vieja.stx ? vieja : h === ajena.stx ? ajena : null;
        },
      },
      { hermanas: [{ stx: stx("b") }, { stx: stx("a") }, { stx: stx("c") }, { stx: stx("d") }, { id: "9" }] },
    );
    // La propia no se pide: ya está comprobada. Las otras sí, una por una.
    expect(porHash.sort()).toEqual([stx("b"), stx("c"), stx("d")]);
    // La noche va desde 12 horas antes de la hermana vieja, no desde 12 horas antes del propio.
    expect(pedidos).toEqual([{ desde: T0 - NOCHE_SEGUNDOS, hasta: propio.sealedAt + NOCHE_SEGUNDOS }]);
    expect(r.noches[0]?.enElEvento.map((s) => s.stx)).toEqual([stx("b"), stx("a")]);
    // Se pudieron ver la propia, la vieja y la de otra cuenta. La que no se encontró y la que no trae hash, no.
    expect([...(r.vistas ?? [])].sort()).toEqual([stx("a"), stx("b"), stx("c")]);
  });

  it("si no se pudo leer, no hay noche y se cuenta como sin mirar", async () => {
    const a = ancla(raffle(1, 0));
    expect(await nochesDe([a], { delContrato: () => null })).toEqual({ noches: [], sinMirar: 1 });
    const h = ancla(raffle(1, 0), { ledger: 1, closedAt: T0 });
    expect(await nochesDe([h], { historial: async () => ({ ok: false }) })).toEqual({ noches: [], sinMirar: 1 });
    expect(await nochesDe([h], { historial: async () => Promise.reject(new Error("x")) })).toEqual({ noches: [], sinMirar: 1 });
  });

  it("el ancla sale del sello comprobado: del contrato con su número, del historial con su transacción", () => {
    const contrato = OFICIAL as NonNullable<typeof OFICIAL>;
    const sello = { id: "7", organizer: ANA, listHash: huella(7), count: 40, numWinners: 1, round: 30_000_007, sealedAt: T0, meta: "", drawn: true };
    const revision = { ancla: { tipo: "oficial", contrato, id: "7" }, registro: { wasm: null, siguiente: null, sello, resultado: null }, fuente: "estado", historial: null } as const;
    // El hash del sello que trae el enlace no se lleva: nadie lo comprobó (una versión anterior lo recibía como segundo argumento).
    const delEstado = (anclaDeLaNoche as (...a: unknown[]) => ReturnType<typeof anclaDeLaNoche>)(revision, "e".repeat(64));
    expect(delEstado).toEqual({
      red: "testnet",
      delHistorial: null,
      sello: { id: "7", contract: CONTRATO, organizer: ANA, listHash: huella(7), round: 30_000_007, count: 40, sealedAt: T0, drawn: true },
    });
    const h = { hash: "f".repeat(64), hashInterior: "f".repeat(64), contractId: CONTRATO, organizer: ANA, listHash: huella(7), count: 40, numWinners: 1, round: 30_000_007, meta: "", closedAt: T0, ledger: 77 };
    const delHist = anclaDeLaNoche({ ancla: { tipo: "oficial", contrato, id: "7" }, registro: null, fuente: "historial", historial: { ok: true, sello: h } });
    expect(delHist?.delHistorial).toEqual({ ledger: 77, closedAt: T0 });
    expect(delHist?.sello.stx).toBe("f".repeat(64));
    expect(delHist?.sello.id).toBeUndefined();
    expect(anclaDeLaNoche({ ancla: { tipo: "libre" }, registro: null, fuente: "estado", historial: null })).toBeNull();
  });
});

describe("el veredicto no espera a la noche", () => {
  it("muestra ya, dice que está mirando, y vuelve a mostrar cuando termina, aunque la lectura falle", async () => {
    const pasos: string[] = [];
    let soltar: () => void = () => undefined;
    const lectura = new Promise<void>((r) => (soltar = r));
    const fin = laNocheDespues({ mostrar: () => pasos.push("mostrar"), buscar: () => lectura, mirando: (si) => pasos.push(si ? "mirando" : "listo") });
    // Mientras la noche no llega, el veredicto ya se mostró.
    expect(pasos).toEqual(["mirando", "mostrar"]);
    soltar();
    await fin;
    expect(pasos).toEqual(["mirando", "mostrar", "listo", "mostrar"]);
    const conError: string[] = [];
    await laNocheDespues({ mostrar: () => conError.push("mostrar"), buscar: () => Promise.reject(new Error("x")), mirando: (si) => conError.push(String(si)) });
    expect(conError).toEqual(["true", "mostrar", "false", "mostrar"]);
  });

  it("la página del evento deja de revisar antes de buscar la noche, y la busca con laNocheDespues", () => {
    const codigo = fuente("src/evento.ts");
    const main = codigo.slice(codigo.indexOf("async function main()"));
    const deja = main.indexOf("revisando = false;\n  await N.laNocheDespues(");
    expect(deja).toBeGreaterThan(-1);
    expect(main).not.toContain("await buscarLaNoche()");
  });
});

describe("el veredicto espera a la noche solo un rato", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("pasado el tope, el veredicto sale con lo comprobado y la noche sigue mirando", async () => {
    vi.useFakeTimers();
    const pasos: string[] = [];
    let soltar: () => void = () => undefined;
    const lectura = new Promise<void>((r) => (soltar = r));
    const fin = laNocheDespues({
      mostrar: () => pasos.push("mostrar"),
      buscar: () => lectura,
      mirando: (si) => pasos.push(si ? "mirando" : "listo"),
      tope: { ms: ESPERA_DEL_VEREDICTO_MS, vencio: () => pasos.push("vencio") },
    });
    vi.advanceTimersByTime(ESPERA_DEL_VEREDICTO_MS - 1);
    expect(pasos).toEqual(["mirando", "mostrar"]);
    vi.advanceTimersByTime(1);
    expect(pasos).toEqual(["mirando", "mostrar", "vencio", "mostrar"]);
    soltar();
    await fin;
    expect(pasos).toEqual(["mirando", "mostrar", "vencio", "mostrar", "listo", "mostrar"]);
  });

  it("si la noche llega antes del tope, el tope no se cumple", async () => {
    vi.useFakeTimers();
    const pasos: string[] = [];
    await laNocheDespues({ mostrar: () => pasos.push("mostrar"), buscar: async () => undefined, mirando: () => undefined, tope: { ms: 3000, vencio: () => pasos.push("vencio") } });
    vi.advanceTimersByTime(10_000);
    expect(pasos).toEqual(["mostrar", "mostrar"]);
    expect(ESPERA_DEL_VEREDICTO_MS).toBeLessThanOrEqual(3000);
  });
});

describe("Comprobar con un sorteo suelto", () => {
  const contrato = OFICIAL as NonNullable<typeof OFICIAL>;
  const sello = { id: "7", organizer: ANA, listHash: huella(7), count: 40, numWinners: 1, round: 30_000_007, sealedAt: T0, meta: "", drawn: true };
  const r = { ancla: { tipo: "oficial", contrato, id: "7" }, registro: { wasm: null, siguiente: null, sello, resultado: null }, fuente: "estado", historial: null } as const;

  it("habla de la noche mientras mira o si no pudo, solo si el comprobante dice ser una tanda de un evento", () => {
    expect(hayNocheQueDecir({}, r)).toBe(false);
    expect(hayNocheQueDecir({ noche: { t: [{ id: "6" }, { id: "7" }] } }, r)).toBe(true);
    expect(hayNocheQueDecir({ noche: { t: [{ id: "6" }, { id: "7" }] } }, { ancla: { tipo: "libre" }, registro: null, fuente: "estado", historial: null })).toBe(false);
  });
});

describe("lo que hacen las páginas con la noche", () => {
  const evento = fuente("src/evento.ts");
  const verify = fuente("src/verify.ts");

  it("la página del evento no pinta el verde mientras mira la noche", () => {
    const pintar = evento.slice(evento.indexOf("function pintarVeredicto()"));
    const mirando = pintar.indexOf("if (mirandoLaNoche && hayNocheQueMirar && !esperaVencida) return veredicto(\"working\"");
    const verde = pintar.indexOf("veredicto(\"ok\"");
    expect(mirando).toBeGreaterThan(-1);
    expect(mirando).toBeLessThan(verde);
  });

  it("Comprobar lee la noche del historial solo si el comprobante dice ser una tanda de un evento", () => {
    expect(verify).toContain("if (atestiguado && delHistorial && proof.noche) void cargarNoche(proof, r, null);");
  });

  it("Comprobar dice cuando no pudo mirar la noche, en vez de callar", () => {
    const cargar = verify.slice(verify.indexOf("async function cargarSellos("), verify.indexOf("function pintarNoche()"));
    expect(cargar).toContain("return nocheSinMirar();");
    expect(cargar).toContain("nocheVista = decir ? { sinMirar: true } : null;");
    expect(verify).toContain('t("nocheSinMirar")');
  });

  it("Comprobar no dice Mirando ni No se pudo mirar de un sorteo suelto", () => {
    const sinMirar = verify.slice(verify.indexOf("function nocheSinMirar()"), verify.indexOf("async function cargarNoche("));
    expect(sinMirar).toContain("!N.hayNocheQueDecir(actual.proof, actual.r)");
    expect(verify).toContain("mirandoLaNoche = decir;");
  });

  it("del historial, Comprobar pide las tandas hermanas por su hash y no toma por ajena la que no pudo ver", () => {
    expect(verify).toContain("porHash: async (red, stx)");
    expect(verify).toContain("N.tandaDelComprobante(ancla.sello, contrato, hermanas, N.sellosDeLaNoche(noche), vista)");
    expect(verify).toContain('t("nocheTandaSinVerUna")');
  });

  it("la página del evento espera a la noche solo hasta el tope, y saca los sorteos de las otras partes del amarillo", () => {
    expect(evento).toContain("tope: { ms: N.ESPERA_DEL_VEREDICTO_MS, vencio: () => (esperaVencida = true) }");
    expect(evento).toContain("N.conOtrasPartes(n, otras)");
  });

  it("Esa noche avisa al lector de pantalla cuando aparece o cambia, sin repetir lo mismo", () => {
    // Escondida en el HTML hasta que se prenda para todos: con `?noche=1`, la página la muestra vacía antes de llenarla.
    expect(readFileSync("evento.html", "utf8")).toContain('<div id="ev-noche" role="status" aria-live="polite" hidden></div>');
    expect(readFileSync("verificar.html", "utf8")).toContain('<div id="v-noche" role="status" aria-live="polite" hidden></div>');
    expect(evento).toContain('if (laNoche) $("ev-noche").hidden = false;');
    expect(verify).toContain('if (conNoche) $("v-noche").hidden = false;');
    expect(evento).toContain("if (html === nocheHtml) return;");
    expect(verify).toContain("if (html === nocheHtml) return;");
  });
});
