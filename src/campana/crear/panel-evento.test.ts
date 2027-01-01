// @vitest-environment jsdom
/**
 * El armador con lo que paga una empresa: un precio fijo, con premio en mano o en dólares. Hasta cuántas personas entran no se elige, lo dicen las
 * bases y el resumen, y la campaña se activa desde acá. Sin el cobro la página queda como estaba. Los precios de estas pruebas (7 y 0,50) son
 * números de ejemplo de la configuración, no un precio.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarCampanaParaElFirmador } from "../../sala/validar-campana";
import type { CobroDelEvento } from "../cobro-evento";
import { TEXTOS_CAMPANA } from "../textos";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { comisionDelArmado } from "./costo";
import type { PedidoDeModo } from "./modo";
import { type Creador, type DepsDelCreador, montarCreador } from "./panel";

const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const palabra = (idioma: "es" | "en", clave: string): string =>
  TEXTOS_CREAR_CAMPANA[idioma][clave] ?? TEXTOS_CAMPANA[idioma][clave] ?? (clave === "navMas" ? "Más" : clave);

const CON_DOLARES: PedidoDeModo = { nueva: "personas-dolares", archivoConDolares: true };
const EN_MANO: PedidoDeModo = { nueva: "personas-en-mano", archivoConDolares: true };
const DE_CUENTAS: PedidoDeModo = { nueva: "cuentas", archivoConDolares: true };
const COBRO: CobroDelEvento = { precio: 70_000_000n, personas: 250 };
const PASAR = { aEnMano: "/crear-campana.html?identidad=persona", aDolares: "/crear-campana.html" };

let montados: Creador[] = [];
let bajadas: string[] = [];
let activadas: string[] = [];

function crear(cambios: Partial<DepsDelCreador> = {}, idioma: "es" | "en" = "es"): Creador {
  document.body.innerHTML = '<span id="cmp-ejemplo" hidden></span><main id="ccp"></main>';
  const raiz = document.querySelector<HTMLElement>("#ccp") as HTMLElement;
  const deps: DepsDelCreador = {
    tx: (clave) => palabra(idioma, clave),
    dic: (i, clave) => palabra(i, clave),
    idioma: () => idioma,
    ahora: () => AHORA,
    zona: "America/La_Paz",
    almacen: localStorage,
    demo: false,
    sufijo: () => "k3f9",
    achicar: vi.fn(async () => ({ tipo: "image/png" as const, datos: "AAAA" })),
    leerArchivo: async (archivo) => (archivo as File & { contenido: string }).contenido,
    validar: async (texto, ahora) => validarCampanaParaElFirmador(texto, ahora),
    descargar: (_nombre, texto) => bajadas.push(texto),
    compartir: null,
    costo: () => null,
    activar: (texto) => {
      activadas.push(texto);
      return true;
    },
    origen: location.origin,
    tema: null,
    cuadro: (f) => f(),
    esperar: (f, ms) => {
      const temporizador = window.setTimeout(f, ms);
      return () => window.clearTimeout(temporizador);
    },
    escala: () => () => undefined,
    comision: comisionDelArmado(COBRO),
    envio: 0.5,
    ...cambios,
  };
  const creador = montarCreador(raiz, deps);
  montados.push(creador);
  return creador;
}

const q = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector(selector) as T;
const existe = (selector: string): boolean => document.querySelector(selector) !== null;
const clic = (id: string): void => q(`#${id}`).click();
const texto = (selector: string): string => q(selector).textContent ?? "";
const botones = (): string[] => [...q(".ccp-botones").children].map((b) => b.id);

function escribir(id: string, valor: string): void {
  const campo = q<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  campo.value = valor;
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}

function elegirArchivo(contenido: string): void {
  const campo = q<HTMLInputElement>("#ccp-abrir-archivo");
  const archivo = Object.assign(new File([contenido], "campana.json", { type: "application/json" }), { contenido });
  Object.defineProperty(campo, "files", { value: [archivo], configurable: true });
  campo.dispatchEvent(new Event("change", { bubbles: true }));
}

async function asentar(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

/** Llena los pasos 1 y 2 según el modo y deja la página en el 3. */
function hastaElPaso3(): void {
  escribir("ccp-nombre", "Alcancía Andina");
  clic("ccp-seguir");
  if (existe("#ccp-premio-mano")) escribir("ccp-premio-mano", "Auriculares");
  else clic("ccp-monto-40");
  clic("ccp-ganan-mas");
  clic("ccp-ganan-mas");
  clic("ccp-seguir");
  clic("ccp-manana");
  escribir("ccp-lugar", "Hackathon");
}

/** Del paso 3 al 6. */
function delPaso3AlFinal(): void {
  clic("ccp-seguir");
  clic("ccp-seguir");
  clic("ccp-seguir");
}

/** El dibujo de cada paso, del 1 al 6, con un recorrido completo. */
function dibujos(cambios: Partial<DepsDelCreador>): string[] {
  localStorage.clear();
  crear(cambios);
  const vistos: string[] = [q("#ccp").innerHTML];
  escribir("ccp-nombre", "Alcancía Andina");
  clic("ccp-seguir");
  vistos.push(q("#ccp").innerHTML);
  if (existe("#ccp-premio-mano")) escribir("ccp-premio-mano", "Auriculares");
  else clic("ccp-monto-40");
  clic("ccp-ganan-mas");
  clic("ccp-seguir");
  vistos.push(q("#ccp").innerHTML);
  clic("ccp-manana");
  escribir("ccp-lugar", "Hackathon");
  for (let i = 0; i < 3; i += 1) {
    clic("ccp-seguir");
    vistos.push(q("#ccp").innerHTML);
  }
  return vistos;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  localStorage.clear();
  bajadas = [];
  activadas = [];
});
afterEach(() => {
  for (const c of montados) c.desmontar();
  montados = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("sin el cobro", () => {
  const modos: [string, Partial<DepsDelCreador>][] = [
    ["de cuentas", {}],
    ["de personas con dólares", { modo: CON_DOLARES }],
    ["de premio en mano", { modo: EN_MANO }],
  ];
  it.each(modos)("%s: los seis pasos son los mismos con la dependencia en null, y no dicen ningún tope", (_como, modo) => {
    const hoy = dibujos(modo);
    expect(hoy).toHaveLength(6);
    expect(dibujos({ ...modo, evento: null })).toEqual(hoy);
    expect(hoy.join("")).not.toMatch(/ccp-aforo|ccp-pasar-modo|ccp-mas-gente|250/);
  });
});

describe("con premio en mano", () => {
  const conElCobro = (cambios: Partial<DepsDelCreador> = {}, idioma: "es" | "en" = "es"): Creador => crear({ modo: EN_MANO, evento: COBRO, pasarDeModo: PASAR, ...cambios }, idioma);

  it("no se elige cuánta gente entra: el paso 3 no lo pregunta y se puede seguir", () => {
    conElCobro();
    hastaElPaso3();
    expect(existe("#ccp-aforo")).toBe(false);
    clic("ccp-seguir");
    expect(q("#ccp-titulo").textContent).toBe(palabra("es", "ccPaso4"));
  });

  it("las bases traen nueve renglones y el tercero dice hasta cuántas personas", () => {
    conElCobro();
    hastaElPaso3();
    clic("ccp-seguir");
    clic("ccp-seguir");
    const renglones = q<HTMLTextAreaElement>("#ccp-bases").value.split("\n");
    expect(renglones).toHaveLength(9);
    expect(renglones[2]).toBe("El máximo es de 250 personas. Con la lista completa no entra nadie más.");
  });

  it("el último paso dice lo único que se paga y lo que conviene saber antes, y Activar es el principal", () => {
    conElCobro();
    hastaElPaso3();
    delPaso3AlFinal();
    expect(q("#ccp-titulo").textContent).toBe("Activá tu campaña");
    expect(document.body.textContent).toContain("Organizar tu sorteo: 7 dólares digitales");
    expect(document.body.textContent).not.toMatch(/Total a poner|Envío de los premios/);
    expect(texto(".ccp-resumen-modo")).toBe(
      "Se anotan hasta 250 personas, una vez cada una, con tu QR en una pantalla. El premio se entrega en mano." +
        "Por ahora no damos factura. Si no cerraste tu lista te devolvemos todo: pedilo dentro de los 7 días de pagar.",
    );
    expect(botones()).toEqual(["ccp-activar", "ccp-descargar"]);
    expect(q("#ccp-activar").className).toBe("primary");
  });

  it("Activar lleva la campaña con su tope y el premio escrito", async () => {
    conElCobro();
    hastaElPaso3();
    delPaso3AlFinal();
    clic("ccp-activar");
    await asentar();
    expect(activadas).toHaveLength(1);
    const archivo = JSON.parse(activadas[0] as string) as Record<string, unknown>;
    expect(archivo).toMatchObject({ identidad: "persona", aforo: 250, premios: ["0", "0", "0"] });
    expect(archivo.premio_en_mano).toEqual({ es: "Auriculares", en: "Auriculares" });
  });

  it("en inglés los textos son los suyos", () => {
    conElCobro({}, "en");
    hastaElPaso3();
    delPaso3AlFinal();
    expect(texto(".ccp-resumen-modo")).toBe(
      "Up to 250 people sign up, once each, with your QR code on a screen. The prize is handed over in person." +
        "We do not issue invoices for now. If you did not close your list, you get everything back: ask within 7 days of paying.",
    );
    expect(document.body.textContent).toContain("Organizing your draw: 7 digital dollars");
  });

  it("el paso del premio trae el enlace para volver al premio en dólares", () => {
    conElCobro();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    const enlace = q<HTMLAnchorElement>("#ccp-pasar-modo");
    expect(enlace.textContent).toBe("¿El premio es en dólares digitales? Armalo acá.");
    expect(enlace.getAttribute("href")).toBe(PASAR.aDolares);
  });

  it("en el modo de dólares y en el de cuentas el enlace lleva al premio en mano", () => {
    for (const modo of [CON_DOLARES, DE_CUENTAS]) {
      crear({ modo, evento: COBRO, pasarDeModo: PASAR });
      escribir("ccp-nombre", "Alcancía Andina");
      clic("ccp-seguir");
      expect(texto("#ccp-pasar-modo")).toBe("¿El premio se entrega en mano? Armalo acá.");
      expect(q<HTMLAnchorElement>("#ccp-pasar-modo").getAttribute("href")).toBe(PASAR.aEnMano);
      for (const c of montados) c.desmontar();
      montados = [];
      localStorage.clear();
    }
  });

  it("la demostración no trae el enlace ni el tope", () => {
    conElCobro({ demo: true });
    clic("ccp-ir-2");
    expect(existe("#ccp-pasar-modo")).toBe(false);
    clic("ccp-ir-6");
    expect(texto("#ccp")).not.toContain("250 personas");
  });
});

describe("los archivos", () => {
  /** Arma un premio en mano con el cobro apagado y devuelve lo que se bajó. */
  const armadoSinCobro = async (aforo?: number): Promise<Record<string, unknown>> => ({ ...(await armado(null)), ...(aforo === undefined ? {} : { aforo }) });
  async function armado(evento: typeof COBRO | null): Promise<Record<string, unknown>> {
    crear({ modo: EN_MANO, evento });
    hastaElPaso3();
    delPaso3AlFinal();
    clic("ccp-descargar");
    await asentar();
    const archivo = JSON.parse(bajadas.pop() as string) as Record<string, unknown>;
    for (const c of montados) c.desmontar();
    montados = [];
    localStorage.clear();
    return archivo;
  }

  it("uno firmado sin tamaño abre como hoy: se baja tal cual y no ofrece Activar", async () => {
    const firmado = JSON.stringify({ texto: JSON.stringify(await armadoSinCobro()), firma: "F" });
    crear({ modo: EN_MANO, evento: COBRO, pasarDeModo: PASAR });
    elegirArchivo(firmado);
    await asentar();
    expect(existe("#ccp-pasar-modo")).toBe(false);
    clic("ccp-ir-6");
    expect(q("#ccp-titulo").textContent).toBe("Mandala a Tinkazo");
    expect(botones()).toEqual(["ccp-mandar", "ccp-descargar"]);
    clic("ccp-descargar");
    await asentar();
    expect(bajadas.pop()).toBe(firmado);
  });

  it("uno sin firma toma el tope de hoy, también si traía otro", async () => {
    for (const aforo of [undefined, 150, 300]) {
      // Uno de antes lo arma un sitio que vendía ese tamaño, y sus bases lo dicen.
      const archivo = await armado(aforo === undefined ? null : { ...COBRO, personas: aforo });
      if (aforo !== undefined) expect(archivo).toMatchObject({ aforo, bases: { es: expect.stringContaining(`${aforo} personas`) } });
      crear({ modo: EN_MANO, evento: COBRO });
      elegirArchivo(JSON.stringify(archivo));
      await asentar();
      clic("ccp-ir-6");
      clic("ccp-descargar");
      await asentar();
      expect(JSON.parse(bajadas.pop() as string), String(aforo)).toMatchObject({ aforo: 250, bases: { es: expect.stringContaining("250 personas") } });
      for (const c of montados) c.desmontar();
      montados = [];
      localStorage.clear();
    }
  });

  it("donde no se cobra, uno con tamaño lo conserva y lo dice en el resumen", async () => {
    const archivo = await armadoSinCobro(300);
    crear({ modo: EN_MANO });
    elegirArchivo(JSON.stringify(archivo));
    await asentar();
    clic("ccp-ir-6");
    expect(texto(".ccp-resumen-modo")).toBe("Se anotan hasta 300 personas, una vez cada una, con tu QR en una pantalla. El premio se entrega en mano.");
    clic("ccp-descargar");
    await asentar();
    expect(JSON.parse(bajadas.pop() as string)).toMatchObject({ aforo: 300 });
  });

  it("un formulario guardado con otro tope toma el de hoy, y donde no se cobra lo pierde", () => {
    crear({ modo: EN_MANO, evento: { ...COBRO, personas: 150 } });
    hastaElPaso3();
    for (const c of montados) c.desmontar();
    montados = [];
    expect(JSON.parse(localStorage.getItem("tinkazo.crear-campana.v1") ?? "{}")).toMatchObject({ aforo: 150 });
    for (const [modo, evento, queda] of [[EN_MANO, COBRO, 250], [CON_DOLARES, COBRO, 250], [DE_CUENTAS, COBRO, undefined], [EN_MANO, null, undefined]] as const) {
      const otro = crear({ modo, evento });
      expect(otro.formulario().aforo, JSON.stringify(modo)).toBe(queda);
      otro.desmontar();
      montados = [];
    }
  });
});

describe("con premios en dólares", () => {
  it("dice lo de organizar, los envíos y el total, con el mismo precio para cualquier premio", () => {
    crear({ modo: CON_DOLARES, evento: COBRO });
    hastaElPaso3();
    delPaso3AlFinal();
    expect(document.body.textContent).toContain("Organizar tu sorteo: 7 dólares digitales");
    expect(document.body.textContent).toContain("Envío de los premios: 1,50 dólares digitales");
    expect(document.body.textContent).toContain("Total a poner: 128,50 dólares digitales");
    expect(texto(".ccp-resumen-modo")).toContain("Después del sorteo le mandás el premio a cada persona que gana.");
    expect(botones()).toEqual(["ccp-activar", "ccp-descargar"]);
  });

  it("una campaña de cuentas no lleva tope ni dice lo de antes de pagar", () => {
    crear({ modo: DE_CUENTAS, evento: COBRO });
    hastaElPaso3();
    delPaso3AlFinal();
    expect(texto("#ccp")).not.toMatch(/250 personas|factura/);
  });
});

describe("lo que se paga, en la moneda de quien organiza (VITE_PRECIOS_LOCALES)", () => {
  const renglones = (): string[] => [...document.querySelectorAll("[data-usd]")].map((x) => (x.textContent ?? "").replaceAll("\u00a0", " "));
  const conLoQueBaja = async (): Promise<void> => {
    vi.useRealTimers();
    await import("../../precios/linea");
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
    localStorage.setItem("tinkazo.moneda", "BOB");
  };
  afterEach(() => vi.unstubAllEnvs());

  it("con el premio en mano, al lado del servicio", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    crear({ modo: EN_MANO, evento: COBRO });
    hastaElPaso3();
    delPaso3AlFinal();
    expect(document.body.textContent).toContain("Organizar tu sorteo: 7 dólares digitales");
    await vi.waitFor(() => expect(renglones()).toEqual(["unos Bs 84"]));
    expect(document.querySelectorAll(".tm-abrir")).toHaveLength(1);
  });

  it("con premios en dólares, solo al lado del total", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    crear({ modo: CON_DOLARES, evento: COBRO });
    hastaElPaso3();
    delPaso3AlFinal();
    expect(document.body.textContent).toContain("Total a poner: 128,50 dólares digitales");
    // 128,50 por 12 son 1.542.
    await vi.waitFor(() => expect(renglones()).toEqual(["unos Bs 1.550"]));
  });

  it("apagado, los seis pasos son los de siempre", async () => {
    await conLoQueBaja();
    const hoy = dibujos({ modo: CON_DOLARES });
    for (const v of ["", "0", "true"]) {
      vi.stubEnv("VITE_PRECIOS_LOCALES", v);
      expect(dibujos({ modo: CON_DOLARES })).toEqual(hoy);
    }
    expect(hoy.join("")).not.toMatch(/data-usd|tm-|ccp-moneda/);
  });
});
