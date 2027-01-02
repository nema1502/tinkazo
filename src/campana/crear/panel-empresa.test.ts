// @vitest-environment jsdom
/** El armador de una empresa con su cuenta de Tinkazo (#557): lo único que se escribe es el nombre del negocio. Sin `empresa`, el de siempre. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarCampanaParaElFirmador } from "../../sala/validar-campana";
import { TEXTOS_CAMPANA } from "../textos";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { HORAS_DEL_COMIENZO, crearArmadorDeEmpresa } from "./de-empresa";
import { instanteDe } from "./horas";
import { direccionesDeModo, pedidoDeModo } from "./modo";
import { type Creador, type DepsDelCreador, montarCreador } from "./panel";

const LA_PAZ = "America/La_Paz";
let ahora = 0;
let montados: Creador[] = [];
let bajadas: string[] = [];
const palabra = (idioma: "es" | "en", clave: string): string => TEXTOS_CREAR_CAMPANA[idioma][clave] ?? TEXTOS_CAMPANA[idioma][clave] ?? clave;

function crear(cambios: Partial<DepsDelCreador> = {}, idioma: "es" | "en" = "es", empresa = true): void {
  document.body.replaceChildren();
  const raiz = document.createElement("main");
  raiz.id = "ccp";
  document.body.append(raiz);
  const deps: DepsDelCreador = {
    tx: (clave) => palabra(idioma, clave),
    dic: (i, clave) => palabra(i, clave),
    idioma: () => idioma,
    ahora: () => ahora,
    zona: LA_PAZ,
    almacen: localStorage,
    demo: false,
    sufijo: () => "k3f9",
    achicar: vi.fn(async () => ({ tipo: "image/png" as const, datos: "AAAA" })),
    leerArchivo: async () => "",
    validar: async (texto, t) => validarCampanaParaElFirmador(texto, t),
    descargar: (_nombre, texto) => bajadas.push(texto),
    compartir: null,
    costo: () => null,
    origen: location.origin,
    tema: null,
    cuadro: (f) => f(),
    esperar: () => () => undefined,
    escala: () => () => undefined,
    modo: pedidoDeModo({ sinBilletera: true, conGoogle: true, identidad: null, empresa }),
    ...(empresa ? { empresa: { crear: crearArmadorDeEmpresa, comienzo: HORAS_DEL_COMIENZO }, pasarDeModo: direccionesDeModo("", true) } : {}),
    ...cambios,
  };
  montados.push(montarCreador(raiz, deps));
}

const q = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const clic = (id: string): void => {
  const b = q(id);
  if (!b) throw new Error(`no está ${id}`);
  b.click();
};
const seVe = (id: string): boolean => q(id) !== null && q(id)?.closest("[hidden]") === null;
const dice = (id: string): string => q(id)?.textContent ?? "";
const elegido = (id: string): boolean => q(id)?.getAttribute("aria-pressed") === "true";
function nombre(valor: string): void {
  const campo = q<HTMLInputElement>("ccp-nombre") as HTMLInputElement;
  campo.value = valor;
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}
function ponerHora(valor: string): void {
  const campo = q<HTMLInputElement>("ccp-sorteo") as HTMLInputElement;
  campo.value = valor;
  campo.dispatchEvent(new Event("change", { bubbles: true }));
}
const hastaElDia = (): void => {
  nombre("Café Nora");
  clic("ccp-seguir");
  clic("ccp-mano-100");
  clic("ccp-seguir");
};

beforeEach(() => {
  localStorage.clear();
  ahora = instanteDe("2027-01-07", "10:00", LA_PAZ) as number;
  bajadas = [];
});
afterEach(() => {
  for (const c of montados) (c as { desmontar?: () => void }).desmontar?.();
  montados = [];
});

describe("de punta a punta, con un solo texto escrito", () => {
  it("nombre, un premio, un día y listo", async () => {
    crear();
    hastaElDia();
    clic("ccp-viernes");
    expect(dice("ccp-se-anotan")).toMatch(/^La gente se anota desde las 17:00 y hasta las 19:55\.$/u);
    expect(dice("ccp-en-negocio")).toBe("En Café Nora");
    clic("ccp-seguir");
    clic("ccp-seguir");
    clic("ccp-seguir");
    clic("ccp-descargar");
    await vi.waitFor(() => expect(bajadas).toHaveLength(1));
    const c = JSON.parse(bajadas[0] ?? "{}") as Record<string, unknown>;
    expect(c).toMatchObject({ identidad: "persona", premio_en_mano: { es: "Bs 100", en: "Bs 100" } });
    expect(c.organizadora ?? null).toBeNull();
    expect(JSON.stringify(c)).not.toContain("tk:");
    expect(c.sorteo_ms).toBe(instanteDe("2027-01-08", "20:00", LA_PAZ));
    expect(c.cierra_ms).toBe(instanteDe("2027-01-08", "19:55", LA_PAZ));
  });
});

describe("el premio", () => {
  it("tres montos en un toque, y el campo solo con Otro premio", () => {
    crear();
    nombre("Café Nora");
    clic("ccp-seguir");
    expect([seVe("ccp-mano-50"), seVe("ccp-mano-100"), seVe("ccp-mano-200"), seVe("ccp-premio-mano")]).toEqual([true, true, true, false]);
    clic("ccp-mano-50");
    expect(elegido("ccp-mano-50")).toBe(true);
    clic("ccp-mano-otro");
    expect([seVe("ccp-premio-mano"), elegido("ccp-mano-50")]).toEqual([true, false]);
    expect(document.activeElement?.id).toBe("ccp-premio-mano");
    clic("ccp-mano-200");
    expect([seVe("ccp-premio-mano"), elegido("ccp-mano-200")]).toEqual([false, true]);
    expect(dice("ccp-pasar-modo")).toBe("Prefiero premios en dólares");
  });

  it("Seguir sin elegir dice que lo elija y lleva al primer botón, y con el campo a la vista, que lo escriba", () => {
    for (const [idioma, elegilo, escribilo] of [["es", "Elegí qué se lleva cada persona.", "Escribí qué se lleva cada persona."], ["en", "Choose what each winner gets.", "Write what each winner gets."]] as const) {
      localStorage.clear();
      crear({}, idioma);
      nombre("Café Nora");
      clic("ccp-seguir");
      clic("ccp-seguir");
      expect(document.querySelector(".ccp-error")?.textContent).toBe(elegilo);
      expect(document.activeElement?.id).toBe("ccp-mano-50");
      clic("ccp-mano-otro");
      clic("ccp-seguir");
      expect(document.querySelector(".ccp-error")?.textContent).toBe(escribilo);
      expect(document.activeElement?.id).toBe("ccp-premio-mano");
    }
  });

  it("en otro país va solo el campo", () => {
    crear({ zona: "Europe/Madrid" });
    nombre("Café Nora");
    clic("ccp-seguir");
    expect([q("ccp-mano-50"), seVe("ccp-premio-mano")]).toEqual([null, true]);
  });
});

describe("el día y la hora", () => {
  it("la hora elegida manda: hoy a las 18:50 para las 19:30", () => {
    ahora = instanteDe("2027-01-07", "18:50", LA_PAZ) as number;
    crear();
    hastaElDia();
    clic("ccp-hoy");
    ponerHora("19:30");
    expect(q<HTMLInputElement>("ccp-sorteo")?.value).toBe("19:30");
    expect(dice("ccp-se-anotan")).toContain("18:55");
    expect(dice("ccp-se-anotan")).toContain("19:25");
  });

  it("si falta poco ofrece las tres próximas, con la primera puesta y sin ningún error", () => {
    ahora = instanteDe("2027-01-07", "18:50", LA_PAZ) as number;
    crear();
    hastaElDia();
    clic("ccp-hoy");
    ponerHora("19:00");
    expect(["ccp-a-las-1930", "ccp-a-las-2000", "ccp-a-las-2030"].map(seVe)).toEqual([true, true, true]);
    expect(elegido("ccp-a-las-1930")).toBe(true);
    clic("ccp-a-las-2000");
    expect([elegido("ccp-a-las-2000"), seVe("ccp-a-las-2030")]).toEqual([true, true]);
    expect(document.querySelector(".ccp-error")).toBeNull();
    clic("ccp-seguir");
    expect(document.querySelector(".ccp-error")).toBeNull();
    expect(q("ccp-sorteo")).toBeNull();
  });

  it("si la hora se pasó mientras tanto, Seguir la pone al día y no muestra un error", () => {
    ahora = instanteDe("2027-01-07", "18:50", LA_PAZ) as number;
    crear();
    hastaElDia();
    clic("ccp-hoy");
    ponerHora("19:30");
    ahora += 8 * 60_000;
    clic("ccp-seguir");
    expect(document.querySelector(".ccp-error")).toBeNull();
    expect(q("ccp-sorteo")).toBeNull();
  });

  it("Cambiar las horas muestra las tres de siempre", () => {
    crear();
    hastaElDia();
    clic("ccp-manana");
    clic("ccp-cambiar-horas");
    expect(["ccp-abre", "ccp-cierra", "ccp-sorteo"].map(seVe)).toEqual([true, true, true]);
  });

  it("el lugar se cambia con un toque, y sigue al nombre si no se cambió", () => {
    crear();
    hastaElDia();
    clic("ccp-otro-lugar");
    expect([seVe("ccp-lugar"), document.activeElement?.id]).toEqual([true, "ccp-lugar"]);
    clic("ccp-en-negocio");
    expect(seVe("ccp-lugar")).toBe(false);
  });
});

it("sin la bandera, las pantallas son las de siempre", () => {
  crear({ modo: pedidoDeModo({ sinBilletera: true, conGoogle: true, identidad: "persona" }) }, "es", false);
  nombre("Café Nora");
  clic("ccp-seguir");
  expect([q("ccp-mano-50"), seVe("ccp-premio-mano")]).toEqual([null, true]);
  const campo = q<HTMLInputElement>("ccp-premio-mano") as HTMLInputElement;
  campo.value = "Auriculares";
  campo.dispatchEvent(new Event("input", { bubbles: true }));
  clic("ccp-seguir");
  expect([q("ccp-viernes"), q("ccp-cambiar-horas"), q("ccp-en-negocio")]).toEqual([null, null, null]);
  expect(["ccp-abre", "ccp-cierra", "ccp-sorteo", "ccp-lugar"].map(seVe)).toEqual([true, true, true, true]);
});
