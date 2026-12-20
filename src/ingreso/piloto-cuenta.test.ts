import { describe, expect, it } from "vitest";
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

  it("al otro día la oferta vuelve, y sin nadie adentro no se anota nada", () => {
    const a = almacen();
    anotarAhoraNoDeHoy("mainnet", "v1:ana", HOY, a);
    expect(ahoraNoDeHoy("mainnet", "v1:ana", new Date(2026, 11, 21, 8, 0).getTime(), a)).toBe(false);
    const b = almacen();
    anotarAhoraNoDeHoy("mainnet", null, HOY, b);
    expect(b.datos.size).toBe(0);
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
