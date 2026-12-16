// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// El diccionario entero, como en la página del sorteo: la pantalla lee sus textos de ahí.
import { T } from "../i18n";
import {
  abrirPantallaDeCompartir, ANTES_DE_ABRIR_WHATSAPP, type Canal, type Fotos, LO_QUE_DURA_EL_AVISO, olvidarLoDicho, type ParaCompartir, PLAZO_DE_LA_HOJA, PLAZO_DE_LAS_FOTOS,
} from "./pantalla-compartir";

/**
 * La pantalla de compartir: qué foto sale de cada botón, qué pasa cuando el aparato no sabe compartir o falla, y que no haya ninguna
 * frase fija. Lo que hay que saber sale cuando pasa.
 */

const ENLACE = "https://tinkazo.app/c/Abcd1234#" + "k".repeat(22);
const MENSAJE = `Ganó Ana Quispe\n${ENLACE}`;
const png = (que: string): Blob => new Blob([que], { type: "image/png" });
const CON_QR = "con qr".length, SIN_QR = "sin qr, para bajar".length, VERTICAL = "la vertical".length;
const FOTOS: Fotos = { mandar: png("con qr"), bajar: png("sin qr, para bajar"), historia: png("la vertical") };

const abiertas: string[] = [];
/** Los archivos que se bajaron: su nombre y cuánto pesan, que acá dice cuál de las tres fotos es. */
const bajadas: Array<[string, number]> = [];
const canales: Canal[] = [];
let tactil = false;

beforeEach(() => {
  abiertas.length = bajadas.length = canales.length = 0;
  tactil = false;
  document.body.innerHTML = "";
  localStorage.clear();
  olvidarLoDicho();
  vi.useFakeTimers();
  vi.stubGlobal("open", (url: string) => void abiertas.push(url));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse") && tactil, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  URL.createObjectURL = (b) => `blob:${(b as File).name}/${(b as File).size}`;
  URL.revokeObjectURL = () => undefined;
  // Bajar la foto es un enlace que se toca: jsdom no navega.
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    bajadas.push([this.download, Number(this.href.split("/").at(-1))]);
  });
  // jsdom no trae los diálogos modales: lo justo para abrir y cerrar.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** El navegador de la prueba: lo que sabe hacer al compartir y al copiar. */
function navegador(o: { share?: (d: ShareData) => Promise<void>; puede?: boolean; writeText?: (t: string) => Promise<void>; write?: (i: unknown[]) => Promise<void> } = {}): void {
  const clipboard = { writeText: o.writeText ?? (async () => undefined), ...(o.write ? { write: o.write } : {}) };
  const compartir = o.share ? { share: o.share, canShare: () => o.puede ?? true } : { share: undefined, canShare: undefined };
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), compartir, { clipboard }));
}

const asentar = async (): Promise<void> => void (await vi.advanceTimersByTimeAsync(0));
const dlg = (): HTMLDialogElement => document.querySelector("dialog.cmp-dlg") as HTMLDialogElement;
const b = (dato: string): HTMLButtonElement => dlg().querySelector(`[data-${dato}]`) as HTMLButtonElement;
const tocar = async (dato: string): Promise<void> => {
  b(dato).click();
  await asentar();
};
const cartel = (): string => dlg().querySelector(".pco-cartel")?.textContent ?? "";
const verticalALaVista = (): boolean => dlg().classList.contains("pco-vertical-a-la-vista");

async function abrir(cambios: Partial<ParaCompartir> = {}, lang: "es" | "en" = "es"): Promise<void> {
  const listo: ParaCompartir = { mensaje: MENSAJE, enlace: ENLACE, archivo: "tinkazo-sorteo-1", fotos: async () => FOTOS, ...cambios };
  abrirPantallaDeCompartir({ titulo: "Compartir el sorteo", preparar: async () => listo, alCompartir: (c) => void canales.push(c) }, lang);
  await asentar();
}

const fallaCon = (nombre: string) => async (): Promise<void> => {
  throw new DOMException("no", nombre);
};

describe("lo que se ve", () => {
  it("la foto, un botón principal y tres íconos iguales, sin ninguna frase", async () => {
    navegador();
    await abrir();
    expect(dlg().querySelectorAll("img.pco-png:not(.pco-png-vertical):not(.pco-png-bajar)")).toHaveLength(1);
    const visibles = [...dlg().querySelectorAll<HTMLButtonElement>("button")].filter((x) => !x.closest("[hidden]"));
    expect(visibles.map((x) => x.textContent || x.getAttribute("aria-label"))).toEqual(["Cerrar", "Mandar", "Copiar enlace", "Historia", "Bajar la foto"]);
    expect(visibles.filter((x) => x.classList.contains("primary")).map((x) => x.textContent)).toEqual(["Mandar"]);
    const parrafos = [...dlg().querySelectorAll("p, small, textarea, a")].filter((x) => !x.closest("[hidden]"));
    expect(parrafos).toEqual([]);
    expect(dlg().querySelector(".pco-aviso")?.textContent).toBe("");
  });

  it("en inglés, los mismos botones", async () => {
    navegador();
    await abrir({}, "en");
    expect(["mandar", "copiar", "historia", "bajar"].map((x) => b(x).textContent)).toEqual(["Send", "Copy link", "Story", "Save photo"]);
  });

  it("sin enlace no hay qué copiar: quedan Historia y Bajar la foto", async () => {
    navegador();
    await abrir({ enlace: "", mensaje: "Sorteo de Café del Centro" });
    expect(b("copiar").hidden).toBe(true);
    expect(b("historia").hidden || b("bajar").hidden).toBe(false);
  });

  it("los íconos que pide existen en la hoja de íconos", () => {
    const pedidos = [...readFileSync("src/ui/pantalla-compartir.ts", "utf8").matchAll(/data-ico="(\w+)"|opcion\("[\w-]+", "(\w+)"|dataset\.ico = "(\w+)"/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    const hoja = readFileSync("src/iconos.css", "utf8");
    expect(pedidos.length).toBeGreaterThan(7);
    for (const p of pedidos) expect(hoja, p).toContain(`[data-ico="${p}"]`);
  });

  it("para el lector de pantalla: el diálogo y la foto dicen qué son, y al quedar lista el foco va a Mandar", async () => {
    navegador();
    let soltar = (_f: Fotos): void => undefined;
    await abrir({ fotos: () => new Promise((r) => (soltar = r)) });
    expect(dlg().querySelector(`#${dlg().getAttribute("aria-labelledby")}`)?.textContent).toBe("Compartir el sorteo");
    expect(dlg().querySelector("[aria-busy]")?.textContent).toBe("Preparando la foto");
    expect(b("mandar").disabled).toBe(true);
    soltar(FOTOS);
    await asentar();
    expect(dlg().querySelector("[aria-busy]")).toBeNull();
    expect(dlg().querySelector("img")?.alt).toBe("Foto: Ganó Ana Quispe");
    expect(document.activeElement).toBe(b("mandar"));
    expect(dlg().querySelector(".pco-aviso")?.getAttribute("role")).toBe("status");
  });

  it("los textos van en los dos idiomas, sin comillas angulares, punto y coma ni flechas", () => {
    const claves = Object.keys(T.es).filter((k) => k.startsWith("cmp"));
    expect(claves.length).toBeGreaterThan(12);
    const signos = new RegExp(`[;${String.fromCharCode(0xab, 0xbb, 0xb7, 0x2014, 0x2192)}]`);
    for (const k of claves) for (const l of ["es", "en"] as const) expect(String(T[l][k]), `${l}.${k}`).not.toMatch(signos);
  });
});

describe("Mandar", () => {
  it("con la hoja del aparato, manda la cuadrada con el mensaje", async () => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir();
    await tocar("mandar");
    const datos = share.mock.calls[0]?.[0] as ShareData;
    expect(datos.files?.map((x) => [x.name, x.size])).toEqual([["tinkazo-sorteo-1-chat.png", CON_QR]]);
    expect(datos.text).toBe(MENSAJE);
    expect(canales).toEqual(["native"]);
    expect(abiertas).toEqual([]);
  });

  it("en la compu, sin hoja: copia la foto, dice Pegá la foto y abre WhatsApp Web con el texto", async () => {
    const write = vi.fn(async (_i: unknown[]) => undefined);
    vi.stubGlobal("ClipboardItem", class { constructor(public datos: Record<string, Blob>) {} });
    navegador({ write });
    await abrir();
    await tocar("mandar");
    const [item] = write.mock.calls[0]?.[0] as Array<{ datos: Record<string, Blob> }>;
    expect(item?.datos["image/png"]?.size).toBe(CON_QR);
    // Se lee antes de que la otra pestaña tape la página.
    expect(cartel()).toBe("Pegá la foto");
    expect(abiertas).toEqual([]);
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(abiertas).toEqual([`https://web.whatsapp.com/send?text=${encodeURIComponent(MENSAJE)}`]);
    expect(bajadas).toEqual([]);
    expect(canales).toEqual(["whatsapp"]);
    // Sigue ahí al volver, hasta que se toca otra cosa.
    expect(cartel()).toBe("Pegá la foto");
    await tocar("bajar");
    expect(cartel()).toBe("");
  });

  it("si la foto no se puede copiar, la baja con otro nombre que la que no lleva QR, y dice Adjuntá la foto", async () => {
    navegador();
    await abrir();
    await tocar("mandar");
    expect(bajadas).toEqual([["tinkazo-sorteo-1-chat.png", CON_QR]]);
    expect(cartel()).toBe("Adjuntá la foto");
  });

  it("un celular que no sabe compartir archivos abre la aplicación con el texto", async () => {
    tactil = true;
    navegador();
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(abiertas).toEqual([`https://wa.me/?text=${encodeURIComponent(MENSAJE)}`]);
  });

  it("en la compu, si cierra la hoja sin mandar, el botón pasa a ser WhatsApp y va por la web", async () => {
    const share = vi.fn(fallaCon("AbortError"));
    navegador({ share });
    await abrir();
    await tocar("mandar");
    expect(abiertas).toEqual([]);
    expect(b("mandar").textContent).toBe("WhatsApp");
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(share).toHaveBeenCalledTimes(1);
    expect(abiertas).toHaveLength(1);
  });

  it("en el celular, cerrar la hoja no hace nada más: ni baja, ni abre, ni cuenta", async () => {
    tactil = true;
    navegador({ share: fallaCon("AbortError") });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(5_000);
    expect([abiertas, bajadas, canales]).toEqual([[], [], []]);
    expect(b("mandar").textContent).toBe("Mandar");
  });

  it.each(["NotAllowedError", "DataError"])("si compartir falla con %s, sigue por el otro camino", async (nombre) => {
    tactil = true;
    navegador({ share: fallaCon(nombre) });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(abiertas).toHaveLength(1);
  });

  it("con otra hoja ya abierta (InvalidStateError) no abre nada encima", async () => {
    navegador({ share: fallaCon("InvalidStateError") });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(5_000);
    expect([abiertas, bajadas]).toEqual([[], []]);
  });

  it("un toque doble comparte una sola vez, y mientras la hoja está abierta los demás botones esperan", async () => {
    const share = vi.fn(() => new Promise<void>(() => undefined));
    navegador({ share });
    await abrir();
    b("mandar").click();
    b("mandar").click();
    await tocar("bajar");
    expect(share).toHaveBeenCalledTimes(1);
    expect(bajadas).toEqual([]);
  });

  it("si la hoja no avisa nunca que se cerró, el botón se suelta con su plazo, o antes si la página vuelve a la vista", async () => {
    const share = vi.fn(() => new Promise<void>(() => undefined));
    navegador({ share });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_HOJA);
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new Event("visibilitychange"));
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(3);
    expect([abiertas, bajadas]).toEqual([[], []]);
  });

  it("un intento viejo que falla tarde, con uno más nuevo en curso, no baja ni abre nada", async () => {
    const tarde = (): Promise<void> => new Promise((_, no) => setTimeout(() => no(new DOMException("no", "DataError")), 30_000));
    const share = vi.fn<() => Promise<void>>().mockImplementationOnce(tarde).mockImplementationOnce(async () => undefined);
    navegador({ share });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_HOJA);
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(canales).toEqual(["native"]);
    expect([abiertas, bajadas]).toEqual([[], []]);
  });

  it("y si no hay uno más nuevo, el que falla tarde sigue por el otro camino", async () => {
    const tarde = (): Promise<void> => new Promise((_, no) => setTimeout(() => no(new DOMException("no", "DataError")), 30_000));
    navegador({ share: tarde });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(31_000);
    expect(abiertas).toHaveLength(1);
  });

  it("cerrada la pantalla, lo que falla tarde no abre nada", async () => {
    const tarde = (): Promise<void> => new Promise((_, no) => setTimeout(() => no(new DOMException("no", "DataError")), 5_000));
    navegador({ share: tarde });
    await abrir();
    await tocar("mandar");
    b("cerrar").click();
    await vi.advanceTimersByTimeAsync(10_000);
    expect([abiertas, bajadas]).toEqual([[], []]);
    expect(document.querySelector("dialog")).toBeNull();
  });
});

describe("Copiar enlace", () => {
  it("copia el enlace solo, y lo muestra en su lugar un momento", async () => {
    const writeText = vi.fn(async (_t: string) => undefined);
    navegador({ writeText });
    await abrir();
    await tocar("copiar");
    expect(writeText).toHaveBeenCalledWith(ENLACE);
    expect(b("copiar").textContent).toBe("¡Copiado!");
    expect(canales).toEqual(["copy"]);
    await vi.advanceTimersByTimeAsync(LO_QUE_DURA_EL_AVISO);
    expect(b("copiar").textContent).toBe("Copiar enlace");
  });

  it("sin portapapeles, el enlace queda a la vista y elegido para copiarlo a mano", async () => {
    navegador({ writeText: fallaCon("NotAllowedError") });
    document.execCommand = () => false;
    await abrir();
    await tocar("copiar");
    const campo = dlg().querySelector<HTMLInputElement>(".pco-a-mano");
    expect(campo?.hidden).toBe(false);
    expect(campo?.value).toBe(ENLACE);
    expect(canales).toEqual([]);
  });

  it("el respaldo copia desde adentro del diálogo: lo de afuera no se puede elegir mientras está abierto", async () => {
    navegador({ writeText: fallaCon("NotAllowedError") });
    let donde: Element | null = null;
    document.execCommand = () => {
      donde = document.querySelector("textarea")?.closest("dialog") ?? null;
      return true;
    };
    await abrir();
    await tocar("copiar");
    expect(donde).toBe(dlg());
    expect(canales).toEqual(["copy"]);
  });
});

describe("Historia", () => {
  it("en el celular la vertical se ve mientras se abre la hoja, y al cerrarla vuelve la cuadrada", async () => {
    tactil = true;
    let cerrar = (): void => undefined;
    const share = vi.fn((_d: ShareData) => new Promise<void>((r) => (cerrar = r)));
    navegador({ share });
    await abrir();
    b("historia").click();
    expect(verticalALaVista()).toBe(true);
    const datos = share.mock.calls[0]?.[0] as ShareData;
    expect(datos.files?.map((x) => [x.name, x.size])).toEqual([["tinkazo-sorteo-1-historia.png", VERTICAL]]);
    // Sin texto: el enlace de hoy abre la lista entera, y una historia la ve cualquiera.
    expect(datos.text).toBeUndefined();
    cerrar();
    await asentar();
    expect(verticalALaVista()).toBe(false);
    expect(bajadas).toEqual([]);
  });

  it("en la compu baja el archivo y lo muestra un momento", async () => {
    const share = vi.fn(async () => undefined);
    navegador({ share });
    await abrir();
    await tocar("historia");
    expect(share).not.toHaveBeenCalled();
    expect(bajadas).toEqual([["tinkazo-sorteo-1-historia.png", VERTICAL]]);
    expect(verticalALaVista()).toBe(true);
    await vi.advanceTimersByTimeAsync(LO_QUE_DURA_EL_AVISO);
    expect(verticalALaVista()).toBe(false);
  });

  it("si la hoja falla, la baja. Si la persona la cierra, no", async () => {
    tactil = true;
    navegador({ share: fallaCon("DataError") });
    await abrir();
    await tocar("historia");
    expect(bajadas).toHaveLength(1);
    navegador({ share: fallaCon("AbortError") });
    await vi.advanceTimersByTimeAsync(5_000);
    await tocar("historia");
    expect(bajadas).toHaveLength(1);
    expect(verticalALaVista()).toBe(false);
  });
});

describe("Bajar la foto", () => {
  it("baja la que no lleva QR, nunca la que se manda", async () => {
    navegador();
    await abrir();
    await tocar("bajar");
    expect(bajadas).toEqual([["tinkazo-sorteo-1.png", SIN_QR]]);
    expect(b("bajar").textContent).toBe("¡Lista!");
  });

  it("mientras dice que se bajó, se ve la que se bajó, y después vuelve la que se manda", async () => {
    navegador();
    await abrir();
    const bajada = dlg().querySelector<HTMLImageElement>("img.pco-png-bajar");
    expect(bajada?.src).toBe(`blob:tinkazo-sorteo-1.png/${SIN_QR}`);
    await tocar("bajar");
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(true);
    await vi.advanceTimersByTimeAsync(LO_QUE_DURA_EL_AVISO);
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(false);
    // Tocar otra cosa la saca en el acto.
    await tocar("bajar");
    await tocar("historia");
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(false);
  });
});

describe("el enlace muestra la lista: se dice en el momento, una vez por cada lista", () => {
  const paso = (): HTMLElement => dlg().querySelector(".pco-paso") as HTMLElement;

  it("al mandar por primera vez dice cuántos nombres muestra, y recién con el segundo toque manda", async () => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir({ nombres: 60 });
    expect(paso().hidden).toBe(true);
    await tocar("mandar");
    expect(share).not.toHaveBeenCalled();
    expect(paso().textContent).toContain("El enlace muestra los 60 nombres");
    expect(b("seguir").textContent).toBe("Mandar");
    expect(document.activeElement).toBe(b("seguir"));
    await tocar("seguir");
    expect(share).toHaveBeenCalledTimes(1);
    expect(paso().hidden).toBe(true);
    // Desde ahí, ni en esta pantalla ni en la próxima con la misma lista.
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(2);
    b("cerrar").click();
    olvidarLoDicho();
    await abrir({ nombres: 60 });
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(3);
  });

  it("otra lista, como la de otra clase, lo vuelve a decir aunque la anterior ya se haya mandado", async () => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir({ nombres: 3 });
    await tocar("mandar");
    await tocar("seguir");
    expect(share).toHaveBeenCalledTimes(1);
    b("cerrar").click();
    await abrir({ nombres: 30, enlace: "https://tinkazo.app/c/Zz9Yy8Xx#otra-lista-de-la-clase" });
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(1);
    expect(paso().textContent).toContain("El enlace muestra los 30 nombres");
    // Lo anotado no es el enlace: no queda nada que abra la lista.
    const guardado = Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i) ?? "") ?? "").join(" ");
    expect(guardado).not.toBe("");
    expect(guardado).not.toContain("tinkazo.app");
  });

  it("también al copiar el enlace, y con Volver no sale nada y la próxima vez se vuelve a decir", async () => {
    const writeText = vi.fn(async (_t: string) => undefined);
    navegador({ writeText });
    await abrir({ nombres: 12 }, "en");
    await tocar("copiar");
    expect(paso().textContent).toContain("The link shows all 12 names");
    expect(b("seguir").textContent).toBe("Copy link");
    await tocar("volver");
    expect(writeText).not.toHaveBeenCalled();
    // El foco vuelve al botón que se tocó.
    expect(document.activeElement).toBe(b("copiar"));
    await tocar("copiar");
    await tocar("seguir");
    expect(writeText).toHaveBeenCalledWith(ENLACE);
  });

  it("no frena lo que no lleva el enlace: ni la historia ni la foto que se baja", async () => {
    navegador();
    await abrir({ nombres: 60 });
    await tocar("bajar");
    await tocar("historia");
    expect(bajadas).toHaveLength(2);
    expect(paso().hidden).toBe(true);
  });

  it("sin nombres que mostrar (una campaña, un orden de turnos) no hay nada que decir", async () => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir({ nombres: 0 });
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(1);
  });

  it("con el almacenamiento bloqueado vale para la visita", async () => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    await abrir({ nombres: 60 });
    await tocar("mandar");
    await tocar("seguir");
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(2);
  });
});

describe("cuando algo no sale", () => {
  it("sin foto, se puede mandar el mensaje igual", async () => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir({ fotos: async () => ({ mandar: null, bajar: null, historia: null }) });
    expect(dlg().querySelector(".pco-foto")?.textContent).toBe("La foto no salió");
    expect([b("bajar").disabled, b("historia").disabled, b("copiar").disabled]).toEqual([true, true, false]);
    await tocar("mandar");
    expect(share.mock.calls[0]?.[0]).toEqual({ text: MENSAJE });
  });

  it("un dibujo que no termina nunca no traba la pantalla", async () => {
    navegador();
    await abrir({ fotos: () => new Promise(() => undefined) });
    expect(b("mandar").disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LAS_FOTOS);
    expect(b("mandar").disabled).toBe(false);
  });

  it("si no hay nada que compartir, lo dice y los botones quedan apagados", async () => {
    navegador();
    abrirPantallaDeCompartir({ titulo: "x", preparar: () => Promise.reject(new Error("no")) }, "es");
    await asentar();
    expect(dlg().querySelector(".pco-foto")?.textContent).toBe("La foto no salió");
    expect(["mandar", "copiar", "historia", "bajar"].every((x) => b(x).disabled)).toBe(true);
  });

  it("cerrada mientras se preparaba, no pinta nada, y abrir otra reemplaza a la anterior", async () => {
    navegador();
    await abrir();
    await abrir();
    expect(document.querySelectorAll("dialog")).toHaveLength(1);
  });
});
