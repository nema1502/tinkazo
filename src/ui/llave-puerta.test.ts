// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { todoQuieto } from "../prueba-todo-quieto";
import { claveDeActivadas } from "../llave/activada";
import { caminoDeSello } from "../llave/camino";
import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import type { ChainRaffle } from "../stellar/seals";
import type { Entry } from "./history";

/**
 * A quién se le ofrece preparar este aparato (`llave-sello.ts`, con Mis sorteos de verdad): la oferta la cierra haber sellado con la
 * cuenta del proveedor, no con la llave. Quien ya sella con la huella en el celular, en la compu toca Buscarlo, ve sus sorteos y
 * puede preparar la compu.
 */

const ANA = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const C_DE_ANA = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
const LISTA = ["Ana", "Beto", "Nora"];
const HUELLA = bytesToHex(listHash(LISTA));

const h = vi.hoisted(() => ({
  red: "testnet" as "testnet" | "mainnet",
  activacion: "falta" as string,
  sellos: [] as unknown[],
  lp: null as unknown,
  /** Mientras no se resuelva, Mis sorteos sigue bajando. */
  bajaMisSorteos: Promise.resolve() as Promise<void>,
}));

vi.mock("../stellar/seals", async (orig) => ({
  ...(await orig<typeof import("../stellar/seals")>()),
  escanearContrato: async () => ({ todos: h.sellos, truncated: false, leerGanadores: async () => undefined }),
  sealsOfAccount: async (quien: string) => ({ raffles: (h.sellos as ChainRaffle[]).filter((r) => r.organizer === quien), truncated: false }),
}));
vi.mock("../stellar/oficiales", async (orig) => ({ ...(await orig<typeof import("../stellar/oficiales")>()), contratosOficiales: () => [{ contractId: "CREAL", rpcUrl: "https://rpc.example.org" }] }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, get name() { return h.red; }, contractId: "CREAL" } };
});
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { estadoOficial: async () => ({ activacion: h.activacion }) } }));
vi.mock("../llave/bandera", () => ({ armadoDeLlave: () => "1", redDeLaLlave: () => h.red }));
vi.mock("../llave/rp", () => ({ rpDeLaLlave: () => ({ rpId: "localhost", origenes: ["http://localhost:3000"], red: h.red }) }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({}), llaveCargada: () => ({ laLlaveDeLaPagina: () => h.lp, contextoDelArmado: () => null }), precargarLlave: () => undefined }));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: async () => ({ enApp: false, puedeSellar: true, tipo: "compu" }) }));
vi.mock("../campana/en-curso", () => ({ esListaDeCampana: () => false, listaCambiadaDeLaCampana: () => false }));
vi.mock("./sello-seguro", () => ({ leerPendiente: () => null }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false }));
vi.mock("./anchor", () => ({ hideTxStatus: () => undefined, resolverSelloEnLaRed: async () => ({ estado: "no-se-sabe", error: null }), showTxStatus: () => undefined, stepLabel: (p: string) => p }));
vi.mock("./cuenta-abierta", () => ({ viaDe: () => "google" }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => undefined, puedeCambiarDeModo: () => true, haceFaltaConfirmar: () => false, yaConfirmoPrimerOficial: () => true, marcarPrimerOficial: () => undefined }));
vi.mock("./wallet-ui", () => ({ cerrarSesion: () => undefined, claveDeSellar: () => "freeze", currentSession: () => ({ address: ANA, label: "google" }) }));
vi.mock("./participants", () => ({ listaBloqueada: () => false, parseNames: () => LISTA }));
vi.mock("./turnos", () => ({ amigoRepetido: () => null, ordenNoCabe: () => false }));
vi.mock("./freeze", () => ({ resumeFrozen: () => undefined }));

/** Un sorteo como lo trae la cadena: lo organiza la cuenta con que se selló. */
const enLaCadena = (o: Partial<ChainRaffle> = {}): ChainRaffle => ({ id: "42", contract: "CREAL", organizer: C_DE_ANA, listHash: HUELLA, count: 3, numWinners: 1, round: 100, sealedAt: 1_800_000_000, prize: "Una mochila", drawn: false, ...o });
/** Un sorteo como lo anota este navegador al sellar: siempre a nombre de la sesión, y con la llave, con su cuenta de sellar. */
const fila = (o: Partial<Entry> = {}): Entry => ({ organizer: ANA, listHash: HUELLA, count: 3, numWinners: 1, round: 100, sealedAt: 1_800_000_000, prize: "Una mochila", id: "7", contract: "CREAL", ...o });
const guardar = (filas: Entry[]): void => localStorage.setItem(`tinkazo.history.${h.red}`, JSON.stringify(filas));
/** Otra pestaña anota un sorteo: cambia el almacén y el navegador se lo avisa a esta. */
function otraPestanaAnota(filas: Entry[]): void {
  guardar(filas);
  window.dispatchEvent(new StorageEvent("storage", { key: `tinkazo.history.${h.red}`, newValue: "x" }));
}

/** Mis sorteos, desde que la prueba lo deja bajar. */
let trayendo: Promise<unknown>[] = [];
/** Unas vueltas para lo que ya se puede resolver, Mis sorteos si está bajando, y lo que se haga al llegar. */
const calma = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
  await Promise.all(trayendo);
  await todoQuieto();
};
const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;

let abiertos = 0;
const pagina = () => ({
  puedeSellar: () => true,
  nombres: () => LISTA,
  premio: () => "Una mochila",
  ganadores: () => 1,
  cerrarLista: () => undefined,
  marcarSellado: () => undefined,
  marcarMandando: () => undefined,
  soltarLoPedido: () => undefined,
  pedirLaGrande: () => false,
  sellar: () => undefined,
  reponerCampos: () => undefined,
  alQuedarSellada: () => undefined,
  retomarSellada: () => undefined,
});

/** Abre la página (o la recarga: los módulos empiezan de cero y el almacén queda) y la deja quieta. */
async function abrir() {
  vi.resetModules();
  // Mis sorteos de verdad, desde cero en cada apertura, y recién cuando la prueba lo deja bajar.
  const baja = h.bajaMisSorteos;
  vi.doMock("./history", async () => {
    await baja;
    const mio = vi.importActual<typeof import("./history")>("./history");
    trayendo.push(mio);
    return mio;
  });
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const de = (marca: string): string => html.slice(html.indexOf(marca), html.indexOf("</section>", html.indexOf(marca)) + "</section>".length);
  document.body.innerHTML = `<button id="btn-freeze"></button><div id="seal-status"></div>${de('<section class="block app-only tab-hist" id="sec-history"')}${de('<section class="block app-only tab-hist" id="hist-vacio"')}`;
  h.lp = {
    // El camino de verdad, en un aparato que puede y sin su cuenta guardada.
    camino: (d: { yaSello: boolean; cuentaDelProveedorActiva: boolean; ingreso: "google"; redDeLaPagina: "testnet" | "mainnet" }) =>
      caminoDeSello({ ...d, redDeLaLlave: h.red, seOfreceAca: true, cuentaEnEsteAparato: false, aparato: { enApp: false, puedeSellar: true, tipo: "compu" }, ahoraNo: false }),
    vigilar: () => undefined,
    estadoDelBoton: () => "listo",
    cuentaDeEsteAparato: () => null,
    abrirAparato: () => void abiertos++,
    texto: (k: string) => k,
    // El servicio dice que la cuenta de sellar del celular es suya, como después de confirmar con Google.
    refrescarMisCuentas: async () => {
      const { anotarMisCuentas } = await import("../llave/sin-resolver");
      anotarMisCuentas(h.red, ANA, [C_DE_ANA], localStorage, Date.now());
      return true;
    },
  };
  const m = await import("./llave-sello");
  const { app } = await import("../state");
  // Lo que Mis sorteos baja con import(), ya bajado: la prueba espera a las promesas y no a los archivos.
  await import("../stellar/seals");
  await import("./llave-historia");
  const pintar = (): string | undefined => {
    m.caminoDelBoton(boton(), () => undefined);
    return boton().dataset.llaveCamino;
  };
  /** Lo que hace un toque en Sellar la lista: si abrió la parte de preparar este aparato. */
  const tocar = (): boolean => {
    const antes = abiertos;
    m.sellarConLlave({}, pagina());
    return abiertos > antes;
  };
  /** Terminó un sello en esta pestaña, como lo deja `freeze.ts`: lo sellado y el aviso. */
  const termino = (conLlave: boolean): void => {
    app.frozen = { names: LISTA, ...(conLlave ? { selladaConLlave: true } : {}) } as never;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    // Siguiente premio.
    app.frozen = null;
  };
  pintar();
  await calma();
  pintar();
  return { pintar, tocar, termino };
}

beforeEach(() => {
  vi.stubEnv("VITE_LLAVE", "1");
  Object.assign(h, { red: "testnet", activacion: "falta", sellos: [], bajaMisSorteos: Promise.resolve() });
  abiertos = 0;
  trayendo = [];
  localStorage.clear();
});
afterEach(() => void vi.unstubAllEnvs());

describe("preparar este aparato se ofrece a quien nunca selló con la cuenta del proveedor", () => {
  it("quien sella con la llave en el celular toca Buscarlo en la compu y sigue pudiendo prepararla, también al recargar", async () => {
    h.sellos = [enLaCadena()];
    const p = await abrir();
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    expect(hist.historyOf(ANA)).toEqual([]);
    document.querySelector<HTMLButtonElement>("[data-buscar-otros]")?.click();
    await calma();
    expect(hist.historyOf(ANA).map((e) => [e.id, e.organizer])).toEqual([["42", C_DE_ANA]]);
    expect(p.pintar()).toBe("pedir-aparato");
    expect(p.tocar()).toBe(true);
    // Al recargar, Mis sorteos los trae solo (ya sabe de esa cuenta): la puerta sigue abierta.
    const otra = await abrir();
    const deNuevo = await import("./history");
    deNuevo.renderHistory(ANA);
    await calma();
    expect(deNuevo.historyOf(ANA)).toHaveLength(1);
    expect(otra.pintar()).toBe("pedir-aparato");
    expect(otra.tocar()).toBe(true);
  });

  it("quien selló con la cuenta del proveedor no la ve, lo haya anotado este navegador o lo traiga la cadena, también al recargar", async () => {
    guardar([fila({ id: "8", llave: C_DE_ANA }), fila()]);
    for (let i = 0; i < 2; i++) {
      const p = await abrir();
      expect(p.pintar()).toBe("proveedor");
      expect(p.tocar()).toBe(false);
    }
    localStorage.clear();
    h.sellos = [enLaCadena({ organizer: ANA })];
    const p = await abrir();
    (await import("./history")).renderHistory(ANA);
    await calma();
    expect(p.pintar()).toBe("proveedor");
    expect(p.tocar()).toBe(false);
  });

  it("los que selló este navegador con la llave no cierran la puerta: los dice su fila o lo que la llave anotó al sellar", async () => {
    guardar([fila({ llave: C_DE_ANA })]);
    expect((await abrir()).tocar()).toBe(true);
    // Una fila que perdió ese dato: lo dice lo que anotó la llave.
    guardar([fila()]);
    expect((await abrir()).tocar()).toBe(false);
    const { anotarSelladoConLlave } = await import("../llave/sin-resolver");
    anotarSelladoConLlave("testnet", "CREAL", "7", Date.now(), localStorage);
    expect((await abrir()).tocar()).toBe(true);
  });

  it("un sello que termina en esta pestaña: con la llave no la cierra, y con la cuenta del proveedor sí", async () => {
    const p = await abrir();
    p.termino(true);
    expect(p.tocar()).toBe(true);
    p.termino(false);
    expect(p.tocar()).toBe(false);
    expect(p.pintar()).toBe("proveedor");
  });

  it("con dos pestañas: la otra selló con la llave y acá no cambia nada; selló con la cuenta del proveedor, y el toque de acá ya no la ofrece", async () => {
    const p = await abrir();
    expect(p.tocar()).toBe(true);
    otraPestanaAnota([fila({ llave: C_DE_ANA })]);
    expect(p.tocar()).toBe(true);
    otraPestanaAnota([fila({ llave: C_DE_ANA }), fila({ id: "8", round: 101 })]);
    expect(p.tocar()).toBe(false);
  });

  it("con Mis sorteos todavía sin leer no se ofrece a ciegas, y al leerlo se decide con lo que dice", async () => {
    for (const [filas, ofrece] of [
      [[fila({ llave: C_DE_ANA })], true],
      [[fila()], false],
    ] as Array<[Entry[], boolean]>) {
      guardar(filas);
      let bajo: () => void = () => undefined;
      h.bajaMisSorteos = new Promise((r) => (bajo = r));
      const p = await abrir();
      expect(p.pintar()).toBe("proveedor");
      expect(p.tocar()).toBe(false);
      bajo();
      await calma();
      expect(p.tocar(), JSON.stringify(filas)).toBe(ofrece);
    }
  });

  it("un sello del proveedor que termina mientras Mis sorteos baja la deja cerrada, aunque la fila todavía no esté", async () => {
    let bajo: () => void = () => undefined;
    h.bajaMisSorteos = new Promise((r) => (bajo = r));
    const p = await abrir();
    p.termino(false);
    bajo();
    await calma();
    expect(p.tocar()).toBe(false);
  });

  it("en Oficial, con la cuenta del proveedor activa no se ofrece aunque todos sus sorteos sean de la llave, ni mientras no se sabe", async () => {
    h.red = "mainnet";
    guardar([fila({ llave: C_DE_ANA })]);
    for (const [activacion, ofrece] of [["lista", false], ["no-se-sabe", false], ["falta", true]] as Array<[string, boolean]>) {
      // Cada caso es otra persona: la activación que anotó el caso anterior en este navegador (`activada.ts`) no vale para este.
      localStorage.removeItem(claveDeActivadas("mainnet"));
      h.activacion = activacion;
      expect((await abrir()).tocar(), activacion).toBe(ofrece);
    }
  });
});
