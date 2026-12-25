// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clave, claveSola } from "../personajes/clave";
import { personaDe } from "../personajes/figuras";
import { quienEsQuien } from "../quien-es-quien";
import { codigoDe, escribir, NADA } from "./codigo";
import { cuidarElPersonaje, GUARDADO, type Cuenta } from "./puesto";

const ANA: Cuenta = { address: "GANA", name: "Ana Quispe" }, NORA: Cuenta = { address: "GNORA", name: "Nora Paz" };
const RULOS = escribir({ ...NADA, peinado: 8 }), PIEL = escribir({ ...NADA, piel: 6 });
let quien: Cuenta | null = null, sorteando = false;
/** Como al abrir la página de cero. */
const cargar = async (): Promise<typeof import("./registro")> => {
  const m = await import("./registro");
  m.empezar(() => quien, () => sorteando);
  return m;
};
const entra = (c: Cuenta | null): void => {
  quien = c;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: c?.address ?? null }));
};
const puesto = (nombre: string): string => codigoDe(clave(nombre)!);

beforeEach(async () => {
  localStorage.clear();
  sorteando = false;
  document.body.innerHTML = "";
  await cargar();
  entra(null);
});

describe("de quién es el personaje elegido", () => {
  it("lo elegido vuelve con su cuenta, y sale en su lugar de la lista sin cambiar a los demás", async () => {
    const m = await cargar(), antes = quienEsQuien(["Beto Rojas", "ana quispe", "Nora Paz"]).todos.map((x) => x.clave);
    entra(ANA);
    expect(m.guardarEl(ANA.address, RULOS)).toBe(true);
    m.poner(ANA);
    expect(puesto("Ana Quispe")).toBe(RULOS);
    const ahora = quienEsQuien(["Beto Rojas", "ana quispe", "Nora Paz"]).todos.map((x) => x.clave);
    expect([ahora[0], ahora[2]]).toEqual([antes[0], antes[2]]);
    expect(codigoDe(ahora[1]!)).toBe(RULOS);
    expect(personaDe(ahora[1]!).p.pelo).toBe("rulos");
  });

  it("al salir deja de verse, quien entra después no lo hereda, y al volver está", async () => {
    const m = await cargar();
    m.guardarEl(ANA.address, RULOS);
    entra(ANA);
    expect(puesto("Ana Quispe")).toBe(RULOS);
    entra(null);
    expect(clave("Ana Quispe")).toBe(claveSola("Ana Quispe"));
    expect(codigoDe(quienEsQuien(["Ana Quispe", "Nora Paz"]).clave("Ana Quispe")!)).toBe("");
    entra(NORA);
    expect([puesto("Ana Quispe"), puesto("Nora Paz")]).toEqual(["", ""]);
    entra(ANA);
    expect(puesto("Ana Quispe")).toBe(RULOS);
  });

  it("dos cuentas en el mismo aparato tienen cada una el suyo, y volver al del nombre borra solo ese", async () => {
    const m = await cargar();
    m.guardarEl(ANA.address, RULOS);
    m.guardarEl(NORA.address, PIEL);
    entra(NORA);
    expect(puesto("Nora Paz")).toBe(PIEL);
    m.guardarEl(NORA.address, "");
    entra(NORA);
    expect([puesto("Nora Paz"), m.codigoDeLaCuenta(ANA.address)]).toEqual(["", RULOS]);
    // Queda anotado que volvió, que no es lo mismo que no haber elegido nunca: ahí no se guarda nada.
    m.guardarEl(ANA.address, "");
    expect([m.codigoDeLaCuenta(ANA.address), m.volvioAlSuyo(ANA.address), m.volvioAlSuyo("GOTRA")]).toEqual(["", true, false]);
    entra(ANA);
    expect(puesto("Ana Quispe")).toBe("");
    localStorage.clear();
    m.guardarEl(ANA.address, "");
    expect(localStorage.getItem(GUARDADO)).toBeNull();
  });

  it("si la cuenta no trae nombre, es el de su dirección", async () => {
    const m = await cargar();
    m.guardarEl("GSINNOMBRE", RULOS);
    entra({ address: "GSINNOMBRE", name: " " });
    expect(puesto("GSINNOMBRE")).toBe(RULOS);
  });

  it("lo guardado roto, viejo o escrito a mano no rompe nada", async () => {
    const m = await cargar(), malos = ["", "{", "null", "7", "[]", '"1a"', '{"GANA":7}', '{"GANA":"<img src=x>"}', '{"GANA":"9abc"}', '{"GANA":{"a":1}}', '{"__proto__":"1100"}', `{"GANA":"1${"z".repeat(500)}"}`];
    for (const malo of malos) {
      localStorage.setItem(GUARDADO, malo);
      entra(ANA);
      expect(puesto("Ana Quispe"), malo).toBe("");
      expect(m.codigoDeLaCuenta("toString"), malo).toBe("");
    }
    // Y se puede volver a guardar encima.
    m.guardarEl(ANA.address, RULOS);
    expect(m.codigoDeLaCuenta(ANA.address)).toBe(RULOS);
  });

  it("no junta cuentas para siempre: quedan las doce últimas", async () => {
    const m = await cargar();
    for (let i = 0; i < 20; i++) m.guardarEl(`G${i}`, RULOS);
    expect(Object.keys(JSON.parse(localStorage.getItem(GUARDADO)!) as object)).toHaveLength(12);
    expect([m.codigoDeLaCuenta("G19"), m.codigoDeLaCuenta("G3")]).toEqual([RULOS, ""]);
  });

  it("anotarse en muchas salas no borra el personaje de la cuenta", async () => {
    const m = await cargar();
    m.guardarEl(ANA.address, RULOS);
    for (let i = 0; i < 20; i++) m.guardarEl(`sala.${i}.abc`, PIEL);
    expect([m.codigoDeLaCuenta(ANA.address), m.codigoDeLaCuenta("sala.19.abc"), m.codigoDeLaCuenta("sala.3.abc")]).toEqual([RULOS, PIEL, ""]);
  });

  it("sin lugar para guardar lo dice, y no se cae", async () => {
    const m = await cargar(), poner = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("lleno"); });
    expect(m.guardarEl(ANA.address, RULOS)).toBe(false);
    poner.mockRestore();
  });

  it("en pleno sorteo nadie cambia de cara: espera a que termine", async () => {
    const m = await cargar();
    vi.useFakeTimers();
    try {
      m.guardarEl(ANA.address, RULOS);
      sorteando = true;
      entra(ANA);
      vi.advanceTimersByTime(20_000);
      expect(puesto("Ana Quispe")).toBe("");
      sorteando = false;
      vi.advanceTimersByTime(6_000);
      expect(puesto("Ana Quispe")).toBe(RULOS);
    } finally {
      vi.useRealTimers();
    }
  });

  it("quien recarga con la lista ya sellada vuelve a verse como estaba, y con un juego a la vista espera", async () => {
    localStorage.setItem(GUARDADO, JSON.stringify({ [ANA.address]: RULOS }));
    quien = ANA;
    sorteando = true;
    for (const conJuego of [false, true]) {
      vi.resetModules();
      document.body.toggleAttribute("data-show", conJuego);
      const c = await import("../personajes/clave"), m = await import("./registro");
      m.empezar(() => quien, () => sorteando);
      expect(codigoDe(c.clave("Ana Quispe")!)).toBe(conJuego ? "" : RULOS);
    }
    document.body.removeAttribute("data-show");
    // Ya adentro, con la lista sellada no cambia más.
    vi.resetModules();
    const c = await import("../personajes/clave"), m = await import("./registro");
    m.empezar(() => quien, () => sorteando);
    entra(null);
    expect(codigoDe(c.clave("Ana Quispe")!)).toBe(RULOS);
    quien = null;
    sorteando = false;
  });

  it("si lo cambió en otra pestaña, acá también cambia", async () => {
    await cargar();
    entra(ANA);
    localStorage.setItem(GUARDADO, JSON.stringify({ [ANA.address]: PIEL }));
    dispatchEvent(new StorageEvent("storage", { key: GUARDADO }));
    expect(puesto("Ana Quispe")).toBe(PIEL);
  });

  it("lo que estaba a la vista se vuelve a pintar, y con lo mismo no se toca", async () => {
    const m = await cargar();
    entra(ANA);
    const avisos = vi.fn(), armar = (): void => void (document.body.innerHTML = '<div id="wallet-box"><span class="vn-cara"></span></div><div class="modal-back"><div class="vn-escena"></div></div><div class="hist-card"><div class="vn-escena"></div></div>');
    document.addEventListener("tinkazo:personaje", avisos);
    armar();
    m.guardarEl(ANA.address, RULOS);
    m.poner(ANA);
    expect(document.querySelectorAll("#wallet-box .vn-cara, .modal-back .vn-escena")).toHaveLength(0);
    expect(document.querySelectorAll(".hist-card .vn-escena")).toHaveLength(1);
    armar();
    m.poner(ANA);
    expect(document.querySelectorAll("#wallet-box .vn-cara")).toHaveLength(1);
    expect(avisos).toHaveBeenCalledTimes(1);
    document.removeEventListener("tinkazo:personaje", avisos);
  });
});

describe("lo que viaja con la página", () => {
  it("sin nada guardado no baja nada, y apenas hay algo se pone solo", async () => {
    cuidarElPersonaje(() => quien, () => sorteando);
    entra(ANA);
    await new Promise((r) => setTimeout(r, 20));
    expect(puesto("Ana Quispe")).toBe("");
    localStorage.setItem(GUARDADO, JSON.stringify({ [ANA.address]: RULOS }));
    entra(ANA);
    await vi.waitFor(() => expect(puesto("Ana Quispe")).toBe(RULOS));
  });

  it.each(["#espectador=x", "#juntos=AbCdEf12.c"])("en el celular de quien mira (%s) no va el de este aparato: la gente se ve como en la otra pantalla", async (hash) => {
    localStorage.setItem(GUARDADO, JSON.stringify({ [ANA.address]: RULOS }));
    history.replaceState(null, "", hash);
    const { ACA } = await import("./puesto"), antes = ACA.cuenta, oye = vi.spyOn(document, "addEventListener");
    try {
      cuidarElPersonaje(() => ANA, () => false);
      expect(oye).not.toHaveBeenCalled();
      expect(ACA.cuenta).toBe(antes);
    } finally {
      oye.mockRestore();
      history.replaceState(null, "", location.pathname);
    }
  });

  it("no trae nada consigo: todo lo demás se pide recién si hace falta", () => {
    expect(readFileSync("src/vestidor/puesto.ts", "utf8")).not.toMatch(/^import/m);
  });
});
