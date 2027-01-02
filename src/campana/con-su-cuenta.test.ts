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
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});
afterEach(() => vi.unstubAllEnvs());

describe("la bandera", () => {
  it("sin definir no vale para nadie, ni con la dirección del piloto", async () => {
    history.replaceState(null, "", "/?piloto=empresa");
    const m = await cargar(undefined);
    expect([m.empresaPropiaActiva(), m.quienOrganizaAca()]).toEqual([false, null]);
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

it("mientras su campaña está abierta en esta compu no se le ofrece la cuenta del proveedor", async () => {
  const m = await cargar("1");
  const { network } = await import("../stellar/config");
  const guardar = (x: unknown): void => localStorage.setItem("tinkazo.campana.org", JSON.stringify({ [network.name]: x }));
  expect(m.tieneSuCampana(ANA)).toBe(false);
  const sala = { vence: Date.now() + 60_000 };
  guardar({ cuenta: ANA, fase: "abierta", sala });
  expect([m.tieneSuCampana(ANA), m.tieneSuCampana(`tk:${"b".repeat(64)}`), m.tieneSuCampana(null)]).toEqual([true, false, false]);
  // Una vencida que quedó en la memoria no cuenta.
  guardar({ cuenta: ANA, fase: "abierta", sala: { vence: Date.now() - 1 } });
  expect(m.tieneSuCampana(ANA)).toBe(false);
  guardar({ cuenta: ANA, fase: "sorteada", sala });
  expect(m.tieneSuCampana(ANA)).toBe(false);
  guardar({ cuenta: `G${"A".repeat(55)}`, fase: "abierta", sala });
  expect(m.tieneSuCampana(ANA)).toBe(false);
  localStorage.setItem("tinkazo.campana.org", "roto");
  expect(m.tieneSuCampana(ANA)).toBe(false);
});

it("una campaña armada y sin abrir cuenta si es de premio en mano, es suya o de nadie, y la bandera vale acá", async () => {
  const m = await cargar("piloto");
  const poner = (c: unknown, cuenta?: string): void => {
    localStorage.setItem("tinkazo.campana.borrador", typeof c === "string" ? c : JSON.stringify(c));
    if (cuenta) localStorage.setItem("tinkazo.campana.borrador.cuenta", cuenta);
    else localStorage.removeItem("tinkazo.campana.borrador.cuenta");
  };
  const suya = { identidad: "persona", premio_en_mano: { es: "Bs 50", en: "Bs 50" } };
  poner(suya);
  expect(m.armaSuCampana(ANA)).toBe(false);
  m.empresaPropiaActiva("piloto", { busqueda: "?piloto=empresa", almacen: localStorage });
  expect([m.armaSuCampana(ANA), m.armaSuCampana(null)]).toEqual([true, false]);
  poner(suya, ANA);
  expect(m.armaSuCampana(ANA)).toBe(true);
  poner(suya, `tk:${"b".repeat(64)}`);
  expect(m.armaSuCampana(ANA)).toBe(false);
  for (const otra of [{ identidad: "persona" }, { premio_en_mano: {} }, "roto"]) {
    poner(otra);
    expect(m.armaSuCampana(ANA)).toBe(false);
  }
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

  it("si la página se recarga antes de poder seguir, el código sigue, y se va al usarlo", async () => {
    const antes = await cargar("piloto");
    history.replaceState(null, "", `/?campana#seguir=cafe-k3f9.${CLAVE}`);
    antes.tomarElCodigoDeSeguir();
    const despues = await cargar("piloto");
    expect(location.hash).toBe("");
    expect(despues.tomarElCodigoDeSeguir()).toEqual({ evento: "cafe-k3f9", clave: CLAVE });
    despues.soltarElCodigoDeSeguir();
    expect((await cargar("piloto")).tomarElCodigoDeSeguir()).toBeNull();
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
