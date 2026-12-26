// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * La práctica muestra la misma espera que un sorteo de verdad (`freeze.ts`): Probar con un ejemplo y el ejemplo que se mira solo
 * (`?demo=`) abren la espera en grande al sellar. Con los parámetros de los auditores, con `?grande=0` y con lo que la persona ya
 * soltó, sigue en la página. El modo stand no la abre nunca. Las reglas (`ensayo-modo.ts` y `vista-grande.ts`) son las de verdad.
 */

const h = vi.hoisted(() => ({ pedir: vi.fn(() => "pedida"), soltar: vi.fn(), mostrar: vi.fn((..._a: unknown[]) => true), sealOnChain: vi.fn(), bajadas: 0 }));

vi.mock("./espera", () => ({
  // Al terminar un `import()` se lee `then` del módulo: con eso se cuenta cada bajada, aunque el simulacro ya esté armado.
  get then() {
    h.bajadas++;
    return undefined;
  },
  mostrarEspera: (...a: unknown[]) => h.mostrar(...a),
  esperaAbierta: () => false,
  nacioElNumero: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => h.pedir(), soltarPantallaCompleta: () => h.soltar() }));
vi.mock("../stellar/hora-de-la-red", async (orig) => ({ ...(await orig<typeof import("../stellar/hora-de-la-red")>()), conocerLaHora: async () => undefined }));
vi.mock("../reloj-de-la-ronda", async (orig) => ({ ...(await orig<typeof import("../reloj-de-la-ronda")>()), medirElReloj: async () => undefined }));
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async () => undefined,
  hideTxStatus: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: (...a: unknown[]) => h.sealOnChain(...a),
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c, origenActual: () => "" }));
// Con una cuenta abierta, que es el caso delicado: la práctica igual no graba nada.
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  billeteraEnOtraRed: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: "GAAA" }),
  frenarPorOtraRed: async () => false,
}));
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: async () => true, marcarSellandoAhora: () => undefined }));
vi.mock("./participants", () => ({ cerrarLista: () => undefined, olvidarBorrador: () => undefined, parseNames: () => ["Ana", "Beto"], setList: () => undefined }));
vi.mock("./red", () => ({
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  patrocinioDelError: () => null,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./pantalla", () => ({}));
vi.mock("./compartir", () => ({}));
vi.mock("../protocol/firma", () => ({ prepararFirma: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");

sinIntervalosSueltos();

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  for (const f of [h.pedir, h.soltar, h.mostrar, h.sealOnChain]) f.mockClear();
  h.bajadas = 0;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Element.prototype.scrollIntoView = () => undefined;
});

/** Sella como la página: con el ensayo o el stand prendidos si se pide. Devuelve cuántos segundos faltan para el número. */
async function sellar(busqueda: string, modo: "" | "ensayo" | "stand" = "", soltada = false): Promise<number> {
  history.replaceState(null, "", `/${busqueda}`);
  const m = await import("../ensayo-modo");
  if (modo === "ensayo") m.marcarEnsayo(true);
  if (modo === "stand") m.marcarStand(true);
  if (soltada) (await import("./vista-grande")).rechazarGrande();
  const { freeze, secondsToRound } = await import("./freeze");
  const { app } = await import("../state");
  const sellado = freeze();
  // La pantalla completa se pide en el mismo toque, antes de esperar nada: después el navegador ya no la da.
  const enElToque = h.pedir.mock.calls.length;
  await sellado;
  expect(app.frozen?.names).toEqual(["Ana", "Beto"]);
  expect(h.pedir.mock.calls.length).toBe(enElToque);
  const faltan = secondsToRound();
  await vi.dynamicImportSettled();
  return faltan;
}
const abrioSola = (): boolean => h.mostrar.mock.calls.some(([, o]) => (o as { alSellar?: boolean }).alSellar === true);

/** Ni menos de lo prometido ni más de veinte: la ronda cae hasta tres segundos después. */
const comoLaPractica = (s: number): void => {
  expect(s).toBeGreaterThanOrEqual(14);
  expect(s).toBeLessThanOrEqual(20);
};

describe("Probar con un ejemplo", () => {
  it("al sellar pide la pantalla completa en el toque y abre la espera en grande, sin grabar nada", async () => {
    comoLaPractica(await sellar("", "ensayo"));
    expect(h.pedir).toHaveBeenCalledTimes(1);
    expect(abrioSola()).toBe(true);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("quien ya soltó la pantalla grande no la ve abrirse en la segunda práctica", async () => {
    await sellar("", "ensayo", true);
    expect(h.pedir).not.toHaveBeenCalled();
    expect(h.mostrar).not.toHaveBeenCalled();
  });

  it("con ?grande=0 sigue en la página", async () => {
    await sellar("?grande=0", "ensayo");
    expect(h.mostrar).not.toHaveBeenCalled();
  });

  it("la espera baja con la página quieta, como en un sorteo de verdad: el toque ya la encuentra", async () => {
    (await import("../ensayo-modo")).marcarEnsayo(true);
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    await vi.dynamicImportSettled();
    expect(h.bajadas).toBeGreaterThan(0);
    expect(h.mostrar).not.toHaveBeenCalled();
  });
});

describe("el ejemplo que se mira solo", () => {
  it("abre la espera en grande y dura lo mismo que la práctica", async () => {
    comoLaPractica(await sellar("?demo=race"));
    expect(abrioSola()).toBe(true);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it.each([["?demo=race&lead=3", 6], ["?demo=race&n=12", 13], ["?demo=race&grande=0", 13], ["?demo=race&instant=1", 13]] as const)("los auditores no cambian: %s no abre nada y espera lo de siempre", async (busqueda, tope) => {
    expect(await sellar(busqueda)).toBeLessThanOrEqual(tope);
    expect(h.mostrar).not.toHaveBeenCalled();
  });

  it("quien ya soltó la pantalla grande no la ve abrirse ni espera de más: sin viaje, tres segundos", async () => {
    expect(await sellar("?demo=race", "", true)).toBeLessThanOrEqual(6);
    expect(h.mostrar).not.toHaveBeenCalled();
  });

  it("soltarla no cambia lo que mide un auditor: con ?n= sigue lo de siempre", async () => {
    expect(await sellar("?demo=race&n=12", "", true)).toBeGreaterThanOrEqual(9);
  });

  it("?grande=1 la fuerza, y ?lead= sigue mandando en cuánto dura", async () => {
    expect(await sellar("?demo=race&lead=4&grande=1")).toBeLessThanOrEqual(7);
    expect(abrioSola()).toBe(true);
  });
});

it("el modo stand no la abre", async () => {
  await sellar("", "stand");
  expect(h.pedir).not.toHaveBeenCalled();
  expect(h.mostrar).not.toHaveBeenCalled();
});
