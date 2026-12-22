import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLAVE_DEL_AHORA_NO_DE_HOY,
  CLAVE_DEL_PILOTO_DE_LA_CUENTA,
  ahoraNoDeHoy,
  anotarAhoraNoDeHoy,
  correoSinLlave,
  pilotoDeLaCuenta,
  primerNombre,
  type PestanaDelPilotoDeLaCuenta,
} from "./piloto-cuenta";

/**
 * La marca del piloto de entrar y Tu cuenta (#662): `?piloto=cuenta` la prende en esta pestaña y queda recordada en ella, `?piloto=no`
 * la apaga, y sin ninguna de las dos vale lo recordado. Sin la marca, todo queda como en main.
 */

function almacen(): Pick<Storage, "getItem" | "setItem" | "removeItem"> & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

function pestana(search: string, o: { sesion?: ReturnType<typeof almacen>; entrada?: string | null } = {}) {
  const urls: string[] = [];
  const p: PestanaDelPilotoDeLaCuenta & { urls: string[] } = {
    urls,
    location: { search, pathname: "/", hash: "#sortear" },
    sessionStorage: o.sesion ?? almacen(),
    history: { state: null, replaceState: (_d, _u, url) => void urls.push(String(url)) },
    direccionDeEntrada: () => o.entrada ?? null,
  };
  return p;
}

describe("la marca del piloto de la cuenta", () => {
  it("sin nada, apagada: la página queda como en main", () => {
    expect(pilotoDeLaCuenta(pestana(""))).toBe(false);
    expect(pilotoDeLaCuenta(pestana("?piloto=ingreso"))).toBe(false);
    expect(pilotoDeLaCuenta(pestana("?piloto=compra"))).toBe(false);
  });

  it("?piloto=cuenta la prende, la recuerda en la pestaña y sale de la dirección sin tocar lo demás", () => {
    const sesion = almacen();
    const p = pestana("?lang=en&piloto=cuenta", { sesion });
    expect(pilotoDeLaCuenta(p)).toBe(true);
    expect(sesion.datos.get(CLAVE_DEL_PILOTO_DE_LA_CUENTA)).toBe("1");
    expect(p.urls).toEqual(["/?lang=en#sortear"]);
    // Recargada sin el parámetro, sigue prendida en esta pestaña.
    expect(pilotoDeLaCuenta(pestana("", { sesion }))).toBe(true);
  });

  it("?piloto=no la apaga, aunque otra parte del sitio ya lo haya sacado de la dirección", () => {
    const sesion = almacen();
    expect(pilotoDeLaCuenta(pestana("?piloto=cuenta", { sesion }))).toBe(true);
    expect(pilotoDeLaCuenta(pestana("?piloto=no", { sesion }))).toBe(false);
    expect(sesion.datos.has(CLAVE_DEL_PILOTO_DE_LA_CUENTA)).toBe(false);
    // La venta limpia ?piloto=no de la dirección antes: la dirección con que se abrió la página todavía lo dice.
    pilotoDeLaCuenta(pestana("?piloto=cuenta", { sesion }));
    expect(pilotoDeLaCuenta(pestana("", { sesion, entrada: "https://tinkazo.app/?piloto=no" }))).toBe(false);
    expect(pilotoDeLaCuenta(pestana("", { sesion }))).toBe(false);
  });

  it("sin almacén vale solo lo que dice la dirección, y la dirección queda como está", () => {
    const p = pestana("?piloto=cuenta");
    p.sessionStorage = null;
    expect(pilotoDeLaCuenta(p)).toBe(true);
    expect(p.urls).toEqual([]);
    const roto = pestana("");
    roto.sessionStorage = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => undefined, removeItem: () => undefined };
    expect(pilotoDeLaCuenta(roto)).toBe(false);
  });
});

describe("la marca con la pestaña de verdad: la dirección con que se abrió la página", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sin el ingreso propio en el armado, la marca de la pestaña no prende nada", () => {
    const sesion = almacen();
    sesion.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    vi.stubGlobal("location", { search: "?piloto=cuenta", pathname: "/", hash: "" });
    vi.stubGlobal("sessionStorage", sesion);
    vi.stubGlobal("history", { state: null, replaceState: () => undefined });
    for (const v of ["", "0", "false"]) {
      vi.stubEnv("VITE_INGRESO_PROPIO", v);
      expect(pilotoDeLaCuenta(), v).toBe(false);
      expect(correoSinLlave("Email"), v).toBe(false);
    }
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    expect(pilotoDeLaCuenta()).toBe(true);
  });

  it("con el ingreso propio en piloto, la marca de la cuenta vale solo si esta pestaña también tiene la del ingreso", async () => {
    const { CLAVE_DEL_PILOTO_DEL_INGRESO } = await import("./bandera");
    const sesion = almacen();
    sesion.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const local = almacen();
    vi.stubGlobal("location", { search: "", pathname: "/", hash: "" });
    vi.stubGlobal("sessionStorage", sesion);
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("history", { state: null, replaceState: () => undefined });
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([] as unknown as PerformanceEntryList);
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    // Sin la marca del ingreso, el sitio sigue con el ingreso de siempre: la de la cuenta no cambia nada.
    expect(pilotoDeLaCuenta()).toBe(false);
    expect(correoSinLlave("Email")).toBe(false);
    local.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(Date.now()));
    expect(pilotoDeLaCuenta()).toBe(true);
  });

  it("sin argumentos lee la entrada de la navegación: ?piloto=no apaga aunque ya no esté en la dirección, y sin entrada vale lo guardado", () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const sesion = almacen();
    sesion.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    vi.stubGlobal("location", { search: "", pathname: "/", hash: "" });
    vi.stubGlobal("sessionStorage", sesion);
    vi.stubGlobal("history", { state: null, replaceState: () => undefined });
    const entradas = vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ name: "https://tinkazo.app/?piloto=no" }] as unknown as PerformanceEntryList);
    expect(pilotoDeLaCuenta()).toBe(false);
    expect(entradas).toHaveBeenCalledWith("navigation");
    expect(sesion.datos.has(CLAVE_DEL_PILOTO_DE_LA_CUENTA)).toBe(false);
    // Sin entrada de la navegación, o una que no se puede leer: vale lo guardado.
    sesion.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    entradas.mockReturnValue([] as unknown as PerformanceEntryList);
    expect(pilotoDeLaCuenta()).toBe(true);
    entradas.mockReturnValue([null] as unknown as PerformanceEntryList);
    expect(pilotoDeLaCuenta()).toBe(true);
    entradas.mockImplementation(() => {
      throw new Error("sin entradas");
    });
    expect(pilotoDeLaCuenta()).toBe(true);
    // Una entrada sin ?piloto=no (se recargó con la dirección limpia) tampoco la apaga.
    entradas.mockReturnValue([{ name: "https://tinkazo.app/#sortear" }] as unknown as PerformanceEntryList);
    expect(pilotoDeLaCuenta()).toBe(true);
  });

  it("el ?piloto=no de la dirección de entrada vale una vez: una marca puesta después en la misma página no se apaga", () => {
    const sesion = almacen();
    sesion.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const p = pestana("", { sesion, entrada: "https://tinkazo.app/?piloto=no" });
    expect(pilotoDeLaCuenta(p)).toBe(false);
    expect(sesion.datos.has(CLAVE_DEL_PILOTO_DE_LA_CUENTA)).toBe(false);
    // Más tarde, en la misma página, ?piloto=cuenta pone la marca, y la dirección vuelve a quedar sin nada (por ejemplo, al volver con
    // Atrás desde la memoria del navegador): la entrada de la navegación sigue diciendo no, pero ya se aplicó.
    if (p.location) p.location.search = "?piloto=cuenta";
    expect(pilotoDeLaCuenta(p)).toBe(true);
    if (p.location) p.location.search = "";
    expect(pilotoDeLaCuenta(p)).toBe(true);
    expect(pilotoDeLaCuenta(p)).toBe(true);
  });

  it("con el ingreso propio en piloto y sin su marca, ?piloto=no borra igual la marca de la cuenta, y no vuelve con ?piloto=ingreso", async () => {
    vi.resetModules();
    const { CLAVE_DEL_PILOTO_DEL_INGRESO } = await import("./bandera");
    const m = await import("./piloto-cuenta");
    const sesion = almacen();
    sesion.setItem(m.CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const local = almacen();
    vi.stubGlobal("location", { search: "?piloto=no", pathname: "/", hash: "" });
    vi.stubGlobal("sessionStorage", sesion);
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("history", { state: null, replaceState: () => undefined });
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([] as unknown as PerformanceEntryList);
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    expect(m.pilotoDeLaCuenta()).toBe(false);
    expect(sesion.datos.has(m.CLAVE_DEL_PILOTO_DE_LA_CUENTA)).toBe(false);
    // Vuelve la marca del ingreso: la de la cuenta sigue apagada.
    vi.stubGlobal("location", { search: "", pathname: "/", hash: "" });
    local.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(Date.now()));
    expect(m.pilotoDeLaCuenta()).toBe(false);
  });
});

describe("Ahora no a la llave, con el piloto: vale hasta mañana, para esa persona", () => {
  const HOY = new Date(2026, 11, 20, 10, 0).getTime();

  it("anotado, vale el resto del día y para esa persona sola", () => {
    const a = almacen();
    expect(ahoraNoDeHoy("mainnet", "v1:ana", HOY, a)).toBe(false);
    anotarAhoraNoDeHoy("mainnet", "v1:ana", HOY, a);
    expect(ahoraNoDeHoy("mainnet", "v1:ana", HOY + 60_000, a)).toBe(true);
    expect(ahoraNoDeHoy("mainnet", "v1:beto", HOY + 60_000, a)).toBe(false);
    expect(ahoraNoDeHoy("testnet", "v1:ana", HOY + 60_000, a)).toBe(false);
    expect(a.datos.has(CLAVE_DEL_AHORA_NO_DE_HOY)).toBe(true);
  });

  it("dicho a las 23:50, en pleno evento, la medianoche no lo vence: vale hasta el día siguiente", () => {
    const a = almacen();
    const tarde = new Date(2026, 11, 20, 23, 50).getTime();
    anotarAhoraNoDeHoy("mainnet", "v1:ana", tarde, a);
    expect(ahoraNoDeHoy("mainnet", "v1:ana", tarde + 20 * 60_000, a)).toBe(true);
    expect(ahoraNoDeHoy("mainnet", "v1:ana", tarde + 24 * 3_600_000, a)).toBe(false);
  });

  it("al otro día la oferta vuelve, y sin nadie adentro no se anota nada", () => {
    const a = almacen();
    anotarAhoraNoDeHoy("mainnet", "v1:ana", HOY, a);
    expect(ahoraNoDeHoy("mainnet", "v1:ana", new Date(2026, 11, 21, 8, 0).getTime(), a)).toBe(false);
    const b = almacen();
    anotarAhoraNoDeHoy("mainnet", null, HOY, b);
    expect(b.datos.size).toBe(0);
  });

  it("lo guardado no tiene la clave de la persona: solo una marca con sal, que dice si es de quien está adentro", () => {
    const a = almacen();
    const ana = `tk:${"a".repeat(64)}`;
    anotarAhoraNoDeHoy("mainnet", ana, HOY, a);
    const guardado = a.datos.get(CLAVE_DEL_AHORA_NO_DE_HOY) ?? "";
    expect(guardado).not.toBe("");
    expect(guardado).not.toContain(ana);
    expect(guardado).not.toContain("a".repeat(64));
    expect(ahoraNoDeHoy("mainnet", ana, HOY + 60_000, a)).toBe(true);
    expect(ahoraNoDeHoy("mainnet", `tk:${"b".repeat(64)}`, HOY + 60_000, a)).toBe(false);
    // Dos personas en el mismo navegador: cada una con su marca, y ninguna clave a la vista.
    anotarAhoraNoDeHoy("mainnet", "v1:beto", HOY, a);
    expect(ahoraNoDeHoy("mainnet", ana, HOY + 60_000, a)).toBe(true);
    expect(ahoraNoDeHoy("mainnet", "v1:beto", HOY + 60_000, a)).toBe(true);
    expect(a.datos.get(CLAVE_DEL_AHORA_NO_DE_HOY)).not.toMatch(/v1:beto|tk:/u);
  });

  it("lo que una versión anterior guardó con la clave a la vista no cuenta, y se va al anotar otra vez", () => {
    const a = almacen();
    a.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, JSON.stringify([{ red: "mainnet", persona: "v1:ana", desde: HOY }]));
    expect(ahoraNoDeHoy("mainnet", "v1:ana", HOY + 60_000, a)).toBe(false);
    anotarAhoraNoDeHoy("mainnet", "v1:beto", HOY, a);
    expect(a.datos.get(CLAVE_DEL_AHORA_NO_DE_HOY)).not.toContain("v1:ana");
    expect(ahoraNoDeHoy("mainnet", "v1:beto", HOY + 60_000, a)).toBe(true);
  });

  it("al leer, lo que ya no cuenta se borra: las filas de antes con la clave a la vista, y las de otro día", () => {
    const a = almacen();
    a.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, JSON.stringify([{ red: "mainnet", persona: "v1:ana", desde: HOY }]));
    expect(ahoraNoDeHoy("mainnet", "v1:ana", HOY + 60_000, a)).toBe(false);
    expect(a.datos.has(CLAVE_DEL_AHORA_NO_DE_HOY)).toBe(false);
    // Una de ayer y una de hoy: queda la de hoy sola.
    anotarAhoraNoDeHoy("mainnet", "v1:beto", HOY - 86_400_000, a);
    const ayer = JSON.parse(a.datos.get(CLAVE_DEL_AHORA_NO_DE_HOY) ?? "[]") as unknown[];
    anotarAhoraNoDeHoy("mainnet", "v1:ana", HOY, a);
    a.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, JSON.stringify([...ayer, ...(JSON.parse(a.datos.get(CLAVE_DEL_AHORA_NO_DE_HOY) ?? "[]") as unknown[])]));
    expect(ahoraNoDeHoy("mainnet", "v1:ana", HOY + 60_000, a)).toBe(true);
    expect(JSON.parse(a.datos.get(CLAVE_DEL_AHORA_NO_DE_HOY) ?? "[]")).toHaveLength(1);
    // También sin nadie adentro.
    a.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, JSON.stringify([{ red: "mainnet", persona: "v1:ana", desde: HOY }]));
    expect(ahoraNoDeHoy("mainnet", null, HOY, a)).toBe(false);
    expect(a.datos.has(CLAVE_DEL_AHORA_NO_DE_HOY)).toBe(false);
  });

  it("lo guardado roto no rompe nada, y nunca lanza sin almacén", () => {
    const a = almacen();
    a.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, "{no es json");
    expect(ahoraNoDeHoy("mainnet", "v1:ana", HOY, a)).toBe(false);
    expect(() => anotarAhoraNoDeHoy("mainnet", "v1:ana", HOY, null)).not.toThrow();
    expect(ahoraNoDeHoy("mainnet", "v1:ana", HOY, null)).toBe(false);
  });
});

describe("quien entró con el correo no ve la llave", () => {
  it("con el piloto, la cuenta del correo no recibe la oferta, y la de Google sí", () => {
    expect(correoSinLlave("Email", true)).toBe(true);
    expect(correoSinLlave("Google", true)).toBe(false);
    expect(correoSinLlave(undefined, true)).toBe(false);
    // Sin el piloto, como en main.
    expect(correoSinLlave("Email", false)).toBe(false);
  });
});

describe("el primer nombre del Listo", () => {
  it("la primera palabra del nombre, o nada", () => {
    expect(primerNombre("Ana Quispe Mamani")).toBe("Ana");
    expect(primerNombre("  Beto ")).toBe("Beto");
    expect(primerNombre("")).toBe("");
    expect(primerNombre(null)).toBe("");
  });
});
