// @vitest-environment jsdom
import { despiertaPedida } from "./despierta";
import { describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { campanaDeEjemplo } from "../campana/ejemplo";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import { cuidarLoTapado } from "./lo-tapado";
import { conDosColumnas, crearPantallaGrande, ladoDelQr, rellenar } from "./campana-grande";

it("permite copiar con el teclado el mismo enlace del QR grande solo mientras está vigente", async () => {
  const ahora = Date.now();
  const datos = {
    campana: { ...campanaDeEjemplo(ahora), identidad: "persona" as const },
    enlace: "https://ejemplo.invalid/participar.html?p=falso#prueba",
    paraMandar: { url: "https://ejemplo.invalid/participar.html?p=falso#prueba", empresa: "Acme", hora: "14:16" },
    qrVigente: true, total: 4, cierraMs: ahora + 600_000, cerrada: false,
  };
  let alos2: (() => void) | null = null;
  const abiertas: string[] = [];
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return { opener: null };
  });
  const qr = vi.fn(async (_img: HTMLImageElement, _texto: string) => true);
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const grande = crearPantallaGrande({
    tx: (clave) => TEXTOS_SALA_CAMPANA.en[clave] ?? String(T.en[clave]),
    idioma: () => "en",
    datos: () => datos,
    qr,
    ahora: () => ahora,
    esperar: (f, ms) => {
      if (ms === 2_000) alos2 = f;
      return () => undefined;
    },
    pantallaCompleta: async () => undefined,
    ventana: () => ({ ancho: 1366, alto: 768 }),
  });
  try {
    grande.abrir(null);
    const bloque = document.querySelector(".campana-grande")!;
    // En la otra columna: el QR se queda con todo el alto que tenía.
    expect(document.querySelector(".cg-qr .cpo-enlace-qr")).toBeNull();
    const [mandar, copiar] = [...bloque.querySelectorAll<HTMLButtonElement>(".cpo-enlace-qr button")];
    expect(mandar!.textContent).toBe("Send the link");
    expect(bloque.textContent).toContain("This link expires at 14:16.");
    expect(bloque.querySelector("a")?.textContent).toBe(qr.mock.calls[0]![1]);
    dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true }));
    expect(document.activeElement).toBe(copiar);
    copiar!.click();
    await vi.waitFor(() => expect(copiar!.textContent).toBe("Copied ✓"));
    expect(writeText).toHaveBeenCalledWith(qr.mock.calls[0]![1]);
    alos2!();
    expect(copiar!.textContent).toBe("Copy");
    mandar!.click();
    const mensaje = new URL(abiertas[0]!).searchParams.get("text");
    expect(mensaje).toBe(`Sign up for the Acme draw before 14:16. After that, this link stops working: ${datos.enlace}`);
    datos.cerrada = true;
    grande.pintar();
    expect(bloque.querySelector("a[href]")).toBeNull();
    datos.cerrada = false;
    datos.qrVigente = false;
    grande.pintar();
    expect(copiar!.closest("[hidden]")).not.toBeNull();
    expect(bloque.querySelector("a[href]")).toBeNull();
  } finally {
    grande.cerrar();
    vi.unstubAllGlobals();
  }
});

it("después de abrir WhatsApp, salir de la pantalla completa no cierra la pantalla grande", async () => {
  const ahora = Date.now();
  let completa: Element | null = null;
  Object.defineProperty(document, "fullscreenElement", { get: () => completa, configurable: true });
  vi.stubGlobal("open", () => ({ opener: null }));
  const url = "https://ejemplo.invalid/participar.html?p=falso#prueba";
  const grande = crearPantallaGrande({
    tx: (clave) => TEXTOS_SALA_CAMPANA.es[clave] ?? String(T.es[clave]),
    idioma: () => "es",
    datos: () => ({
      campana: campanaDeEjemplo(ahora), enlace: url, paraMandar: { url, empresa: "Acme", hora: "14:16" },
      qrVigente: true, total: 4, cierraMs: ahora + 600_000, cerrada: false,
    }),
    qr: async () => true,
    ahora: () => ahora,
    esperar: () => () => undefined,
    pantallaCompleta: async (el) => {
      completa = el;
    },
    ventana: () => ({ ancho: 1366, alto: 768 }),
  });
  const salir = (): void => {
    completa = null;
    document.dispatchEvent(new Event("fullscreenchange"));
  };
  try {
    grande.abrir(null);
    document.querySelector<HTMLButtonElement>(".cpo-enlace-mandar")!.click();
    await Promise.resolve();
    await Promise.resolve();
    salir();
    expect(grande.abierta()).toBe(true);
    // Con el código agrandado, Escape sale de la pantalla completa y lo cierra a él: esta sigue.
    completa = document.body;
    document.dispatchEvent(new Event("fullscreenchange"));
    const codigo = document.createElement("dialog");
    codigo.className = "qr-grande";
    document.body.append(codigo);
    salir();
    expect(grande.abierta()).toBe(true);
    codigo.remove();
    // Volver a la pantalla completa y salir a mano sí la cierra, como siempre.
    completa = document.body;
    document.dispatchEvent(new Event("fullscreenchange"));
    salir();
    expect(grande.abierta()).toBe(false);
  } finally {
    grande.cerrar();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "fullscreenElement");
  }
});

it("al cerrarla, el foco vuelve al botón que la abrió, que ya no está apagado", async () => {
  const ahora = Date.now();
  document.body.innerHTML = `<main id="pagina"><button id="en-grande">En grande</button></main>`;
  const boton = document.getElementById("en-grande") as HTMLButtonElement, pagina = document.getElementById("pagina") as HTMLElement;
  const soltar = cuidarLoTapado();
  const grande = crearPantallaGrande({
    tx: (clave) => TEXTOS_SALA_CAMPANA.es[clave] ?? String(T.es[clave]),
    idioma: () => "es",
    datos: () => ({ campana: campanaDeEjemplo(ahora), enlace: "", paraMandar: null, qrVigente: false, total: 4, cierraMs: ahora + 600_000, cerrada: false }),
    qr: async () => true,
    ahora: () => ahora,
    esperar: () => () => undefined,
    pantallaCompleta: async () => undefined,
    ventana: () => ({ ancho: 1366, alto: 768 }),
  });
  try {
    grande.abrir(boton);
    expect(despiertaPedida()).toBe(true);
    await vi.waitFor(() => expect(pagina.hasAttribute("inert")).toBe(true));
    // El navegador no enfoca nada adentro de lo apagado, y acá sí: se mira cómo estaba la página en el momento del foco.
    const apagada: boolean[] = [];
    boton.addEventListener("focus", () => apagada.push(boton.closest("[inert]") !== null));
    grande.cerrar();
    expect(despiertaPedida()).toBe(false);
    expect(apagada).toEqual([false]);
    expect(document.activeElement).toBe(boton);
  } finally {
    grande.cerrar();
    soltar();
    document.body.replaceChildren();
  }
});

/** Las medidas de la pantalla grande: el QR tan grande como entre en cada tamaño de ventana. */
describe("el lado del QR de la pantalla grande", () => {
  it("en un proyector de 1920 por 1080 llega a 920 px", () => {
    expect(ladoDelQr(1920, 1080)).toBe(920);
  });

  it("en una laptop de 1366 por 768 llega a 643 px, el menor entre el alto libre y la mitad del ancho", () => {
    expect(ladoDelQr(1366, 768)).toBe(643);
  });

  it("en un celular de pie ocupa el ancho menos el margen", () => {
    expect(ladoDelQr(390, 844)).toBe(358);
    expect(ladoDelQr(360, 640)).toBe(328);
  });

  it("en un celular acostado cabe a lo alto y no obliga a hacer scroll", () => {
    expect(conDosColumnas(844, 390)).toBe(true);
    expect(ladoDelQr(844, 390)).toBe(280);
  });

  it("en una ventana cuadrada de 700 reparte dos columnas, igual que la hoja de estilos con ancho igual a alto", () => {
    expect(conDosColumnas(700, 700)).toBe(true);
    expect(ladoDelQr(700, 700)).toBe(310);
  });

  it("en un proyector viejo de 800 por 600 reparte dos columnas y entra entero", () => {
    expect(conDosColumnas(800, 600)).toBe(true);
    expect(ladoDelQr(800, 600)).toBe(360);
  });

  it("una ventana angosta de escritorio queda en una columna y mide por el alto también", () => {
    expect(conDosColumnas(600, 900)).toBe(false);
    expect(ladoDelQr(600, 500)).toBe(468);
  });

  it("nunca baja de 160 px", () => {
    expect(ladoDelQr(200, 150)).toBe(160);
  });
});

describe("llenar los huecos de un texto", () => {
  it("cambia cada hueco por su valor y deja los que no conoce", () => {
    expect(rellenar("Cierra a las {hora}. {n} pedidos. {otro}", { hora: "17:00", n: 3 })).toBe("Cierra a las 17:00. 3 pedidos. {otro}");
  });
});
