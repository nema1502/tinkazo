// @vitest-environment jsdom
/** La página para armar campañas por dentro: los seis pasos, la vista, el guardado y la descarga, con todo inyectado. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comisionDelArmado } from "./costo";
import { validarCampanaParaFirmar } from "../../sala/validar-campana";
import { network } from "../../stellar/config";
import { TEXTOS_CAMPANA } from "../textos";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import type { MensajeDeVista } from "../vista-protocolo";
import { armarCampana } from "./armar";
import { basesAutomaticas } from "./bases";
import { CLAVE_DE_GUARDADO, MAXIMO_DEL_NOMBRE, formularioInicial, leerGuardado, type FormularioDeCampana } from "./estado";
import { instanteDe } from "./horas";
import { BORDE_DEL_MARCO, DIRECCION_DE_TUS_CAMPANAS, SOMBRA_DEL_MARCO, accionesDelFinal, escalaDeLaCaja, escalaDelCelular, montarCreador, pestanaDelPaso, type Creador, type DepsDelCreador } from "./panel";
import { DIRECCION_DE_LA_CAMPANA } from "../../ui/campana-pendiente";

const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const LA_PAZ = "America/La_Paz";
const h = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));

const palabra = (idioma: "es" | "en", clave: string): string =>
  TEXTOS_CREAR_CAMPANA[idioma][clave] ?? TEXTOS_CAMPANA[idioma][clave] ?? (clave === "navMas" ? "Más" : clave);

interface Mundo {
  raiz: HTMLElement;
  creador: Creador;
  deps: DepsDelCreador;
  bajadas: Array<{ nombre: string; texto: string }>;
  mensajes: MensajeDeVista[];
  compartidos: File[];
}

let montados: Creador[] = [];

function crear(cambios: Partial<DepsDelCreador> = {}): Mundo {
  document.body.innerHTML = '<span id="cmp-ejemplo" hidden></span><main id="ccp"></main>';
  const raiz = document.querySelector<HTMLElement>("#ccp") as HTMLElement;
  const bajadas: Mundo["bajadas"] = [];
  const compartidos: File[] = [];
  const deps: DepsDelCreador = {
    tx: (clave) => palabra(h.lang, clave),
    dic: (idioma, clave) => palabra(idioma, clave),
    idioma: () => h.lang,
    ahora: () => AHORA,
    zona: LA_PAZ,
    almacen: localStorage,
    demo: false,
    sufijo: () => "k3f9",
    achicar: vi.fn(async () => ({ tipo: "image/png" as const, datos: "AAAA" })),
    leerArchivo: async (archivo) => (archivo as File & { contenido: string }).contenido,
    validar: async (texto, ahora) => validarCampanaParaFirmar(texto, ahora),
    descargar: (nombre, texto) => bajadas.push({ nombre, texto }),
    compartir: null,
    costo: () => null,
    origen: location.origin,
    tema: null,
    cuadro: (f) => f(),
    esperar: (f, ms) => {
      const temporizador = window.setTimeout(f, ms);
      return () => window.clearTimeout(temporizador);
    },
    escala: () => () => undefined,
    ...cambios,
  };
  const creador = montarCreador(raiz, deps);
  montados.push(creador);
  const mensajes: MensajeDeVista[] = [];
  const marco = document.querySelector<HTMLIFrameElement>("#ccp-vista");
  if (marco?.contentWindow) {
    vi.spyOn(marco.contentWindow, "postMessage").mockImplementation((mensaje: unknown) => {
      mensajes.push(mensaje as MensajeDeVista);
    });
  }
  return { raiz, creador, deps, bajadas, mensajes, compartidos };
}

const q = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector<T>(selector) as T;
const existe = (selector: string): boolean => document.querySelector(selector) !== null;
const clic = (id: string): void => q(`#${id}`).click();
const texto = (selector: string): string => q(selector).textContent ?? "";

function escribir(id: string, valor: string): void {
  const campo = q<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  campo.value = valor;
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}

function cambiarValor(id: string, valor: string): void {
  const campo = q<HTMLInputElement>(`#${id}`);
  campo.value = valor;
  campo.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Elige un archivo en un campo de archivos, con su texto a mano para que la prueba no dependa de Blob.text. */
function elegirArchivo(id: string, contenido: string, nombre = "campana.json", tipo = "application/json"): void {
  const campo = q<HTMLInputElement>(`#${id}`);
  const archivo = Object.assign(new File([contenido], nombre, { type: tipo }), { contenido });
  Object.defineProperty(campo, "files", { value: [archivo], configurable: true });
  campo.dispatchEvent(new Event("change", { bubbles: true }));
}

/** La vista avisa que está lista y recibe el estado de ahora, como en el navegador. */
function listo(): void {
  const marco = q<HTMLIFrameElement>("#ccp-vista");
  window.dispatchEvent(new MessageEvent("message", { data: { t: "tinkazo:vista-lista" }, origin: location.origin, source: marco.contentWindow }));
}

async function asentar(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

const titulo = (): string => texto("#ccp-titulo");
const linea = (): string => texto(".ccp-lineas");

/** Llena los cinco pasos y deja la página en el sexto. */
function llenarHastaElFinal(): void {
  escribir("ccp-nombre", "Alcancía Andina");
  clic("ccp-seguir");
  clic("ccp-monto-40");
  clic("ccp-ganan-mas");
  clic("ccp-ganan-mas");
  clic("ccp-seguir");
  clic("ccp-manana");
  escribir("ccp-lugar", "Hackathon");
  clic("ccp-seguir");
  clic("ccp-seguir");
  clic("ccp-seguir");
}

/** Un formulario completo, como lo guarda esta página, para que arranque en el paso que se pida. */
function guardado(cambio: Partial<FormularioDeCampana> = {}): FormularioDeCampana {
  return {
    ...formularioInicial(LA_PAZ, "k3f9"),
    nombre: "Alcancía Andina",
    monto: 40,
    ganan: 3,
    fecha: "2026-11-21",
    lugar: "Hackathon",
    paso: 6,
    visitado: 6,
    ...cambio,
  };
}

function sembrar(f: FormularioDeCampana): void {
  localStorage.setItem(CLAVE_DE_GUARDADO, JSON.stringify(f));
}

function archivoDe(f: FormularioDeCampana): Record<string, unknown> {
  const dic = (idioma: "es" | "en", clave: string): string => palabra(idioma, clave);
  const bases = basesAutomaticas(
    {
      marca: f.nombre,
      ganan: f.ganan,
      monto: f.monto ?? 40,
      sorteoMs: instanteDe(f.fecha, f.sorteo, f.zona) ?? 0,
      zona: f.zona,
      conRedes: f.pasos.length > 0,
      costo: { es: null, en: null },
    },
    dic,
  );
  return armarCampana(f, { bases });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  localStorage.clear();
  h.lang = "es";
});
afterEach(() => {
  for (const c of montados) c.desmontar();
  montados = [];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("los pasos", () => {
  it("cada paso tiene un solo botón principal", () => {
    crear();
    llenarHastaElFinal();
    for (const n of [1, 2, 3, 4, 5, 6]) {
      clic(`ccp-ir-${n}`);
      expect(document.querySelectorAll(".primary"), `paso ${n}`).toHaveLength(1);
      expect(document.querySelector(".ccp-paso-de")?.textContent).toBe(`${n} de 6`);
    }
  });

  it("empieza en el paso 1 con su título y sin nada elegido", () => {
    crear();
    expect(titulo()).toBe("Tu marca");
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("");
  });

  it("seguir con algo que falta dice qué falta en una línea y no avanza", () => {
    crear();
    clic("ccp-seguir");
    expect(linea()).toBe("Escribí el nombre de tu marca.");
    expect(titulo()).toBe("Tu marca");
    expect(document.activeElement?.id).toBe("ccp-nombre");
  });

  it("los pasos visitados se pueden tocar y los otros no", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    expect(q<HTMLButtonElement>("#ccp-ir-1").disabled).toBe(false);
    expect(q<HTMLButtonElement>("#ccp-ir-2").disabled).toBe(false);
    expect(q<HTMLButtonElement>("#ccp-ir-3").disabled).toBe(true);
    expect(q("#ccp-ir-2").getAttribute("aria-current")).toBe("step");
    clic("ccp-ir-1");
    expect(titulo()).toBe("Tu marca");
  });

  it("el paso 2 tiene un solo premio, de 5 a 200 con botones, y el resumen en grande", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    clic("ccp-monto-5");
    expect(texto("#ccp-premio")).toBe("5 dólares digitales");
    clic("ccp-monto-200");
    expect(texto("#ccp-premio")).toBe("200 dólares digitales");
    clic("ccp-ganan-mas");
    clic("ccp-monto-40");
    expect(texto("#ccp-premio")).toBe("2 premios de 40 dólares digitales");
    expect(texto(".ccp-total")).toBe("En total 80 dólares digitales (2 por 40)");
  });

  it("otro monto arranca en el último elegido y sube con saltos que crecen", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    clic("ccp-monto-200");
    clic("ccp-otro");
    expect(texto("#ccp-otro-numero")).toBe("200");
    for (let i = 0; i < 6; i += 1) clic("ccp-otro-mas");
    expect(texto("#ccp-premio")).toBe("500 dólares digitales");
  });

  it("en el borde el contador apaga el botón que ya no mueve nada", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    const boton = (id: string): HTMLButtonElement => q(`#${id}`) as HTMLButtonElement;
    expect(boton("ccp-ganan-menos").disabled).toBe(true);
    expect(boton("ccp-ganan-mas").disabled).toBe(false);
    clic("ccp-monto-5");
    clic("ccp-otro");
    expect(texto("#ccp-otro-numero")).toBe("5");
    expect(boton("ccp-otro-menos").disabled).toBe(true);
    expect(boton("ccp-otro-mas").disabled).toBe(false);
    for (let i = 0; i < 40; i += 1) clic("ccp-otro-mas");
    expect(texto("#ccp-otro-numero")).toBe("1000");
    expect(boton("ccp-otro-mas").disabled).toBe(true);
    expect(boton("ccp-otro-menos").disabled).toBe(false);
  });

  it("sin monto el resumen va de muestra y seguir pide elegirlo", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    expect(q("#ccp-premio").classList.contains("ccp-muestra")).toBe(true);
    // Nada elegido: ningún monto a la vista, ni de muestra.
    expect(q("#ccp-premio").textContent).toBe("");
    expect(q(".ccp-cuerpo").textContent).not.toMatch(/\d+ dólares digitales/u);
    clic("ccp-seguir");
    expect(linea()).toBe("Elegí cuánto se lleva cada persona.");
  });

  it("el paso 3 muestra siempre la zona de las horas", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    clic("ccp-monto-40");
    clic("ccp-seguir");
    expect(document.body.textContent).toContain("Horas de La Paz");
  });

  it("elegir hoy con la hora de abrir ya pasada la pone sola y lo avisa sin error", () => {
    crear();
    sembrar(guardado({ paso: 3, fecha: "" }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    clic("ccp-hoy");
    expect(q<HTMLInputElement>("#ccp-abre").value).toBe("11:05");
    expect(q<HTMLInputElement>("#ccp-cierra").value).toBe("19:05");
    expect(linea()).toBe("La hora de abrir ya pasó. Ahora es de 11:05 a 19:05, con el sorteo a las 19:35.");
    expect(existe(".ccp-lineas .ccp-error")).toBe(false);
    expect(q(".ccp-lineas").getAttribute("aria-live")).toBe("polite");
  });

  it("un sorteo que cruza la medianoche se puede cargar y marca +1 día", () => {
    crear();
    sembrar(guardado({ paso: 3, fecha: "2026-11-21" }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    cambiarValor("ccp-abre", "22:00");
    cambiarValor("ccp-cierra", "01:00");
    cambiarValor("ccp-sorteo", "01:30");
    expect(document.querySelectorAll(".ccp-mas-un-dia")).toHaveLength(2);
    clic("ccp-seguir");
    expect(titulo()).toBe("Tus redes");
  });

  it("un cierre escrito antes de abrir dice que va después de abrir, debajo de las horas, y no pone +1 día en ningún campo", () => {
    crear();
    sembrar(guardado({ paso: 3, fecha: "2026-11-21", abre: "20:00", cierra: "18:00", sorteo: "18:30" }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    clic("ccp-seguir");
    expect(titulo()).toBe("Cuándo");
    expect(texto(".ccp-error-hora")).toBe("Corregí hasta qué hora: tiene que ser después de abrir.");
    expect(q(".ccp-error-hora").getAttribute("role")).toBe("alert");
    expect(linea()).toBe("");
    expect(q("#ccp-cierra").getAttribute("aria-invalid")).toBe("true");
    expect(q("#ccp-cierra").parentElement?.querySelector(".ccp-mas-un-dia")).toBeNull();
    expect(q("#ccp-sorteo").parentElement?.querySelector(".ccp-mas-un-dia")).toBeNull();
  });

  describe("elegir Hoy tarde", () => {
    const tarde = (hora: string, cambio: Partial<FormularioDeCampana> = {}): string => {
      const ahora = instanteDe("2026-11-18", hora, LA_PAZ) as number;
      vi.setSystemTime(ahora);
      crear({ ahora: () => ahora });
      sembrar(guardado({ paso: 3, fecha: "2026-11-21", ...cambio }));
      montados[0]?.desmontar();
      montados = [];
      crear({ ahora: () => ahora });
      clic("ccp-hoy");
      return texto(".ccp-zona");
    };
    const horas = (): string[] => ["abre", "cierra", "sorteo"].map((c) => q<HTMLInputElement>(`#ccp-${c}`).value);

    it("a las 17:45 el sorteo queda hoy, sin +1 día, y Mañana vuelve a las horas de siempre", () => {
      expect(tarde("17:45")).toBe("Horas de La Paz");
      expect(horas()).toEqual(["17:50", "23:00", "23:30"]);
      expect(existe(".ccp-mas-un-dia")).toBe(false);
      // También cambiaron la de cerrar y la del sorteo, y se dicen.
      expect(linea()).toBe("La hora de abrir ya pasó. Ahora es de 17:50 a 23:00, con el sorteo a las 23:30.");
      clic("ccp-manana");
      expect(horas()).toEqual(["10:00", "18:00", "18:30"]);
      expect(linea()).toBe("");
    });

    it("si el sorteo queda a la misma hora y la de cerrar cambia, también se dice", () => {
      tarde("17:45", { abre: "09:00", cierra: "17:00", sorteo: "23:30" });
      expect(horas()[2]).toBe("23:30");
      expect(horas()[1]).not.toBe("17:00");
      expect(linea()).toBe(`La hora de abrir ya pasó. Ahora es de ${horas()[0]} a ${horas()[1]}, con el sorteo a las 23:30.`);
    });

    it("con el cierre y el sorteo escritos a mano sin pasar, cambia y nombra solo la hora de abrir", () => {
      tarde("16:42", { abre: "14:00", cierra: "20:00", sorteo: "20:30" });
      expect(horas()).toEqual(["16:45", "20:00", "20:30"]);
      expect(linea()).toBe("La hora de abrir ya pasó. La pusimos a las 16:45.");
    });

    it("a las 23:20 dice que no alcanza y manda a Mañana, que queda a un toque", () => {
      expect(tarde("23:20")).toBe("Hoy ya no hay tiempo. Tocá Mañana.");
      expect(q(".ccp-zona").getAttribute("role")).toBe("alert");
      expect(q("#ccp-hoy").getAttribute("aria-pressed")).toBe("true");
      clic("ccp-seguir");
      expect(titulo()).toBe("Cuándo");
      expect(texto(".ccp-error-hora")).toBe("Hoy ya no hay tiempo. Tocá Mañana.");
      expect(texto(".ccp-zona")).toBe("Horas de La Paz");
      clic("ccp-manana");
      expect(existe(".ccp-error-hora")).toBe(false);
      expect(texto(".ccp-zona")).toBe("Horas de La Paz");
      clic("ccp-seguir");
      expect(titulo()).toBe("Tus redes");
    });

    it("con una noche escrita a mano, el resumen dice de qué día es el sorteo, y el renglón de las horas queda como siempre", () => {
      expect(tarde("17:45", { abre: "22:00", cierra: "01:00", sorteo: "01:30" })).toBe("Horas de La Paz");
      for (let i = 0; i < 3; i++) clic("ccp-seguir");
      expect(q("#ccp-titulo").closest("main, body")?.textContent).toContain("18 de noviembre, de 22:00 a 01:00. Sorteo el 19 de noviembre a las 01:30.");
    });
  });

  it("el error de hora se va en cuanto se cambia una hora", () => {
    crear();
    sembrar(guardado({ paso: 3, fecha: "2026-11-21", abre: "20:00", cierra: "18:00", sorteo: "18:30" }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    clic("ccp-seguir");
    cambiarValor("ccp-cierra", "23:00");
    expect(existe(".ccp-error-hora")).toBe(false);
    expect(q("#ccp-cierra").getAttribute("aria-invalid")).toBeNull();
  });

  it("las redes que ya tienen su pedido se marcan apretadas y la fila nueva recibe el foco y se lleva a la vista", () => {
    const llevadas: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element): void {
      llevadas.push(this);
    };
    crear();
    sembrar(guardado({ paso: 4 }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    expect(q("#ccp-sumar-instagram").getAttribute("aria-pressed")).toBe("false");
    clic("ccp-sumar-instagram");
    expect(q("#ccp-sumar-instagram").getAttribute("aria-pressed")).toBe("true");
    expect(q("#ccp-sumar-tiktok").getAttribute("aria-pressed")).toBe("false");
    expect(document.activeElement?.id).toBe("ccp-pedido-0");
    expect(llevadas.some((e) => e.tagName === "LI")).toBe(true);
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("el mensaje de un enlace malo se lleva a la vista", () => {
    const llevadas: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element): void {
      llevadas.push(this);
    };
    crear();
    sembrar(guardado({ paso: 4 }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    clic("ccp-sumar-instagram");
    escribir("ccp-pedido-0", "https://www.tiktok.com/@alcancia");
    llevadas.length = 0;
    q("#ccp-pedido-0").dispatchEvent(new Event("blur"));
    expect(llevadas.map((e) => e.textContent)).toContain("Este enlace no es de Instagram.");
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("Términos está en el menú de arriba, porque el pie de la página no se muestra", () => {
    crear();
    expect(q<HTMLAnchorElement>("#ccp-terminos").getAttribute("href")).toBe("/terminos.html");
  });

  it("el paso 4 pide el enlace o quitar la fila y dice si el enlace es de otra red", () => {
    crear();
    sembrar(guardado({ paso: 4 }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    clic("ccp-sumar-instagram");
    clic("ccp-seguir");
    expect(linea()).toBe("Pegá el enlace o quitá esta fila.");
    escribir("ccp-pedido-0", "https://www.tiktok.com/@alcancia");
    q("#ccp-pedido-0").dispatchEvent(new Event("blur"));
    expect(texto(".ccp-fila-aviso")).toBe("Este enlace no es de Instagram.");
    escribir("ccp-pedido-0", "@alcancia");
    expect(q<HTMLAnchorElement>(".ccp-probar").href).toBe("https://www.instagram.com/alcancia");
  });

  it("un pedido escrito en un solo idioma deja seguir", () => {
    crear();
    sembrar(guardado({ paso: 4 }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    clic("ccp-sumar-texto");
    escribir("ccp-pedido-0", "Subir una foto");
    clic("ccp-seguir");
    expect(titulo()).toBe("Las bases");
    expect(montados[0]?.formulario().pasos[0]?.texto).toEqual({ es: "Subir una foto", en: "Subir una foto" });
  });

  it("al entrar al paso 5 las bases ya están abiertas, sin otro toque, y se pasan de idioma con las pestañas", () => {
    crear();
    sembrar(guardado({ paso: 5 }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    expect(titulo()).toBe("Las bases");
    expect(existe("#ccp-leer-bases")).toBe(false);
    expect(q<HTMLTextAreaElement>("#ccp-bases").value).toContain("Participar es gratis");
    clic("ccp-bases-en");
    expect(q<HTMLTextAreaElement>("#ccp-bases").value).toContain("Taking part is free");
  });

  it("cambiar el premio después de editar las bases lo dice y deja elegir", () => {
    crear();
    sembrar(guardado({ paso: 5 }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    escribir("ccp-bases", "Mis bases");
    clic("ccp-ir-2");
    clic("ccp-ganan-mas");
    clic("ccp-ir-5");
    expect(existe("#ccp-rehacer")).toBe(true);
    clic("ccp-seguir");
    expect(linea()).toBe("Cambiaste datos de antes y las bases no.");
    clic("ccp-rehacer");
    expect(existe("#ccp-rehacer")).toBe(false);
  });

  it("el logo que no se puede achicar lo dice en una línea", async () => {
    crear({ achicar: vi.fn(async () => null) });
    elegirArchivo("ccp-logo-archivo", "x", "logo.png", "image/png");
    await asentar();
    expect(texto(".ccp-logo-estado")).toBe("No pudimos achicar esta imagen. Probá con otra.");
  });

  it("un logo que se achica se ve sobre dos fondos y Con fondo blanco lo vuelve a dibujar sobre blanco", async () => {
    const achicar = vi.fn(async () => ({ tipo: "image/png" as const, datos: "AAAA" }));
    crear({ achicar, logoClaro: async () => false });
    elegirArchivo("ccp-logo-archivo", "x", "logo.png", "image/png");
    await asentar();
    expect(document.querySelectorAll(".ccp-logo-miniatura")).toHaveLength(2);
    clic("ccp-logo-blanco");
    await asentar();
    expect(achicar).toHaveBeenLastCalledWith(expect.anything(), { blanco: true });
    expect(q("#ccp-logo-blanco").getAttribute("aria-pressed")).toBe("true");
    clic("ccp-logo-quitar");
    expect(existe(".ccp-logo-miniatura")).toBe(false);
  });
});

describe("la vista en vivo", () => {
  it("escribir el nombre manda a la vista una campaña con ese nombre", () => {
    const m = crear();
    escribir("ccp-nombre", "Nora Café");
    const ultimo = m.mensajes[m.mensajes.length - 1];
    expect((ultimo?.campana.empresa as { nombre: string }).nombre).toBe("Nora Café");
    expect(ultimo?.muestras.nombre).toBe(false);
    expect(ultimo?.idioma).toBe("es");
  });

  it("con datos que faltan manda los de muestra", () => {
    const m = crear();
    listo();
    const primero = m.mensajes[m.mensajes.length - 1];
    expect(primero?.muestras).toEqual({ nombre: true, premio: true, lugar: true, horas: true });
    expect((primero?.campana.empresa as { nombre: string }).nombre).toBe("Tu marca");
  });

  it("cuando la vista avisa que está lista le manda el estado de ahora", () => {
    const m = crear();
    const marco = q<HTMLIFrameElement>("#ccp-vista");
    m.mensajes.length = 0;
    window.dispatchEvent(new MessageEvent("message", { data: { t: "tinkazo:vista-lista" }, origin: location.origin, source: marco.contentWindow }));
    expect(m.mensajes).toHaveLength(1);
    m.mensajes.length = 0;
    window.dispatchEvent(new MessageEvent("message", { data: { t: "tinkazo:vista-lista" }, origin: location.origin, source: window }));
    expect(m.mensajes).toHaveLength(0);
  });

  it("elegir otra pestaña manda la pantalla de esa pestaña y festeja solo al tocar Ganó", () => {
    const m = crear();
    clic("ccp-tab-adentro");
    expect(m.mensajes[m.mensajes.length - 1]).toMatchObject({ pantalla: "adentro", festejar: false });
    clic("ccp-tab-ganaste");
    expect(m.mensajes[m.mensajes.length - 1]).toMatchObject({ pantalla: "ganaste", festejar: true });
    escribir("ccp-nombre", "Nora Café");
    expect(m.mensajes[m.mensajes.length - 1]).toMatchObject({ pantalla: "ganaste", festejar: false });
  });

  it("al entrar al paso 4 el mensaje a la vista lleva la pantalla hola", () => {
    const m = crear();
    sembrar(guardado({ paso: 3 }));
    montados[0]?.desmontar();
    montados = [];
    const n = crear();
    clic("ccp-seguir");
    expect(titulo()).toBe("Tus redes");
    expect(n.mensajes[n.mensajes.length - 1]?.pantalla).toBe("hola");
    expect(m.mensajes).toHaveLength(0);
  });

  it("una pestaña elegida a mano queda hasta cambiar de paso", () => {
    crear();
    sembrar(guardado({ paso: 4 }));
    montados[0]?.desmontar();
    montados = [];
    const n = crear();
    clic("ccp-tab-adentro");
    clic("ccp-sumar-instagram");
    expect(n.mensajes[n.mensajes.length - 1]?.pantalla).toBe("adentro");
    clic("ccp-quitar-0");
    expect(n.mensajes[n.mensajes.length - 1]?.pantalla).toBe("adentro");
    clic("ccp-seguir");
    expect(n.mensajes[n.mensajes.length - 1]?.pantalla).toBe("previa");
    clic("ccp-ir-4");
    expect(n.mensajes[n.mensajes.length - 1]?.pantalla).toBe("hola");
  });

  it("en el paso 5 la vista abre sola el plegado de reglas", () => {
    crear();
    sembrar(guardado({ paso: 5 }));
    montados[0]?.desmontar();
    montados = [];
    const n = crear();
    listo();
    expect(n.mensajes[n.mensajes.length - 1]).toMatchObject({ pantalla: "previa", reglasAbiertas: true });
    clic("ccp-ir-3");
    expect(n.mensajes[n.mensajes.length - 1]?.reglasAbiertas).toBe(false);
  });

  it("en el celular Ver cómo queda abre la vista a pantalla completa y Volver la cierra", () => {
    crear();
    clic("ccp-ver-vista");
    expect(q(".ccp-vista").classList.contains("ccp-vista-abierta")).toBe(true);
    q<HTMLButtonElement>(".ccp-volver").click();
    expect(q(".ccp-vista").classList.contains("ccp-vista-abierta")).toBe(false);
  });

  it("al abrir la vista el foco pasa a Volver a los pasos y la vista es un diálogo", () => {
    crear();
    q<HTMLButtonElement>("#ccp-ver-vista").focus();
    clic("ccp-ver-vista");
    expect(document.activeElement).toBe(q(".ccp-volver"));
    expect(q(".ccp-vista").getAttribute("role")).toBe("dialog");
    expect(q(".ccp-vista").getAttribute("aria-modal")).toBe("true");
    expect(q(".ccp-vista").getAttribute("aria-label")).toBe("Cómo lo ve tu gente");
  });

  it("con la vista abierta la columna de los pasos queda inerte, y al cerrar vuelve a andar", () => {
    crear();
    clic("ccp-ver-vista");
    expect(q(".ccp-col").hasAttribute("inert")).toBe(true);
    q<HTMLButtonElement>(".ccp-volver").click();
    expect(q(".ccp-col").hasAttribute("inert")).toBe(false);
    expect(q(".ccp-vista").hasAttribute("role")).toBe(false);
  });

  it("Escape cierra la vista y el foco vuelve a Ver cómo queda", () => {
    crear();
    clic("ccp-ver-vista");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(q(".ccp-vista").classList.contains("ccp-vista-abierta")).toBe(false);
    expect(document.activeElement).toBe(q("#ccp-ver-vista"));
  });

  it("Escape con la vista cerrada no hace nada", () => {
    crear();
    q<HTMLButtonElement>("#ccp-seguir").focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.activeElement).toBe(q("#ccp-seguir"));
  });

  /** Aprieta Tab (con Mayús o sin ella) desde un control y devuelve el id de a dónde fue el foco, o si la tecla quedó para el navegador. */
  function tab(desde: string, shift: boolean): { foco: string; atrapada: boolean } {
    const control = desde === "volver" ? q<HTMLButtonElement>(".ccp-volver") : q<HTMLButtonElement>(`#${desde}`);
    control.focus();
    const e = new KeyboardEvent("keydown", { key: "Tab", shiftKey: shift, bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    const foco = document.activeElement;
    return { foco: foco === q(".ccp-volver") ? "volver" : (foco?.id ?? ""), atrapada: e.defaultPrevented };
  }

  it("con la vista abierta el espejo del celular no entra con Tab, y al cerrarla vuelve a como estaba", () => {
    crear();
    expect(q("#ccp-vista").hasAttribute("tabindex")).toBe(false);
    clic("ccp-ver-vista");
    expect(q("#ccp-vista").getAttribute("tabindex")).toBe("-1");
    q<HTMLButtonElement>(".ccp-volver").click();
    expect(q("#ccp-vista").hasAttribute("tabindex")).toBe(false);
  });

  it("con la vista abierta Tab desde la elegida, la última a la que llega, vuelve a Volver", () => {
    crear();
    clic("ccp-ver-vista");
    expect(tab("ccp-tab-previa", false)).toEqual({ foco: "volver", atrapada: true });
  });

  it("con la vista abierta Mayús y Tab desde Volver, el primero, va a la pestaña elegida", () => {
    crear();
    clic("ccp-ver-vista");
    expect(tab("volver", true)).toEqual({ foco: "ccp-tab-previa", atrapada: true });
    expect(tab("volver", false)).toEqual({ foco: "ccp-tab-previa", atrapada: true });
  });

  it("con la vista abierta una pestaña con el foco, antes o después de la elegida, cuenta como la elegida y no se escapa", () => {
    crear();
    clic("ccp-ver-vista");
    clic("ccp-tab-adentro");
    // Antes de la elegida (con las flechas el foco puede quedar en una pestaña que no es la elegida).
    for (const desde of ["ccp-tab-previa", "ccp-tab-hola"]) {
      expect(tab(desde, false), `${desde} Tab`).toEqual({ foco: "volver", atrapada: true });
      expect(tab(desde, true), `${desde} Mayús+Tab`).toEqual({ foco: "volver", atrapada: true });
    }
    // La elegida y después de ella.
    for (const desde of ["ccp-tab-adentro", "ccp-tab-ganaste"]) {
      expect(tab(desde, false), `${desde} Tab`).toEqual({ foco: "volver", atrapada: true });
      expect(tab(desde, true), `${desde} Mayús+Tab`).toEqual({ foco: "volver", atrapada: true });
    }
    // Desde Volver, a la elegida, nunca al espejo.
    expect(tab("volver", false).foco).toBe("ccp-tab-adentro");
    expect(document.activeElement).not.toBe(q("#ccp-vista"));
  });

  it("con la vista abierta y el foco fuera de ella, Tab entra a Volver y Mayús y Tab a la elegida", () => {
    crear();
    clic("ccp-ver-vista");
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.focus();
    const e = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(q(".ccp-volver"));
    (document.activeElement as HTMLElement | null)?.blur();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(q("#ccp-tab-previa"));
  });

  /** Una ventana cuya consulta de laptop se puede cambiar a mano, avisando a quien la escucha. */
  function ventanaQueCambia(): { aLaptop: () => void } {
    let laptop = false;
    const oyentes: Array<() => void> = [];
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return laptop;
      },
      addEventListener: (_: string, f: () => void) => oyentes.push(f),
      removeEventListener: (_: string, f: () => void) => oyentes.splice(oyentes.indexOf(f), 1),
    }));
    return {
      aLaptop: () => {
        laptop = true;
        for (const f of [...oyentes]) f();
      },
    };
  }

  it("si con la vista abierta la ventana pasa a laptop, la vista se cierra: la columna deja de ser inerte y Tab no se atrapa", () => {
    const ventana = ventanaQueCambia();
    crear();
    clic("ccp-ver-vista");
    expect(q(".ccp-col").hasAttribute("inert")).toBe(true);
    expect(q("#ccp-vista").getAttribute("tabindex")).toBe("-1");
    ventana.aLaptop();
    expect(q(".ccp-col").hasAttribute("inert")).toBe(false);
    expect(q("#ccp-vista").hasAttribute("tabindex")).toBe(false);
    expect(q(".ccp-vista").classList.contains("ccp-vista-abierta")).toBe(false);
    expect(q(".ccp-vista").hasAttribute("role")).toBe(false);
    q<HTMLButtonElement>("#ccp-seguir").focus();
    const e = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("si la ventana pasa a laptop con el foco en Volver, el foco va a la pestaña elegida y no queda en un botón escondido", () => {
    const ventana = ventanaQueCambia();
    crear();
    clic("ccp-ver-vista");
    expect(document.activeElement).toBe(q(".ccp-volver"));
    ventana.aLaptop();
    expect(document.activeElement).toBe(q('.ccp-pestana[aria-selected="true"]'));
  });

  it("si la ventana pasa a laptop con la vista cerrada no cambia nada", () => {
    const ventana = ventanaQueCambia();
    crear();
    q<HTMLButtonElement>("#ccp-seguir").focus();
    ventana.aLaptop();
    expect(document.activeElement).toBe(q("#ccp-seguir"));
    expect(q(".ccp-col").hasAttribute("inert")).toBe(false);
  });

  it("si el foco se va al espejo (un toque adentro), vuelve a la pestaña elegida en el cuadro siguiente", () => {
    const cuadros: Array<() => void> = [];
    crear({ cuadro: (f) => cuadros.push(f) });
    clic("ccp-ver-vista");
    clic("ccp-tab-hola");
    cuadros.length = 0;
    q<HTMLIFrameElement>("#ccp-vista").focus();
    expect(document.activeElement).toBe(q("#ccp-vista"));
    window.dispatchEvent(new Event("blur"));
    // Todavía no: vuelve en el cuadro siguiente.
    expect(document.activeElement).toBe(q("#ccp-vista"));
    for (const f of cuadros.splice(0)) f();
    expect(document.activeElement).toBe(q("#ccp-tab-hola"));
    // Y la trampa vuelve a oír las teclas: Tab desde ahí va a Volver y no sale de la vista.
    const e = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    expect(document.activeElement).toBe(q(".ccp-volver"));
  });

  it("el espejo sigue recibiendo toques: no tiene inert ni pointer-events none para que se pueda desplazar con el dedo", () => {
    crear();
    clic("ccp-ver-vista");
    expect(q("#ccp-vista").hasAttribute("inert")).toBe(false);
    expect(q("#ccp-vista").style.pointerEvents).not.toBe("none");
  });

  it("el foco en el espejo no se mueve con la vista cerrada ni si la ventana pierde el foco por otra cosa", () => {
    const cuadros: Array<() => void> = [];
    crear({ cuadro: (f) => cuadros.push(f) });
    q<HTMLButtonElement>("#ccp-seguir").focus();
    window.dispatchEvent(new Event("blur"));
    expect(cuadros).toHaveLength(0);
    clic("ccp-ver-vista");
    cuadros.length = 0;
    q<HTMLButtonElement>(".ccp-volver").focus();
    window.dispatchEvent(new Event("blur"));
    expect(cuadros).toHaveLength(0);
    expect(document.activeElement).toBe(q(".ccp-volver"));
  });

  it("con la vista cerrada Tab no se atrapa", () => {
    crear();
    q<HTMLButtonElement>("#ccp-seguir").focus();
    const e = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("tocar una pestaña de la vista deja el foco en esa pestaña", () => {
    crear();
    clic("ccp-ver-vista");
    q<HTMLButtonElement>("#ccp-tab-ganaste").focus();
    clic("ccp-tab-ganaste");
    expect(document.activeElement?.id).toBe("ccp-tab-ganaste");
  });

  it("las cuatro pestañas tienen su nombre y la de ahora está elegida", () => {
    crear();
    expect([...document.querySelectorAll(".ccp-pestana")].map((b) => b.textContent)).toEqual(["Al escanear", "Los pedidos", "Ya anotada", "Ganó"]);
    expect(q("#ccp-tab-previa").getAttribute("aria-selected")).toBe("true");
  });

  it("las pestañas son un patrón de pestañas accesible que controla el panel del celular", () => {
    crear();
    expect(q(".ccp-pestanas").getAttribute("role")).toBe("tablist");
    expect(q(".ccp-pestanas").getAttribute("aria-label")).toBe("Cómo lo ve tu gente");
    for (const pantalla of ["previa", "hola", "adentro", "ganaste"]) {
      const tab = q(`#ccp-tab-${pantalla}`);
      expect(tab.getAttribute("role"), pantalla).toBe("tab");
      expect(tab.getAttribute("aria-controls"), pantalla).toBe("ccp-panel");
    }
    const panel = q("#ccp-panel");
    expect(panel.getAttribute("role")).toBe("tabpanel");
    expect(panel.getAttribute("aria-labelledby")).toBe("ccp-tab-previa");
  });

  /** Simula la consulta de laptop del CSS: con ella las pestañas son una columna, sin ella una fila. */
  function conVentana(laptop: boolean): void {
    vi.stubGlobal("matchMedia", (consulta: string) => ({
      matches: laptop,
      media: consulta,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  }
  const tecla = (id: string, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    q(`#${id}`).dispatchEvent(e);
    return e;
  };

  it("solo la pestaña elegida entra con Tab: las otras tienen tabindex -1", () => {
    crear();
    const indices = () => ["previa", "hola", "adentro", "ganaste"].map((p) => q(`#ccp-tab-${p}`).getAttribute("tabindex"));
    expect(indices()).toEqual(["0", "-1", "-1", "-1"]);
    clic("ccp-tab-adentro");
    expect(indices()).toEqual(["-1", "-1", "0", "-1"]);
  });

  it("la orientación de las pestañas sigue la consulta del CSS: vertical en laptop, horizontal en el celular", () => {
    conVentana(true);
    crear();
    expect(q(".ccp-pestanas").getAttribute("aria-orientation")).toBe("vertical");
    conVentana(false);
    crear();
    expect(q(".ccp-pestanas").getAttribute("aria-orientation")).toBe("horizontal");
  });

  it("la orientación se actualiza cuando la consulta cambia", () => {
    let alCambiar: () => void = () => undefined;
    let laptop = false;
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return laptop;
      },
      addEventListener: (_: string, f: () => void) => {
        alCambiar = f;
      },
      removeEventListener: () => undefined,
    }));
    crear();
    expect(q(".ccp-pestanas").getAttribute("aria-orientation")).toBe("horizontal");
    laptop = true;
    alCambiar();
    expect(q(".ccp-pestanas").getAttribute("aria-orientation")).toBe("vertical");
  });

  it("en laptop, Arriba y Abajo mueven el foco entre las pestañas y vuelven a empezar en el borde", () => {
    conVentana(true);
    crear();
    q<HTMLButtonElement>("#ccp-tab-previa").focus();
    expect(tecla("ccp-tab-previa", "ArrowDown").defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("ccp-tab-hola");
    q<HTMLButtonElement>("#ccp-tab-ganaste").focus();
    tecla("ccp-tab-ganaste", "ArrowDown");
    expect(document.activeElement?.id).toBe("ccp-tab-previa");
    tecla("ccp-tab-previa", "ArrowUp");
    expect(document.activeElement?.id).toBe("ccp-tab-ganaste");
  });

  it("en el celular, Izquierda y Derecha mueven el foco, y Arriba y Abajo no se atrapan", () => {
    conVentana(false);
    crear();
    q<HTMLButtonElement>("#ccp-tab-previa").focus();
    expect(tecla("ccp-tab-previa", "ArrowRight").defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("ccp-tab-hola");
    tecla("ccp-tab-hola", "ArrowLeft");
    tecla("ccp-tab-previa", "ArrowLeft");
    expect(document.activeElement?.id).toBe("ccp-tab-ganaste");
    expect(tecla("ccp-tab-ganaste", "ArrowDown").defaultPrevented).toBe(false);
    expect(document.activeElement?.id).toBe("ccp-tab-ganaste");
  });

  it("en laptop, Izquierda y Derecha no se atrapan: la página puede desplazarse", () => {
    conVentana(true);
    crear();
    q<HTMLButtonElement>("#ccp-tab-previa").focus();
    expect(tecla("ccp-tab-previa", "ArrowRight").defaultPrevented).toBe(false);
    expect(document.activeElement?.id).toBe("ccp-tab-previa");
  });

  it("Inicio y Fin van a la primera y a la última pestaña", () => {
    conVentana(true);
    crear();
    q<HTMLButtonElement>("#ccp-tab-hola").focus();
    expect(tecla("ccp-tab-hola", "End").defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("ccp-tab-ganaste");
    tecla("ccp-tab-ganaste", "Home");
    expect(document.activeElement?.id).toBe("ccp-tab-previa");
  });

  it("las teclas que no son del patrón, y las flechas con Alt, Ctrl o Mayús, no se atrapan", () => {
    conVentana(true);
    crear();
    q<HTMLButtonElement>("#ccp-tab-previa").focus();
    for (const key of ["PageDown", "Tab", "a", " ", "Enter"]) expect(tecla("ccp-tab-previa", key).defaultPrevented, key).toBe(false);
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
      expect(tecla("ccp-tab-previa", "ArrowDown", init).defaultPrevented).toBe(false);
    }
    expect(document.activeElement?.id).toBe("ccp-tab-previa");
  });

  it("recorrer con flechas solo mueve el foco: no elige, no festeja y no le manda nada a la vista", () => {
    conVentana(true);
    const m = crear();
    q<HTMLButtonElement>("#ccp-tab-previa").focus();
    const antes = m.mensajes.length;
    for (const id of ["ccp-tab-previa", "ccp-tab-hola", "ccp-tab-adentro"]) tecla(id, "ArrowDown");
    expect(document.activeElement?.id).toBe("ccp-tab-ganaste");
    expect(q("#ccp-tab-previa").getAttribute("aria-selected")).toBe("true");
    expect(q("#ccp-tab-ganaste").getAttribute("aria-selected")).toBe("false");
    expect(m.mensajes).toHaveLength(antes);
    expect(m.mensajes.some((x) => x.festejar)).toBe(false);
  });

  it("elegir con un clic o con Enter o Espacio (que el botón convierte en clic) cambia la vista y festeja solo en Ganó", () => {
    const m = crear();
    clic("ccp-tab-hola");
    expect(q("#ccp-tab-hola").getAttribute("aria-selected")).toBe("true");
    expect(m.mensajes[m.mensajes.length - 1]).toMatchObject({ pantalla: "hola", festejar: false });
    clic("ccp-tab-ganaste");
    expect(q("#ccp-tab-ganaste").getAttribute("aria-selected")).toBe("true");
    expect(m.mensajes[m.mensajes.length - 1]).toMatchObject({ pantalla: "ganaste", festejar: true });
  });

  it("al montar no le manda nada a la vista: espera a que avise que está lista", () => {
    const m = crear();
    expect(m.mensajes).toHaveLength(0);
  });

  it("el marco recibe la escala que mide la página", () => {
    const medir = vi.fn((_caja: HTMLElement, alCambiar: (e: number) => void) => {
      alCambiar(0.8);
      return () => undefined;
    });
    crear({ escala: medir });
    expect(q(".ccp-caja").style.getPropertyValue("--ccp-escala")).toBe("0.8");
  });
});

describe("guardar lo cargado", () => {
  it("recargar no pierde lo cargado", () => {
    crear();
    escribir("ccp-nombre", "Nora Café");
    vi.advanceTimersByTime(400);
    montados[0]?.desmontar();
    montados = [];
    crear();
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("Nora Café");
  });

  it("con un pagehide dentro de los 300 ms, el texto queda guardado", () => {
    crear();
    escribir("ccp-nombre", "Nora Café");
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toBeNull();
    window.dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toContain("Nora Café");
  });

  it("cuando la pestaña pasa a oculta también se guarda lo pendiente", () => {
    crear();
    escribir("ccp-nombre", "Nora Café");
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toContain("Nora Café");
  });

  it("empezar de nuevo pide un sí y lo borra", () => {
    crear();
    escribir("ccp-nombre", "Nora Café");
    vi.advanceTimersByTime(400);
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).not.toBeNull();
    clic("ccp-empezar");
    expect(texto(".ccp-confirmar")).toContain("¿Borrar todo lo cargado?");
    clic("ccp-si-borrar");
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("");
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toBeNull();
    vi.advanceTimersByTime(400);
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toBeNull();
  });

  it("cancelar no borra nada", () => {
    crear();
    escribir("ccp-nombre", "Nora Café");
    clic("ccp-empezar");
    q<HTMLButtonElement>(".ccp-confirmar button:last-child").click();
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("Nora Café");
  });

  it("con la demostración no se lee ni se escribe nada en el navegador", () => {
    const almacen = { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() } as unknown as Storage;
    crear({ demo: true, almacen });
    expect(titulo()).toBe("Tu marca");
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("Alcancía Andina");
    escribir("ccp-nombre", "Otra marca");
    window.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(1000);
    expect(almacen.getItem).not.toHaveBeenCalled();
    expect(almacen.setItem).not.toHaveBeenCalled();
  });

  it("un almacenamiento que falla no impide usar la página", () => {
    const almacen = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => undefined,
    } as unknown as Storage;
    crear({ almacen });
    escribir("ccp-nombre", "Nora Café");
    window.dispatchEvent(new Event("pagehide"));
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("Nora Café");
  });
});

describe("abrir una campaña", () => {
  it("abrir una campaña que ya tengo la carga en los pasos", async () => {
    crear();
    elegirArchivo("ccp-abrir-archivo", JSON.stringify(archivoDe(guardado())));
    await asentar();
    expect(titulo()).toBe("Tu marca");
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("Alcancía Andina");
    expect(q("#ccp-ir-6").hasAttribute("disabled")).toBe(false);
  });

  it("abrir algo que no es una campaña lo dice en una línea", async () => {
    crear();
    elegirArchivo("ccp-abrir-archivo", "esto no es una campaña");
    await asentar();
    expect(linea()).toBe("Esta no es una campaña de Tinkazo.");
  });

  it("abrir un borrador incompleto lo carga en su paso", async () => {
    crear();
    elegirArchivo("ccp-abrir-archivo", JSON.stringify(guardado({ paso: 2, visitado: 2, monto: null, fecha: "", lugar: "" })), "campana-k3f9.txt", "text/plain");
    await asentar();
    expect(titulo()).toBe("El premio");
    expect(q("#ccp-ir-3").hasAttribute("disabled")).toBe(true);
  });

  it("el campo de archivos acepta json y txt", () => {
    crear();
    expect(q<HTMLInputElement>("#ccp-abrir-archivo").accept).toBe(".json,.txt,application/json,text/plain");
  });

  it("Bajar lo que llevo baja el formulario como texto", () => {
    const m = crear();
    escribir("ccp-nombre", "Nora Café");
    clic("ccp-bajar-borrador");
    expect(m.bajadas[0]?.nombre).toBe("campana-k3f9.txt");
    expect(JSON.parse(m.bajadas[0]?.texto ?? "{}")).toMatchObject({ nombre: "Nora Café", sufijo: "k3f9" });
  });

  it("Tus campañas lleva al panel de quien organiza en el modo oficial, la misma dirección de Activar mi campaña", () => {
    expect(DIRECCION_DE_TUS_CAMPANAS).toBe(DIRECCION_DE_LA_CAMPANA);
    crear();
    const enlace = q<HTMLAnchorElement>("#ccp-tus");
    expect(enlace.getAttribute("href")).toBe("/?campana&red=oficial");
    expect(enlace.textContent).toBe("Tus campañas");
    // Un cuadro con su ícono, al lado de Abrir campaña y de Equipos con cupón: nada subrayado.
    expect(enlace.className).toContain("ccp-cuadro");
    expect(enlace.dataset.ico).toBe("historial");
    // También está en el menú de los tres puntos, con cualquier cosa cargada.
    expect(q<HTMLAnchorElement>("#ccp-tus-mas").getAttribute("href")).toBe("/?campana&red=oficial");
    escribir("ccp-nombre", "Nora Café");
    clic("ccp-seguir");
    clic("ccp-ir-1");
    expect(existe("#ccp-tus")).toBe(false);
    expect(q<HTMLAnchorElement>("#ccp-tus-mas").textContent).toBe("Tus campañas");
  });

  it("Tus campañas lleva el idioma y el tema de la dirección de esta página, como Activar mi campaña", () => {
    crear({ consulta: "?lang=en&theme=light" });
    expect(q<HTMLAnchorElement>("#ccp-tus").getAttribute("href")).toBe("/?campana&red=oficial&lang=en&theme=light");
    expect(q<HTMLAnchorElement>("#ccp-tus-mas").getAttribute("href")).toBe("/?campana&red=oficial&lang=en&theme=light");
    document.body.innerHTML = "";
    crear({ consulta: "?theme=dark" });
    expect(q<HTMLAnchorElement>("#ccp-tus").getAttribute("href")).toBe("/?campana&red=oficial&theme=dark");
    // Lo que no es un idioma ni un tema del sitio no viaja.
    document.body.innerHTML = "";
    crear({ consulta: "?demo=1&lang=fr" });
    expect(q<HTMLAnchorElement>("#ccp-tus").getAttribute("href")).toBe("/?campana&red=oficial");
  });

  it("con la sala que todavía no tiene Tus campañas, los dos enlaces no aparecen, y con la que sí, se suman sin dibujar los pasos", async () => {
    // Una sala sin la función (contesta que no) o que no contestó: ningún enlace que lleve a algo que no existe.
    for (const respuesta of [false, null]) {
      document.body.innerHTML = "";
      crear({ tusDisponible: () => Promise.resolve(respuesta) });
      await asentar();
      expect(existe("#ccp-tus")).toBe(false);
      expect(existe("#ccp-tus-mas")).toBe(false);
    }
    document.body.innerHTML = "";
    let responder: (hay: boolean) => void = () => undefined;
    crear({ tusDisponible: () => new Promise<boolean>((seguir) => (responder = seguir)) });
    expect(existe("#ccp-tus")).toBe(false);
    // Quien está escribiendo no pierde el campo cuando llega la respuesta.
    escribir("ccp-nombre", "Nora");
    const campo = q<HTMLInputElement>("#ccp-nombre");
    responder(true);
    await asentar();
    expect(q<HTMLInputElement>("#ccp-nombre")).toBe(campo);
    expect(q<HTMLAnchorElement>("#ccp-tus-mas").getAttribute("href")).toBe("/?campana&red=oficial");
  });

  it("el enlace del primer paso aparece con la sala que la tiene y con el formulario vacío", async () => {
    crear({ tusDisponible: () => Promise.resolve(true) });
    await asentar();
    expect(q<HTMLAnchorElement>("#ccp-tus").getAttribute("href")).toBe("/?campana&red=oficial");
    expect(document.querySelectorAll("#ccp-tus")).toHaveLength(1);
  });

  it("en inglés el enlace a Tus campañas sale en inglés", () => {
    h.lang = "en";
    crear();
    expect(q<HTMLAnchorElement>("#ccp-tus").textContent).toBe("Your campaigns");
    h.lang = "es";
  });

  it("con el formulario vacío el paso 1 ofrece abrir una campaña, y con algo cargado ya no", () => {
    crear();
    expect(existe("#ccp-ya-tengo")).toBe(true);
    escribir("ccp-nombre", "Nora Café");
    clic("ccp-seguir");
    clic("ccp-ir-1");
    expect(existe("#ccp-ya-tengo")).toBe(false);
  });
});

describe("el último paso", () => {
  it("se llama Mandala a Tinkazo y dice que todavía no está activa", () => {
    crear();
    llenarHastaElFinal();
    expect(titulo()).toBe("Mandala a Tinkazo");
    expect(linea()).toBe("Todavía no está activa. Mandala antes de las 10:00 y te la activamos.");
  });

  it("el resumen no repite la línea de que no está activa: es la única de la barra", () => {
    crear();
    llenarHastaElFinal();
    expect(document.querySelector(".ccp-cuerpo")?.textContent).not.toContain("Todavía no está activa");
    expect(document.querySelectorAll(".ccp-lineas p")).toHaveLength(1);
  });

  it("Mandar y Descargar van en su fila, y Ver cómo queda va dentro del paso y no en la barra", () => {
    crear();
    llenarHastaElFinal();
    const fila = q(".ccp-botones");
    expect([...fila.children].map((b) => b.id)).toEqual(["ccp-mandar", "ccp-descargar"]);
    expect(existe(".ccp-accion #ccp-ver-vista")).toBe(false);
    expect(existe(".ccp-cuerpo #ccp-ver-vista")).toBe(true);
  });

  it("antes del último paso Seguir va primero y Ver cómo queda debajo", () => {
    crear();
    expect([...q(".ccp-botones").children].map((b) => b.id)).toEqual(["ccp-seguir", "ccp-ver-vista"]);
  });

  it("con el cobro el resumen muestra los premios, el servicio de esta campaña y el total a poner", () => {
    crear({ comision: comisionDelArmado({ pb: 200n, minimo: 15_000_000n }) });
    llenarHastaElFinal();
    const premio = [...document.querySelectorAll(".ccp-resumen")][1]?.textContent ?? "";
    expect(premio).toContain("En total 120 dólares digitales (3 por 40)");
    expect(premio).toContain("Servicio de Tinkazo: 2,40 dólares digitales");
    expect(premio).toContain("Total a poner: 122,40 dólares digitales");
  });

  it("sin cobro no hay renglón del servicio ni de total a poner", () => {
    crear();
    llenarHastaElFinal();
    expect(document.body.textContent).not.toContain("Servicio de Tinkazo");
    expect(document.body.textContent).not.toContain("Total a poner");
  });

  it("muestra el resumen en cuatro renglones con el total que pone la empresa", () => {
    crear();
    llenarHastaElFinal();
    const renglones = [...document.querySelectorAll(".ccp-resumen")].map((r) => r.textContent);
    expect(renglones).toHaveLength(4);
    expect(renglones[0]).toBe("Alcancía Andina");
    expect(renglones[1]).toContain("3 premios de 40 dólares digitales");
    expect(renglones[1]).toContain("En total 120 dólares digitales (3 por 40)");
    expect(renglones[3]).toBe("Hackathon. Sin pedidos.");
  });

  it("descargar baja evento.json, mainnet, y su texto pasa el validador", async () => {
    expect(network.name).toBe("testnet");
    const m = crear();
    llenarHastaElFinal();
    clic("ccp-descargar");
    await asentar();
    expect(m.bajadas).toHaveLength(1);
    const bajada = m.bajadas[0];
    expect(bajada?.nombre).toBe("alcancia-andina-k3f9-2026-11-19-1000.json");
    const archivo = JSON.parse(bajada?.texto ?? "{}") as Record<string, unknown>;
    expect(archivo.red).toBe("mainnet");
    expect(validarCampanaParaFirmar(JSON.stringify(archivo), AHORA)).toEqual({ ok: true });
    expect(linea()).toBe("Listo. Mandásela a Tinkazo para que la active.");
    expect(linea()).not.toContain(".json");
  });

  it("con la red lenta, mandarla dice algo enseguida, y si el navegador pide otro toque lo dice en el botón", async () => {
    let llegar = (): void => undefined;
    const tarde = new Promise<void>((r) => (llegar = r));
    let toques = 0;
    let lento = false;
    crear({
      validar: async (texto, ahora) => {
        if (lento) await tarde;
        return validarCampanaParaFirmar(texto, ahora);
      },
      compartir: {
        puede: () => true,
        enviar: async () => {
          toques++;
          if (toques === 1) throw new DOMException("tarde", "NotAllowedError");
          if (toques === 3) throw new DOMException("cerrada", "AbortError");
          return true;
        },
      },
    });
    llenarHastaElFinal();
    lento = true;
    clic("ccp-compartir");
    expect(q("#ccp-compartir").textContent).toBe("Preparando…");
    expect(q("#ccp-compartir").getAttribute("aria-busy")).toBe("true");
    clic("ccp-compartir");
    llegar();
    await asentar();
    expect(toques).toBe(1);
    expect(q("#ccp-compartir").textContent).toBe("Listo, tocá otra vez");
    expect(q("#ccp-compartir").hasAttribute("aria-busy")).toBe(false);
    for (const cuantos of [2, 3]) {
      clic("ccp-compartir");
      await asentar();
      expect(toques).toBe(cuantos);
      expect(q("#ccp-compartir").textContent).toBe("Mandar a Tinkazo");
      expect(document.querySelector(".ccp-error")).toBeNull();
    }
  });

  it("con la hoja de compartir el principal es mandarla, como dice el título, antes y después de bajarla", async () => {
    const compartidos: File[] = [];
    crear({
      compartir: {
        puede: () => true,
        enviar: async (archivo) => {
          compartidos.push(archivo);
          return true;
        },
      },
    });
    llenarHastaElFinal();
    expect(titulo()).toBe("Mandala a Tinkazo");
    expect(texto(".ccp-botones .primary")).toBe("Mandar a Tinkazo");
    expect(q("#ccp-descargar").classList.contains("primary")).toBe(false);
    expect(q("#ccp-compartir").classList.contains("primary")).toBe(true);
    clic("ccp-descargar");
    await asentar();
    expect(q("#ccp-compartir").classList.contains("primary")).toBe(true);
    expect(q("#ccp-descargar").classList.contains("primary")).toBe(false);
    expect(document.querySelectorAll("button.primary")).toHaveLength(1);
    clic("ccp-compartir");
    await asentar();
    expect(compartidos).toHaveLength(1);
    expect(compartidos[0]?.type).toBe("text/plain");
    expect(compartidos[0]?.name).toBe("alcancia-andina-k3f9-2026-11-19-1000.txt");
  });

  it("después de bajar, aunque el navegador sepa compartir, el correo sigue a mano", async () => {
    crear({ compartir: { puede: () => true, enviar: async () => true } });
    llenarHastaElFinal();
    expect(existe("#ccp-correo")).toBe(false);
    clic("ccp-descargar");
    await asentar();
    expect(existe("#ccp-correo")).toBe(true);
    expect([...q(".ccp-botones").children].map((b) => b.id)).toEqual(["ccp-compartir", "ccp-descargar"]);
  });

  it("sin compartir, Mandar a Tinkazo baja la campaña y abre el correo escrito con el mismo toque", async () => {
    const m = crear();
    llenarHastaElFinal();
    const mandar = q<HTMLAnchorElement>("#ccp-mandar");
    expect(mandar.textContent).toBe("Mandar a Tinkazo");
    expect(mandar.classList.contains("primary")).toBe(true);
    expect(existe("#ccp-correo")).toBe(false);
    const toque = new MouseEvent("click", { bubbles: true, cancelable: true });
    // jsdom no abre un correo: alcanza con que nadie frene el toque.
    let frenado = true;
    document.addEventListener("click", (e) => { frenado = e.defaultPrevented; e.preventDefault(); }, { once: true });
    mandar.dispatchEvent(toque);
    await asentar();
    expect(frenado).toBe(false);
    expect(m.bajadas).toHaveLength(1);
    expect(linea()).toBe("Listo. Mandásela a Tinkazo para que la active.");
    const correo = q<HTMLAnchorElement>("#ccp-correo");
    expect(correo.textContent).toBe("O mandala a hola@tinkazo.app");
    expect(correo.getAttribute("href")).toBe(mandar.getAttribute("href"));
    expect(correo.getAttribute("href")).toBe(
      `mailto:hola@tinkazo.app?subject=${encodeURIComponent("Campaña alcancia-andina-k3f9-2026-11-19-1000")}` +
        `&body=${encodeURIComponent("Hola, quiero activar mi campaña. Adjunto la que bajé de la página.")}`,
    );
    expect(existe("#ccp-compartir")).toBe(false);
  });

  it("dice hasta cuándo mandarla, con el evento cerca", () => {
    crear();
    sembrar(guardado({ fecha: "2026-11-19", abre: "10:00", cierra: "18:00", sorteo: "18:30" }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    expect(linea()).toBe("Todavía no está activa. Mandala antes de las 10:00 y te la activamos.");
  });

  it("y lo dice igual con el evento lejos, con la hora de abrir de ese día", () => {
    crear();
    sembrar(guardado({ fecha: "2026-11-25", abre: "09:00", cierra: "17:00", sorteo: "17:30" }));
    montados[0]?.desmontar();
    montados = [];
    crear();
    expect(linea()).toBe("Todavía no está activa. Mandala antes de las 09:00 y te la activamos.");
  });

  it("descargar con algo que falta lleva a ese paso con su línea", async () => {
    crear();
    sembrar(guardado({ lugar: "" }));
    montados[0]?.desmontar();
    montados = [];
    const m = crear();
    clic("ccp-descargar");
    await asentar();
    expect(titulo()).toBe("Cuándo");
    expect(linea()).toBe("Escribí el lugar o el evento.");
    expect(m.bajadas).toHaveLength(0);
  });

  it("un fallo del validador lleva al paso que corresponde sin nombrar el campo", async () => {
    crear();
    sembrar(guardado());
    montados[0]?.desmontar();
    montados = [];
    const m = crear({ validar: async () => ({ ok: false, quien: "sitio", campo: "premios", motivo: "inválido" }) });
    clic("ccp-descargar");
    await asentar();
    expect(titulo()).toBe("El premio");
    expect(linea()).toBe("Falta algo en el paso 2.");
    expect(linea()).not.toContain("premios");
    expect(m.bajadas).toHaveLength(0);
  });

  it("un campo del armado que no es de ningún paso se queda en el último con un mensaje simple", async () => {
    crear();
    sembrar(guardado());
    montados[0]?.desmontar();
    montados = [];
    crear({ validar: async () => ({ ok: false, quien: "sala", campo: "estado", motivo: "forma" }) });
    clic("ccp-descargar");
    await asentar();
    expect(titulo()).toBe("Mandala a Tinkazo");
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
  });

  it("una campaña activada que se abre y no cambia se baja tal como estaba, con su firma", async () => {
    const original = archivoDe(guardado());
    const texto1 = JSON.stringify(original);
    const m = crear();
    elegirArchivo("ccp-abrir-archivo", JSON.stringify({ texto: texto1, firma: "FIRMA" }));
    await asentar();
    clic("ccp-ir-6");
    expect(linea()).not.toContain("Cambiaste una campaña activada");
    clic("ccp-descargar");
    await asentar();
    expect(JSON.parse(m.bajadas[0]?.texto ?? "{}")).toEqual({ texto: texto1, firma: "FIRMA" });
  });

  it("una campaña activada que se cambia dice que hay que activarla de nuevo y se baja sin firma", async () => {
    const m = crear();
    elegirArchivo("ccp-abrir-archivo", JSON.stringify({ texto: JSON.stringify(archivoDe(guardado())), firma: "FIRMA" }));
    await asentar();
    clic("ccp-ir-3");
    escribir("ccp-lugar", "Otro lugar");
    clic("ccp-ir-6");
    expect(linea()).toContain("Cambiaste una campaña activada. Hay que activarla de nuevo.");
    clic("ccp-descargar");
    await asentar();
    const bajado = JSON.parse(m.bajadas[0]?.texto ?? "{}") as Record<string, unknown>;
    expect("firma" in bajado).toBe(false);
    expect((bajado.lugar as { es: string }).es).toBe("Otro lugar");
  });
});

describe("los textos y los idiomas", () => {
  it("los textos visibles de los seis pasos en los dos idiomas no tienen punto y coma, comillas, raya larga, punto medio ni exclamación", () => {
    for (const idioma of ["es", "en"] as const) {
      h.lang = idioma;
      localStorage.clear();
      crear();
      llenarHastaElFinal();
      for (const n of [1, 2, 3, 4, 5, 6]) {
        clic(`ccp-ir-${n}`);
        const visible = document.querySelector(".ccp")?.textContent ?? "";
        expect(visible, `${idioma} paso ${n}`).not.toMatch(/[;«»—–·!"]/u);
      }
      montados.pop()?.desmontar();
    }
  });

  it("al cambiar el idioma todo se dibuja de nuevo y la vista recibe el idioma", () => {
    const m = crear();
    h.lang = "en";
    m.creador.pintar();
    expect(titulo()).toBe("Your brand");
    expect(m.mensajes[m.mensajes.length - 1]?.idioma).toBe("en");
    expect(texto("#ccp-seguir")).toBe("Next");
  });
});

describe("las piezas puras de la página", () => {
  it("accionesDelFinal pone un solo principal en cada caso y Activar sería el principal", () => {
    const casos = [
      { compartir: true, activar: false, descargada: false },
      { compartir: true, activar: false, descargada: true },
      { compartir: false, activar: false, descargada: false },
      { compartir: false, activar: false, descargada: true },
      { compartir: true, activar: true, descargada: true },
    ];
    for (const c of casos) expect(accionesDelFinal(c).filter((a) => a.principal)).toHaveLength(1);
    expect(accionesDelFinal({ compartir: true, activar: true, descargada: false })[0]).toEqual({ id: "activar", principal: true });
    expect(accionesDelFinal({ compartir: false, activar: false, descargada: false })).toEqual([
      { id: "mandar", principal: true },
      { id: "descargar", principal: false },
    ]);
    expect(accionesDelFinal({ compartir: true, activar: false, descargada: true })).toEqual([
      { id: "compartir", principal: true },
      { id: "descargar", principal: false },
      { id: "correo", principal: false },
    ]);
  });

  it("cada paso elige su pestaña de la vista", () => {
    expect([1, 2, 3, 5, 6].map((n) => pestanaDelPaso(n as 1 | 2 | 3 | 5 | 6).pantalla)).toEqual(["previa", "previa", "previa", "previa", "previa"]);
    expect(pestanaDelPaso(4)).toEqual({ pantalla: "hola", reglasAbiertas: false });
    expect(pestanaDelPaso(5).reglasAbiertas).toBe(true);
  });

  it("la escala del celular cabe en la caja y no pasa de 1,25", () => {
    expect(escalaDelCelular(390, 844)).toBe(1);
    expect(escalaDelCelular(546, 640)).toBeCloseTo(640 / 844, 5);
    expect(escalaDelCelular(2000, 3000)).toBe(1.25);
    expect(escalaDelCelular(0, 500)).toBe(1);
  });

  it("la escala de la caja descuenta el borde del marco y su sombra del alto, y las pestañas y el borde del ancho", () => {
    // Una caja de 640 px de alto deja 640 - 12 - 6 para el celular.
    expect(BORDE_DEL_MARCO).toBe(12);
    expect(SOMBRA_DEL_MARCO).toBe(6);
    expect(escalaDeLaCaja(2000, 640, 100)).toBeCloseTo((640 - 12 - 6) / 844, 5);
    expect(escalaDeLaCaja(2000, 640, 100)).toBeLessThan(escalaDelCelular(2000 * 0.4, 640));
    // Del ancho: el 40 % de la ventana menos la columna de pestañas y el borde.
    expect(escalaDeLaCaja(900, 3000, 100)).toBeCloseTo((900 * 0.4 - 100 - 12) / 390, 5);
    // Con el celular entero dentro de la caja: alto de celular + borde + sombra no pasa del alto de la caja.
    const alto = 700;
    expect(844 * escalaDeLaCaja(3000, alto, 100) + BORDE_DEL_MARCO + SOMBRA_DEL_MARCO).toBeLessThanOrEqual(alto + 1e-9);
  });
});

describe("la tarjeta chica del paso 1 en el celular", () => {
  /** Simula la consulta de laptop del CSS: con laptop en falso la página se arma como un celular. */
  const enVentana = (laptop: boolean): void => {
    vi.stubGlobal("matchMedia", () => ({
      matches: laptop,
      media: "(min-width: 900px)",
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  };

  it("en el paso 1 existe, es decorativa para el lector y sin datos dice lo que la vista: marca y premio de muestra", () => {
    crear();
    const chica = q(".ccp-tarjeta-chica");
    expect(chica.hasAttribute("hidden")).toBe(false);
    expect(chica.getAttribute("aria-hidden")).toBe("true");
    expect(chica.hasAttribute("aria-live")).toBe(false);
    // Sin nombre, sin color y sin monto: nada de cajas vacías ni de una cifra que nadie eligió.
    expect(q(".ccp-tarjeta-marca").textContent).toBe("Tu marca");
    expect(q(".ccp-tarjeta-marca").classList.contains("ccp-tarjeta-muestra")).toBe(true);
    expect(q(".ccp-tarjeta-color").style.background).toBe("var(--magenta)");
    expect(q(".ccp-tarjeta-premio").textContent).toBe("Tu premio");
    expect(q(".ccp-tarjeta-premio").classList.contains("ccp-tarjeta-muestra")).toBe(true);
    expect(chica.textContent).not.toContain("40");
  });

  it("la muestra sigue al idioma de la página", () => {
    h.lang = "en";
    try {
      crear();
      expect(q(".ccp-tarjeta-marca").textContent).toBe("Your brand");
      expect(q(".ccp-tarjeta-premio").textContent).toBe("Your prize");
    } finally {
      h.lang = "es";
    }
  });

  it("al escribir la marca muestra el nombre entero, sin iniciales ni marca de muestra", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    expect(q(".ccp-tarjeta-marca").textContent).toBe("Alcancía Andina");
    expect(q(".ccp-tarjeta-marca").classList.contains("ccp-tarjeta-muestra")).toBe(false);
    expect(existe(".ccp-tarjeta-iniciales")).toBe(false);
    escribir("ccp-nombre", "  Nora Café  ");
    expect(q(".ccp-tarjeta-marca").textContent).toBe("Nora Café");
    escribir("ccp-nombre", "");
    expect(q(".ccp-tarjeta-marca").textContent).toBe("Tu marca");
  });

  it("un nombre del largo máximo va entero en el texto y lo recorta la hoja con puntos suspensivos", () => {
    crear();
    const largo = "Asociación Boliviana de Comunidades Digitales y sus Amistades de Siempre".slice(0, MAXIMO_DEL_NOMBRE);
    expect(largo.length).toBe(MAXIMO_DEL_NOMBRE);
    escribir("ccp-nombre", largo);
    expect(q(".ccp-tarjeta-marca").textContent).toBe(largo);
  });

  it("cambia al elegir el color", () => {
    crear();
    clic("ccp-color-verde");
    expect(q(".ccp-tarjeta-color").style.background).toBe("var(--cmp-verde)");
    clic("ccp-color-morado");
    expect(q(".ccp-tarjeta-color").style.background).toBe("var(--cmp-morado)");
  });

  it("cambia al elegir el premio, que se ve al volver al paso 1, y ya no es de muestra", () => {
    crear();
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    clic("ccp-monto-5");
    clic("ccp-ir-1");
    expect(q(".ccp-tarjeta-premio").textContent).toBe("5 dólares digitales");
    expect(q(".ccp-tarjeta-premio").classList.contains("ccp-tarjeta-muestra")).toBe(false);
  });

  it("sin logo no hay placa; con logo muestra el logo sobre la placa blanca", async () => {
    crear({ achicar: vi.fn(async () => ({ tipo: "image/png" as const, datos: "AAAA" })), logoClaro: async () => false });
    expect(existe(".ccp-tarjeta-logo")).toBe(false);
    expect(existe(".ccp-tarjeta-placa")).toBe(false);
    elegirArchivo("ccp-logo-archivo", "x", "logo.png", "image/png");
    await asentar();
    expect(q<HTMLImageElement>(".ccp-tarjeta-logo").getAttribute("src")).toBe("data:image/png;base64,AAAA");
    expect(q(".ccp-tarjeta-logo").parentElement?.classList.contains("ccp-tarjeta-placa")).toBe(true);
    expect(q(".ccp-tarjeta-placa").classList.contains("ccp-tarjeta-placa-oscura")).toBe(false);
  });

  it("un logo claro va sobre la placa oscura, y se lee una sola vez aunque se repinte", async () => {
    const leer = vi.fn(async () => true);
    crear({ achicar: vi.fn(async () => ({ tipo: "image/png" as const, datos: "AAAA" })), logoClaro: leer });
    elegirArchivo("ccp-logo-archivo", "x", "logo.png", "image/png");
    await asentar();
    expect(q(".ccp-tarjeta-placa").classList.contains("ccp-tarjeta-placa-oscura")).toBe(true);
    escribir("ccp-nombre", "Alcancía");
    escribir("ccp-nombre", "Alcancía Andina");
    expect(q(".ccp-tarjeta-placa").classList.contains("ccp-tarjeta-placa-oscura")).toBe(true);
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("un logo claro viaja con su placa de noche: en las placas blancas del cartel, del celular y de la pantalla grande desaparecía", async () => {
    const achicar = vi.fn(async (_archivo: Blob, o: { blanco: boolean; oscuro?: boolean }) => ({ tipo: "image/png" as const, datos: o.oscuro ? "BBBB" : "AAAA" }));
    crear({ achicar, logoClaro: async (logo) => logo.datos === "AAAA" });
    elegirArchivo("ccp-logo-archivo", "x", "logo.png", "image/png");
    await asentar();
    expect(achicar).toHaveBeenLastCalledWith(expect.anything(), { blanco: false, oscuro: true });
    expect(q<HTMLImageElement>(".ccp-tarjeta-logo").getAttribute("src")).toBe("data:image/png;base64,BBBB");
    // Con la placa puesta ya no es claro: la tarjeta chica no le suma otra.
    expect(q(".ccp-tarjeta-placa").classList.contains("ccp-tarjeta-placa-oscura")).toBe(false);
    // Un fondo blanco lo borraría: no se ofrece, y tampoco va si ya estaba pedido con el logo de antes.
    expect(existe("#ccp-logo-blanco")).toBe(false);
    // Y se acuerda: al volver a abrir la página tampoco se ofrece.
    expect(leerGuardado(JSON.stringify({ ...formularioInicial(LA_PAZ, "k3f9"), logo: { tipo: "image/png", datos: "BBBB" }, placa: true }))?.placa).toBe(true);
  });

  it("un logo claro guardado antes de llevar placa se rehace con la suya al volver, y uno que ya la trae solo deja de ofrecer fondo blanco", async () => {
    const guardado = (datos: string): string => JSON.stringify({ ...formularioInicial(LA_PAZ, "k3f9"), nombre: "Miel del Valle", logo: { tipo: "image/png", datos } });
    const achicar = vi.fn(async () => ({ tipo: "image/png" as const, datos: "BBBB" })), seVe = (): string | null => q<HTMLImageElement>(".ccp-tarjeta-logo").getAttribute("src");
    const lee = { achicar, logoClaro: async (l: { datos: string }) => l.datos === "AAAA", logoConPlaca: async (l: { datos: string }) => l.datos === "PPPP" };
    localStorage.setItem(CLAVE_DE_GUARDADO, guardado("AAAA"));
    crear({ ...lee, almacen: localStorage });
    await asentar();
    expect(achicar).toHaveBeenCalledExactlyOnceWith(expect.anything(), { blanco: false, oscuro: true });
    expect(seVe()).toBe("data:image/png;base64,BBBB");
    expect(existe("#ccp-logo-blanco")).toBe(false);
    achicar.mockClear();
    for (const [datos, ofrece] of [["PPPP", false], ["CCCC", true]] as const) {
      localStorage.setItem(CLAVE_DE_GUARDADO, guardado(datos));
      crear({ ...lee, almacen: localStorage });
      await asentar();
      expect(seVe()).toBe(`data:image/png;base64,${datos}`);
      expect(existe("#ccp-logo-blanco"), datos).toBe(ofrece);
    }
    expect(achicar).not.toHaveBeenCalled();
  });

  it("el logo claro de una campaña ya activada no se rehace, ni al abrirla ni al recargar: pedía activarla de nuevo sin que nadie la cambie", async () => {
    const achicar = vi.fn(async () => ({ tipo: "image/png" as const, datos: "BBBB" }));
    const deps = { achicar, logoClaro: async () => true, logoConPlaca: async () => false, almacen: localStorage };
    const suya = JSON.stringify(archivoDe(guardado({ logo: { tipo: "image/png", datos: "AAAA" } })));
    crear(deps);
    elegirArchivo("ccp-abrir-archivo", JSON.stringify({ texto: suya, firma: "FIRMA" }));
    await asentar();
    montados[0]?.desmontar();
    montados = [];
    const m = crear(deps);
    await asentar();
    expect(achicar).not.toHaveBeenCalled();
    clic("ccp-ir-6");
    expect(linea()).not.toContain("Cambiaste una campaña activada");
    clic("ccp-descargar");
    await asentar();
    expect(JSON.parse(m.bajadas[0]?.texto ?? "{}")).toEqual({ texto: suya, firma: "FIRMA" });
  });

  it("el aviso de que no se pudo leer una imagen se va al quitar el logo", async () => {
    crear({ achicar: vi.fn(async (archivo: Blob) => ((archivo as File).name === "roto.png" ? null : { tipo: "image/png" as const, datos: "AAAA" })), logoClaro: async () => false });
    elegirArchivo("ccp-logo-archivo", "x", "bueno.png", "image/png");
    await asentar();
    elegirArchivo("ccp-logo-archivo", "y", "roto.png", "image/png");
    await asentar();
    expect(texto(".ccp-logo-estado")).toBe(palabra("es", "ccLogoNo"));
    clic("ccp-logo-quitar");
    expect(texto(".ccp-logo-estado")).toBe("");
  });

  it("con fondo blanco pedido, un logo claro que llega después va igual con su placa, y el que sigue lo puede volver a pedir", async () => {
    const achicar = vi.fn(async (archivo: Blob, o: { blanco: boolean; oscuro?: boolean }) => ({ tipo: "image/png" as const, datos: `${(archivo as File).name[0]}${o.oscuro ? "NNN" : o.blanco ? "BBB" : "AAA"}` }));
    crear({ achicar, logoClaro: async (logo) => logo.datos.startsWith("c") });
    const seVe = (): string | null => q<HTMLImageElement>(".ccp-tarjeta-logo").getAttribute("src");
    elegirArchivo("ccp-logo-archivo", "x", "oscuro.png", "image/png");
    await asentar();
    clic("ccp-logo-blanco");
    await asentar();
    expect(seVe()).toBe("data:image/png;base64,oBBB");
    elegirArchivo("ccp-logo-archivo", "y", "claro.png", "image/png");
    await asentar();
    expect(seVe()).toBe("data:image/png;base64,cNNN");
    elegirArchivo("ccp-logo-archivo", "z", "oscuro.png", "image/png");
    await asentar();
    expect(seVe()).toBe("data:image/png;base64,oAAA");
    expect(q("#ccp-logo-blanco").getAttribute("aria-pressed")).toBe("false");
  });

  it("vale el último logo que se tocó, aunque el de antes termine después, y Quitar no lo trae de vuelta", async () => {
    const salidas: ((datos: string) => void)[] = [];
    const achicar = vi.fn(() => new Promise<{ tipo: "image/png"; datos: string }>((r) => { salidas.push((datos) => r({ tipo: "image/png", datos })); }));
    crear({ achicar, logoClaro: async () => false });
    elegirArchivo("ccp-logo-archivo", "x", "uno.png", "image/png");
    elegirArchivo("ccp-logo-archivo", "y", "dos.png", "image/png");
    salidas[1]?.("BBBB");
    await asentar();
    salidas[0]?.("AAAA");
    await asentar();
    expect(q<HTMLImageElement>(".ccp-tarjeta-logo").getAttribute("src")).toBe("data:image/png;base64,BBBB");
    elegirArchivo("ccp-logo-archivo", "z", "tres.png", "image/png");
    clic("ccp-logo-quitar");
    salidas[2]?.("CCCC");
    await asentar();
    expect(existe(".ccp-tarjeta-logo")).toBe(false);
    expect(texto(".ccp-logo-estado")).toBe("");
  });

  it("si la placa de noche no entra en el peso, el logo sube igual", async () => {
    const achicar = vi.fn(async (_archivo: Blob, o: { blanco: boolean; oscuro?: boolean }) => (o.oscuro ? null : { tipo: "image/png" as const, datos: "AAAA" }));
    crear({ achicar, logoClaro: async () => true });
    elegirArchivo("ccp-logo-archivo", "x", "logo.png", "image/png");
    await asentar();
    expect(q<HTMLImageElement>(".ccp-tarjeta-logo").getAttribute("src")).toBe("data:image/png;base64,AAAA");
  });

  it("no existe en los pasos 2 a 6: oculta y sin contenido", () => {
    crear();
    llenarHastaElFinal();
    for (const n of [2, 3, 4, 5, 6]) {
      clic(`ccp-ir-${n}`);
      expect(q(".ccp-tarjeta-chica").hasAttribute("hidden"), `paso ${n}`).toBe(true);
      expect(q(".ccp-tarjeta-chica").textContent, `paso ${n}`).toBe("");
    }
    clic("ccp-ir-1");
    expect(q(".ccp-tarjeta-chica").hasAttribute("hidden")).toBe(false);
  });

  it("montado en laptop está oculta y vacía en el paso 1, y sigue oculta al escribir", () => {
    enVentana(true);
    crear();
    expect(q(".ccp-tarjeta-chica").hasAttribute("hidden")).toBe(true);
    expect(q(".ccp-tarjeta-chica").textContent).toBe("");
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-color-verde");
    expect(q(".ccp-tarjeta-chica").hasAttribute("hidden")).toBe(true);
    expect(q(".ccp-tarjeta-chica").textContent).toBe("");
  });
});
