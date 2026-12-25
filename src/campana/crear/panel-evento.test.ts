// @vitest-environment jsdom
/**
 * El armador con el cobro del evento. Sin la dependencia (o con ella en null, o con los dos interruptores apagados) la página es
 * la de hoy en los tres modos. Con el primer cobro, la campaña de personas con premio en mano elige cuánta gente se anota con
 * botones, ve el precio, lo lee en las bases y en el resumen, y se activa desde acá. Con el segundo, la de dólares suma el evento
 * al servicio. Los precios de estas pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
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
const COBRO: Partial<DepsDelCreador> = { comision: comisionDelArmado({ pb: 200n, minimo: 15_000_000n }), envio: 0.5 };
const precios = { 150: 70_000_000n, 300: 120_000_000n } as const;
const PRIMERO: CobroDelEvento = { enMano: true, conDolares: false, precios };
const SEGUNDO: CobroDelEvento = { enMano: false, conDolares: true, precios };
const APAGADOS: CobroDelEvento = { enMano: false, conDolares: false, precios };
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
    ...COBRO,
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

describe("sin el cobro del evento", () => {
  const modos: [string, Partial<DepsDelCreador>][] = [
    ["de cuentas", {}],
    ["de personas con dólares", { modo: CON_DOLARES }],
    ["de premio en mano", { modo: EN_MANO }],
    ["de premio en mano por la identidad", { identidad: "persona" }],
  ];

  for (const [nombre, modo] of modos) {
    it(`${nombre}: con el cobro en null o con los dos interruptores apagados, los seis pasos son los de sin la dependencia`, () => {
      const hoy = dibujos(modo);
      expect(hoy).toHaveLength(6);
      expect(dibujos({ ...modo, evento: null })).toEqual(hoy);
      expect(dibujos({ ...modo, evento: APAGADOS })).toEqual(hoy);
      expect(hoy.join("")).not.toContain("ccp-aforo");
      expect(hoy.join("")).not.toContain("ccp-pasar-modo");
    });
  }
});

describe("con el primer cobro, el premio en mano", () => {
  const conElCobro = (cambios: Partial<DepsDelCreador> = {}): Creador => crear({ modo: EN_MANO, evento: PRIMERO, pasarDeModo: PASAR, ...cambios });

  it("el paso 3 elige el tamaño con dos botones y dice lo que cuesta cada uno", () => {
    conElCobro();
    hastaElPaso3();
    expect(q("#ccp-aforo").className).toBe("ccp-dias");
    expect(q("#ccp-aforo").tabIndex).toBe(-1);
    expect([...q("#ccp-aforo").children].map((b) => [b.id, b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["ccp-aforo-150", "Hasta 150", "false"],
      ["ccp-aforo-300", "Hasta 300", "false"],
    ]);
    expect(texto(".ccp-tamano")).toContain("Cuánta gente se anota");
    expect(texto(".ccp-tamano-linea")).toBe("Hasta 150 personas son 7 dólares digitales. Hasta 300, 12.");
    expect(document.querySelector("#ccp-aforo input")).toBeNull();
  });

  it("sin elegir, Seguir dice qué falta y deja el foco en los botones", () => {
    conElCobro();
    hastaElPaso3();
    clic("ccp-seguir");
    expect(texto(".ccp-lineas")).toContain("Elegí cuánta gente se anota.");
    expect(document.activeElement?.id).toBe("ccp-aforo");
    expect(q("#ccp-titulo").textContent).toBe(palabra("es", "ccPaso3"));
    clic("ccp-aforo-150");
    expect(q("#ccp-aforo-150").getAttribute("aria-pressed")).toBe("true");
    clic("ccp-seguir");
    expect(q("#ccp-titulo").textContent).toBe(palabra("es", "ccPaso4"));
  });

  it("las bases traen nueve renglones y el tercero dice el tamaño", () => {
    conElCobro();
    hastaElPaso3();
    clic("ccp-aforo-300");
    clic("ccp-seguir");
    clic("ccp-seguir");
    const renglones = q<HTMLTextAreaElement>("#ccp-bases").value.split("\n");
    expect(renglones).toHaveLength(9);
    expect(renglones[2]).toBe("El máximo es de 300 personas. Con la lista completa no entra nadie más.");
  });

  it("el último paso dice el servicio y el tamaño, y Activar es el principal", () => {
    conElCobro();
    hastaElPaso3();
    clic("ccp-aforo-150");
    delPaso3AlFinal();
    expect(q("#ccp-titulo").textContent).toBe("Activá tu campaña");
    expect(document.body.textContent).toContain("Servicio de Tinkazo: 7 dólares digitales");
    expect(document.body.textContent).not.toContain("Total a poner");
    expect(texto(".ccp-resumen-modo")).toBe("Se anotan hasta 150 personas, sin cuenta. El premio se entrega en mano.");
    expect(botones()).toEqual(["ccp-activar", "ccp-descargar"]);
    expect(q("#ccp-activar").className).toBe("primary");
  });

  it("Activar lleva la campaña con el tamaño y el premio escrito", async () => {
    conElCobro();
    hastaElPaso3();
    clic("ccp-aforo-300");
    delPaso3AlFinal();
    clic("ccp-activar");
    await asentar();
    expect(activadas).toHaveLength(1);
    const archivo = JSON.parse(activadas[0] as string) as Record<string, unknown>;
    expect(archivo).toMatchObject({ identidad: "persona", aforo: 300, premios: ["0", "0", "0"] });
    expect(archivo.premio_en_mano).toEqual({ es: "Auriculares", en: "Auriculares" });
  });

  it("en inglés los textos son los suyos", () => {
    crear({ modo: EN_MANO, evento: PRIMERO, pasarDeModo: PASAR }, "en");
    hastaElPaso3();
    expect(texto(".ccp-tamano-linea")).toBe("Up to 150 people is 7 digital dollars. Up to 300, 12.");
    clic("ccp-seguir");
    expect(texto(".ccp-lineas")).toContain("Choose how many people sign up.");
    clic("ccp-aforo-150");
    delPaso3AlFinal();
    expect(texto(".ccp-resumen-modo")).toBe("Up to 150 people sign up, without an account. The prize is handed over in person.");
    expect(document.body.textContent).toContain("Tinkazo service: 7 digital dollars");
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
      crear({ modo, evento: PRIMERO, pasarDeModo: PASAR });
      escribir("ccp-nombre", "Alcancía Andina");
      clic("ccp-seguir");
      expect(texto("#ccp-pasar-modo")).toBe("¿El premio se entrega en mano? Armalo acá.");
      expect(q<HTMLAnchorElement>("#ccp-pasar-modo").getAttribute("href")).toBe(PASAR.aEnMano);
      // Con el segundo cobro apagado la de dólares no pide tamaño.
      clic("ccp-monto-40");
      clic("ccp-seguir");
      expect(existe("#ccp-aforo")).toBe(false);
      for (const c of montados) c.desmontar();
      montados = [];
      localStorage.clear();
    }
  });

  it("la demostración no trae el enlace ni el selector", () => {
    crear({ modo: EN_MANO, evento: PRIMERO, pasarDeModo: PASAR, demo: true });
    clic("ccp-ir-2");
    expect(existe("#ccp-pasar-modo")).toBe(false);
    clic("ccp-ir-3");
    expect(existe("#ccp-aforo")).toBe(false);
  });
});

describe("los archivos con el primer cobro", () => {
  /** Arma un premio en mano con el cobro apagado y devuelve lo que se bajó. */
  async function armadoSinCobro(aforo?: number): Promise<Record<string, unknown>> {
    crear({ modo: EN_MANO });
    hastaElPaso3();
    delPaso3AlFinal();
    clic("ccp-descargar");
    await asentar();
    const archivo = JSON.parse(bajadas.pop() as string) as Record<string, unknown>;
    for (const c of montados) c.desmontar();
    montados = [];
    localStorage.clear();
    return aforo === undefined ? archivo : { ...archivo, aforo };
  }

  it("uno firmado sin tamaño abre como hoy: se baja tal cual y no ofrece Activar", async () => {
    const archivo = await armadoSinCobro();
    const firmado = JSON.stringify({ texto: JSON.stringify(archivo), firma: "F" });
    crear({ modo: EN_MANO, evento: PRIMERO, pasarDeModo: PASAR });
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

  it("uno firmado al que se le elige un tamaño cambia y se activa", async () => {
    const archivo = await armadoSinCobro();
    crear({ modo: EN_MANO, evento: PRIMERO });
    elegirArchivo(JSON.stringify({ texto: JSON.stringify(archivo), firma: "F" }));
    await asentar();
    clic("ccp-ir-3");
    clic("ccp-aforo-150");
    clic("ccp-ir-6");
    expect(botones()).toEqual(["ccp-activar", "ccp-descargar"]);
    expect(texto(".ccp-lineas")).toContain(palabra("es", "ccCambiaste"));
  });

  it("uno sin firma pide el tamaño antes de bajarlo", async () => {
    const archivo = await armadoSinCobro();
    crear({ modo: EN_MANO, evento: PRIMERO });
    elegirArchivo(JSON.stringify(archivo));
    await asentar();
    clic("ccp-ir-6");
    clic("ccp-descargar");
    await asentar();
    expect(bajadas).toEqual([]);
    expect(q("#ccp-titulo").textContent).toBe(palabra("es", "ccPaso3"));
    expect(texto(".ccp-lineas")).toContain("Elegí cuánta gente se anota.");
  });

  it("uno con tamaño lo conserva sin el selector a la vista, lo dice en el resumen y lo vuelve a escribir", async () => {
    const archivo = await armadoSinCobro(300);
    crear({ modo: EN_MANO });
    elegirArchivo(JSON.stringify(archivo));
    await asentar();
    clic("ccp-ir-3");
    expect(existe("#ccp-aforo")).toBe(false);
    clic("ccp-ir-6");
    expect(texto(".ccp-resumen-modo")).toBe("Se anotan hasta 300 personas, sin cuenta. El premio se entrega en mano.");
    clic("ccp-descargar");
    await asentar();
    expect(JSON.parse(bajadas.pop() as string)).toMatchObject({ aforo: 300 });
  });

  it("un formulario guardado con tamaño lo pierde al cargar en un modo sin selector", () => {
    const primero = crear({ modo: EN_MANO, evento: PRIMERO });
    hastaElPaso3();
    clic("ccp-aforo-150");
    primero.desmontar();
    montados = [];
    expect(JSON.parse(localStorage.getItem("tinkazo.crear-campana.v1") ?? "{}")).toMatchObject({ aforo: 150 });
    const sinSelectores: [string, Partial<DepsDelCreador>][] = [
      ["premio en mano sin el cobro", { modo: EN_MANO }],
      ["cuentas con el cobro", { modo: DE_CUENTAS, evento: PRIMERO }],
      ["dólares con solo el primer cobro", { modo: CON_DOLARES, evento: PRIMERO }],
    ];
    for (const [nombre, sinSelector] of sinSelectores) {
      const otro = crear(sinSelector);
      expect(otro.formulario().aforo, nombre).toBeUndefined();
      otro.desmontar();
      montados = [];
    }
    // Con el selector a la vista lo conserva.
    expect(crear({ modo: EN_MANO, evento: PRIMERO }).formulario().aforo).toBe(150);
  });
});

describe("con el segundo cobro, la campaña de personas con dólares", () => {
  it("elige el tamaño y el servicio suma la comisión y el evento: 9,40 con tres premios de 40 y el ejemplo de 7", () => {
    crear({ modo: CON_DOLARES, evento: SEGUNDO });
    hastaElPaso3();
    expect(existe("#ccp-aforo")).toBe(true);
    clic("ccp-aforo-150");
    delPaso3AlFinal();
    expect(document.body.textContent).toContain("Servicio de Tinkazo: 9,40 dólares digitales");
    expect(document.body.textContent).toContain("Envío de los premios: 1,50 dólares digitales");
    expect(document.body.textContent).toContain("Total a poner: 130,90 dólares digitales");
    expect(texto(".ccp-resumen-modo")).toBe(
      "Se anotan hasta 150 personas, con Google. Después del sorteo le mandás el premio a cada persona que gana.",
    );
    expect(botones()).toEqual(["ccp-activar", "ccp-descargar"]);
  });

  it("con 300 el servicio suma el grande", () => {
    crear({ modo: CON_DOLARES, evento: SEGUNDO });
    hastaElPaso3();
    clic("ccp-aforo-300");
    delPaso3AlFinal();
    expect(document.body.textContent).toContain("Servicio de Tinkazo: 14,40 dólares digitales");
  });

  it("el premio en mano no pide tamaño: su cobro está apagado", () => {
    crear({ modo: EN_MANO, evento: SEGUNDO });
    hastaElPaso3();
    expect(existe("#ccp-aforo")).toBe(false);
    delPaso3AlFinal();
    expect(botones()).toEqual(["ccp-mandar", "ccp-descargar"]);
  });

  it("una campaña de cuentas no pide tamaño", () => {
    crear({ modo: DE_CUENTAS, evento: SEGUNDO });
    hastaElPaso3();
    expect(existe("#ccp-aforo")).toBe(false);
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
    crear({ modo: EN_MANO, evento: PRIMERO });
    hastaElPaso3();
    clic("ccp-aforo-150");
    delPaso3AlFinal();
    expect(document.body.textContent).toContain("Servicio de Tinkazo: 7 dólares digitales");
    await vi.waitFor(() => expect(renglones()).toEqual(["unos Bs 84"]));
    expect(document.querySelectorAll(".tm-abrir")).toHaveLength(1);
  });

  it("con premios en dólares, solo al lado del total", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    crear({ modo: CON_DOLARES, evento: SEGUNDO });
    hastaElPaso3();
    clic("ccp-aforo-150");
    delPaso3AlFinal();
    expect(document.body.textContent).toContain("Total a poner: 130,90 dólares digitales");
    // 130,90 por 12 son 1.570,80.
    await vi.waitFor(() => expect(renglones()).toEqual(["unos Bs 1.600"]));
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
