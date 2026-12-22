// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Guardarlo ahora, en Mis sorteos (`history.ts`), termina de guardar un sorteo que la sala ya vio. Con la billetera
 * propia avisa que hay que aprobarlo en la billetera. Si el servicio que cubre el costo no pudo, ofrece la misma
 * segunda salida que el sorteo: guardarlo pagando con la cuenta propia. Y no guarda con otra cuenta sin avisar.
 */

const h = vi.hoisted(() => ({
  terminar: vi.fn(),
  sesion: null as null | { address: string; aMano?: boolean },
  pagando: true,
}));

vi.mock("./grabar-sorteo", () => ({ terminarDeGrabar: (...a: unknown[]) => h.terminar(...a) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("./sortear-propio", () => ({ sePuedeSortearPagando: async () => h.pagando }));

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const OTRA = "GCOTRAQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4";

function seccionDeMisSorteos(): string {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  const hasta = html.indexOf("</section>", desde) + "</section>".length;
  return html.slice(desde, hasta);
}

/** Mis sorteos con un sorteo jugado que falta guardar. */
async function pintar(extra: Record<string, unknown> = {}): Promise<void> {
  const { network } = await import("../stellar/config");
  const hist = await import("./history");
  hist.remember({ organizer: WHO, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], id: "7", contract: network.contractId ?? "", porGrabar: true, ...extra });
  hist.renderHistory(WHO);
}

const guardar = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-grabar]");
const tarjeta = (): string => guardar()?.closest("article")?.textContent ?? "";

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  h.terminar.mockReset();
  h.sesion = { address: WHO };
  h.pagando = true;
  document.body.innerHTML = seccionDeMisSorteos();
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Guardarlo ahora, en Mis sorteos", () => {
  it("con la billetera propia avisa que hay que aprobarlo en la billetera", async () => {
    h.sesion = { address: WHO, aMano: true };
    h.terminar.mockImplementation((_f: unknown, o?: { alPaso?: (paso: string) => void }) => {
      o?.alPaso?.("signing");
      return new Promise(() => undefined);
    });
    await pintar();
    guardar()?.click();
    await vi.waitFor(() => expect(h.terminar).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(tarjeta()).toContain(T.es.txSigning));
  });

  it("si el servicio que cubre el costo no pudo, ofrece guardarlo pagando con la cuenta propia", async () => {
    h.terminar.mockResolvedValueOnce({ estado: "fallo", error: new Error("el servicio no pudo") }).mockReturnValue(new Promise(() => undefined));
    await pintar();
    guardar()?.click();
    const propio = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-grabar-propio]");
    await vi.waitFor(() => expect(propio()).not.toBeNull());
    expect(propio()?.textContent).toBe(T.es.grabarPropio);
    expect(h.terminar.mock.calls[0]?.[1]).not.toEqual(expect.objectContaining({ pagarConMiCuenta: true }));
    propio()?.click();
    await vi.waitFor(() => expect(h.terminar).toHaveBeenCalledTimes(2));
    expect(h.terminar.mock.calls[1]?.[1]).toEqual(expect.objectContaining({ pagarConMiCuenta: true }));
  });

  it("si no se puede pagar con la cuenta propia, no lo ofrece", async () => {
    h.pagando = false;
    h.terminar.mockResolvedValue({ estado: "fallo", error: new Error("el servicio no pudo") });
    await pintar();
    guardar()?.click();
    await vi.waitFor(() => expect(tarjeta()).toContain(T.es.grabNoSePudo));
    expect(document.querySelector("[data-grabar-propio]")).toBeNull();
  });

  it.each([
    ["puede-guardar", "premioGuardadoSorteo"],
    ["no-se-sabe", "premioSinSaberSorteo"],
  ] as const)("si la puerta del premio frenó la grabación (%s), la nota es el aviso del sorteo y no el de siempre", async (que, clave) => {
    // Pagar con la cuenta propia no existe con una cuenta de Google en la red principal (`sePuedeSortearPagando`).
    h.pagando = false;
    const error = Object.assign(new Error(que === "puede-guardar" ? "premio-guardado" : "premio-sin-saber"), { name: "PremioGuardado", que });
    h.terminar.mockResolvedValue({ estado: "fallo", error });
    await pintar();
    guardar()?.click();
    await vi.waitFor(() => expect(tarjeta()).toContain(T.es[`errAnchor.${clave}`] as string));
    expect(tarjeta()).not.toContain(T.es.grabNoSePudo);
    expect(document.querySelector("[data-grabar-propio]")).toBeNull();
    // El botón queda para volver a probar.
    expect(guardar()?.textContent).toBe(T.es.pendienteGrabarBtn);
    expect(guardar()?.disabled).toBe(false);
  });

  const premio = (que: "puede-guardar" | "no-se-sabe"): Error => Object.assign(new Error(que === "puede-guardar" ? "premio-guardado" : "premio-sin-saber"), { name: "PremioGuardado", que });
  const comprobante = (): HTMLAnchorElement | null => document.querySelector<HTMLAnchorElement>("a[href^='https://comprobante.test']");

  it("si la cuenta ya puede guardar dinero, volver a probar sigue siendo la principal y el comprobante la segunda", async () => {
    // Volver a probar le pide el sorteo al servicio otra vez (`grabar-sorteo.ts`): el comprobante sin Varial mandaba de
    // vuelta acá, y como principal cerraba un círculo (issue 588).
    h.pagando = false;
    h.terminar.mockResolvedValue({ estado: "fallo", error: premio("puede-guardar") });
    await pintar({ proof: "https://comprobante.test/#prueba" });
    expect(guardar()?.className).toContain("primary");
    guardar()?.click();
    await vi.waitFor(() => expect(tarjeta()).toContain(T.es["errAnchor.premioGuardadoSorteo"] as string));
    expect(guardar()?.className).toContain("primary");
    expect(guardar()?.disabled).toBe(false);
    expect(comprobante()?.className).toContain("ghost");
    expect(comprobante()?.className).not.toContain("primary");
    expect(comprobante()?.textContent).toBe(T.es.histSeeProof);
    expect(document.querySelector("[data-grabar-propio]")).toBeNull();
    // Tocarlo otra vez vuelve a probar.
    guardar()?.click();
    await vi.waitFor(() => expect(h.terminar).toHaveBeenCalledTimes(2));
  });

  it("si no se pudo comprobar, probar de nuevo sigue siendo lo principal", async () => {
    h.pagando = false;
    h.terminar.mockResolvedValue({ estado: "fallo", error: premio("no-se-sabe") });
    await pintar({ proof: "https://comprobante.test/#prueba" });
    guardar()?.click();
    await vi.waitFor(() => expect(tarjeta()).toContain(T.es["errAnchor.premioSinSaberSorteo"] as string));
    expect(guardar()?.className).toContain("primary");
    expect(comprobante()?.className).toContain("ghost");
  });

  it("con otra cuenta activa no lo guarda sin avisar: dice que entre con la cuenta del sorteo", async () => {
    h.sesion = { address: OTRA };
    await pintar();
    guardar()?.click();
    expect(T.es.grabOtraCuenta).toBeTruthy();
    await vi.waitFor(() => expect(tarjeta()).toContain(T.es.grabOtraCuenta));
    expect(h.terminar).not.toHaveBeenCalled();
  });

  it("si lo guardado no coincide, lo anota en la fila: no lo ofrece guardar otra vez ni compartir", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.terminar.mockResolvedValue({ estado: "no-coincide", esperados: [0], grabados: [1] });
    await pintar();
    guardar()?.click();
    await vi.waitFor(() => expect(h.terminar).toHaveBeenCalledTimes(1));
    // Al volver a pintarse, la fila ya no dice que falta guardarlo ni ofrece Guardarlo ahora: dice lo que pasó.
    await vi.waitFor(() => expect(document.querySelector("[data-grabar]")).toBeNull());
    const lista = document.getElementById("hist-list")?.textContent ?? "";
    expect(lista).toContain(T.es.grabNoCoincide);
    expect(lista).not.toContain(T.es.histStateSinGuardar);
    expect(document.querySelector("[data-compartir]")).toBeNull();
    const { historyOf } = await import("./history");
    expect(historyOf(WHO)[0]).toEqual(expect.objectContaining({ porGrabar: false, noCoincide: true }));
    consola.mockRestore();
  });

  it("los textos nuevos están en los dos idiomas, sin palabras técnicas", () => {
    for (const k of ["grabarPropio", "grabOtraCuenta"] as const) {
      for (const L of [T.es, T.en]) {
        const s = String((L as Record<string, unknown>)[k]);
        expect(s.length).toBeGreaterThan(3);
        expect(s).not.toMatch(/[;«»]|\b(token|hash|transacci|firma|ledger|drand|XLM|ronda|cadena|blockchain|signature|transaction)\b/i);
      }
    }
  });
});

describe("Guardarlo ahora con el ingreso propio (#557)", () => {
  const TK = `tk:${"a".repeat(64)}`;
  const C = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";

  beforeEach(async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    h.sesion = { address: TK };
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [WHO], marcas: [] });
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    (await import("../ingreso/las-de-antes")).olvidarLoDeAntes();
  });

  /** Mis sorteos de la persona, con un sorteo de su cuenta de antes que falta guardar. */
  async function pintarLaDeAntes(extra: Record<string, unknown> = {}): Promise<void> {
    const { network } = await import("../stellar/config");
    const hist = await import("./history");
    hist.remember({ organizer: WHO, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], id: "7", contract: network.contractId ?? "", porGrabar: true, ...extra });
    hist.renderHistory(TK);
  }

  it("un sorteo de su cuenta de antes sellado con la llave lo guarda la misma persona", async () => {
    h.terminar.mockReturnValue(new Promise(() => undefined));
    await pintarLaDeAntes({ llave: C });
    guardar()?.click();
    await vi.waitFor(() => expect(h.terminar).toHaveBeenCalledTimes(1));
    expect(tarjeta()).not.toContain(T.es.grabOtraCuenta);
  });

  it("un sorteo de su cuenta de antes sellado con esa cuenta no dice otra cuenta: ofrece abrir su cuenta de siempre para guardarlo", async () => {
    const tecla = await import("../ingreso/tecla");
    const abrir = vi.fn();
    // La cuenta de siempre puede ser de Google o de correo: el botón abre la ventana con todas las formas, no solo Google.
    tecla.ponerAcciones({ "abrir-proveedor": () => undefined });
    tecla.ponerAcciones({ "abrir-de-siempre": abrir });
    await pintarLaDeAntes();
    guardar()?.click();
    const seguir = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-grabar-cuenta-de-antes]");
    await vi.waitFor(() => expect(seguir()).not.toBeNull());
    expect(tarjeta()).not.toContain(T.es.grabOtraCuenta);
    expect(tarjeta()).toContain("Este sorteo se termina de guardar con tu cuenta de siempre.");
    expect(seguir()?.textContent).toBe("Elegir mi cuenta de siempre");
    expect(h.terminar).not.toHaveBeenCalled();
    seguir()?.click();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("con la marca del piloto y lo suyo todavía bajando, la nota dice lo de siempre y se reescribe al llegar (#662)", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("../ingreso/piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    let soltar: () => void = () => undefined;
    const llega = new Promise<void>((r) => {
      soltar = r;
    });
    vi.doMock("../ingreso/piezas-del-piloto", async (original) => {
      await llega;
      return original();
    });
    try {
      const tecla = await import("../ingreso/tecla");
      tecla.ponerAcciones({ "abrir-de-siempre": () => undefined });
      await pintarLaDeAntes();
      guardar()?.click();
      const seguir = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-grabar-cuenta-de-antes]");
      await vi.waitFor(() => expect(seguir()).not.toBeNull());
      expect(seguir()?.textContent).toBe("Elegir mi cuenta de siempre");
      soltar();
      // Lo del piloto tarda lo que tarda en bajar: se espera a que llegue, con un tope holgado.
      await vi.waitFor(() => expect(seguir()?.textContent).toBe("Entrar con mi cuenta de antes"), { timeout: 15_000 });
      expect(tarjeta()).toContain("Para terminar de guardar este sorteo, entrá con la cuenta con que lo sellaste.");
      expect(tarjeta()).not.toContain("Este sorteo se termina de guardar con tu cuenta de siempre.");
    } finally {
      soltar();
      vi.doUnmock("../ingreso/piezas-del-piloto");
      sessionStorage.removeItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA);
    }
  });

  it("un sorteo de otra cuenta que no es suya sigue diciendo otra cuenta", async () => {
    const { network } = await import("../stellar/config");
    const hist = await import("./history");
    hist.remember({ organizer: OTRA, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], id: "7", contract: network.contractId ?? "", porGrabar: true });
    hist.renderHistory(OTRA);
    guardar()?.click();
    await vi.waitFor(() => expect(tarjeta()).toContain(T.es.grabOtraCuenta));
    expect(document.querySelector("[data-grabar-cuenta-de-antes]")).toBeNull();
  });

  it("Borrar historial borra también los de sus cuentas de antes, y nunca los de otra persona", async () => {
    const hist = await import("./history");
    hist.remember({ organizer: WHO, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], id: "7" });
    hist.remember({ organizer: OTRA, listHash: "bb", count: 2, numWinners: 1, round: 100, sealedAt: 2_000, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], id: "8" });
    hist.forget(TK);
    expect(hist.historyOf(TK)).toEqual([]);
    expect(hist.historyOf(OTRA).map((e) => e.id)).toEqual(["8"]);
  });
});
