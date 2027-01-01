// @vitest-environment jsdom
/** Quién va por la cuenta de Tinkazo y quién no, el piloto, y el código para seguir en otro aparato (#557). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CLAVE = "Zm9vYmFyYmF6cXV4MTIzNA".slice(0, 22);
const ANA = `tk:${"a".repeat(64)}`;
const cargar = async (valor: string | undefined): Promise<typeof import("./con-su-cuenta")> => {
  vi.resetModules();
  vi.stubEnv("VITE_EMPRESA_PROPIA", valor);
  return import("./con-su-cuenta");
};

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, "", "/");
});
afterEach(() => vi.unstubAllEnvs());

describe("la bandera", () => {
  it("sin definir no vale para nadie, ni con la dirección del piloto", async () => {
    history.replaceState(null, "", "/?piloto=empresa");
    const m = await cargar(undefined);
    expect([m.EMPRESA_PROPIA, m.empresaPropiaActiva(), m.quienOrganizaAca()]).toEqual([false, false, null]);
    history.replaceState(null, "", `/?campana#seguir=cafe-k3f9.${CLAVE}`);
    expect(m.tomarElCodigoDeSeguir()).toBeNull();
    expect(location.hash).not.toBe("");
  });

  it("en piloto vale solo en el navegador que entró con la dirección, hasta que la apague", async () => {
    const m = await cargar("piloto");
    expect(m.empresaPropiaActiva()).toBe(false);
    history.replaceState(null, "", "/?piloto=empresa");
    expect(m.empresaPropiaActiva()).toBe(true);
    history.replaceState(null, "", "/crear-campana.html");
    expect(m.empresaPropiaActiva()).toBe(true);
    history.replaceState(null, "", "/?piloto=no");
    expect(m.empresaPropiaActiva()).toBe(false);
  });

  it("en 1 vale para todos", async () => expect((await cargar("1")).empresaPropiaActiva()).toBe(true));
});

describe("qué campaña va por la cuenta de Tinkazo", () => {
  it("solo las de personas con premio en mano", async () => {
    const m = await cargar("1");
    expect(m.vaConSuCuenta({ identidad: "persona", premioEnMano: { es: "Bs 50" } })).toBe(true);
    expect(m.vaConSuCuenta({ identidad: "persona" })).toBe(false);
    expect(m.vaConSuCuenta({ premioEnMano: {} })).toBe(false);
    expect(m.vaConSuCuenta(null)).toBe(false);
    expect(m.esDeUnaPersona(ANA)).toBe(true);
    expect(m.esDeUnaPersona(`G${"A".repeat(55)}`)).toBe(false);
  });
});

describe("el código para seguir en otro aparato", () => {
  it("lleva la clave después del numeral y la saca de la dirección al leerla", async () => {
    const m = await cargar("piloto");
    const u = new URL(m.direccionParaSeguir("https://tinkazo.app", { evento: "cafe-k3f9", clave: CLAVE }));
    expect(`${u.pathname}${u.search}`).not.toContain(CLAVE);
    history.replaceState(null, "", `${u.pathname}${u.search}${u.hash}`);
    expect(m.tomarElCodigoDeSeguir()).toEqual({ evento: "cafe-k3f9", clave: CLAVE });
    expect(location.hash).toBe("");
    // El celular que escanea entra al piloto: el código lo muestra quien ya está.
    expect(m.empresaPropiaActiva()).toBe(true);
    m.soltarElCodigoDeSeguir();
    expect(m.tomarElCodigoDeSeguir()).toBeNull();
  });

  it("antes de tener sala va sin clave, y un código cortado no se toma", async () => {
    const m = await cargar("1");
    history.replaceState(null, "", "/?campana#seguir=cafe-k3f9");
    expect(m.tomarElCodigoDeSeguir()).toEqual({ evento: "cafe-k3f9", clave: null });
    m.soltarElCodigoDeSeguir();
    history.replaceState(null, "", "/?campana#seguir=cafe-k3f9.corta");
    expect(m.tomarElCodigoDeSeguir()).toBeNull();
  });
});
