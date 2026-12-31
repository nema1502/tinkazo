// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La línea de Ver detalle de un error (`detalle-error.ts`) unía sus partes con el punto medio, que no va en lo que se
 * ve en pantalla. Ahora las une con una barra.
 */

vi.mock("./anchor", () => ({ anchorErrorText: async () => "", cuentaPatrocinada: async () => false }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => null }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => false }));

describe("la línea del detalle de un error", () => {
  it("separa sus partes con una barra, sin el punto medio", async () => {
    const { lineaDelError } = await import("./detalle-error");
    const linea = await lineaDelError(new Error("boom"), "sello");
    expect(linea).not.toContain("·");
    expect(linea.split(" / ").length).toBeGreaterThanOrEqual(6);
    expect(linea).toContain(" / sello / ");
  });
});

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("mandar el detalle a Tinkazo", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("junto a Copiar hay un enlace con ícono y nombre que abre el correo con el asunto y el detalle", async () => {
    const { ponerDetalle, enlaceDeError } = await import("./detalle-error");
    const { T } = await import("../i18n");
    document.body.innerHTML = '<p id="st"></p>';
    const status = document.getElementById("st") as HTMLElement;
    const linea = "2026-01-01T00:00:00Z / sello / testnet / sin-cuenta / errSello / E1";
    ponerDetalle(status, linea);
    const caja = document.getElementById("st-detalle") as HTMLElement;
    const copiar = caja.querySelector<HTMLButtonElement>("button");
    const mandar = caja.querySelector<HTMLAnchorElement>("a");
    expect(copiar?.textContent).toBe(T.es.errCopiar as string);
    expect(mandar).not.toBeNull();
    expect(mandar!.dataset.ico).toBe("correo");
    expect(mandar!.textContent).toBe(T.es.errMandar as string);
    expect(mandar!.classList.contains("mini")).toBe(true);
    expect(mandar!.classList.contains("solo-ico")).toBe(false);
    expect(mandar!.getAttribute("aria-label")).toBe(T.es.errMandar as string);
    expect(mandar!.getAttribute("title")).toBe(T.es.errMandar as string);
    const esperado =
      `mailto:hola@tinkazo.app?subject=${encodeURIComponent(T.es.errAsunto as string)}&body=${encodeURIComponent(linea)}`;
    expect(mandar!.getAttribute("href")).toBe(esperado);
    expect(enlaceDeError(linea)).toBe(esperado);
    expect(copiar!.parentElement).toBe(mandar!.parentElement);
    expect(copiar!.parentElement?.className).toBe("txdetalle-acciones");
  });

  it("los textos nuevos existen en los dos idiomas, sin signos que no van", async () => {
    const { T } = await import("../i18n"), { textosDeRearmar } = await import("./rebuild-textos");
    const claves = [
      "errMandar",
      "errAsunto",
      "histRebuildLabel",
      "histRebuildFile",
      "histRebuildFileBad",
      "histRebuildFail",
      "histRebuildNote",
      "histRebuildBad",
      "histRebuildNoSe",
      "histRebuildBuscando",
      "errMandarAyuda",
    ] as const;
    // Punto y coma, comillas angulares, punto medio, rayas y flechas.
    const prohibidos = /[;\u00ab\u00bb\u00b7\u2014\u2013\u2190-\u21ff\u27f0-\u27ff\u2900-\u297f\u2b00-\u2bff]/;
    for (const l of ["es", "en"] as const) {
      const L = { ...T[l], ...textosDeRearmar(l) };
      // Los que dependen de un número salen con los casos que se ven.
      const textos: [string, unknown][] = [
        ...claves.map((clave): [string, unknown] => [clave, (L as Record<string, unknown>)[clave]]),
        ...[1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map((k): [string, unknown] => [`prizeSugerencias(${k})`, L.prizeSugerencias(k)]),
        ...[[1, 3], [4, 1], [4, 3]].map(([n, m]): [string, unknown] => [`histRebuildCount(${n}, ${m})`, L.histRebuildCount(n ?? 0, m ?? 0)]),
      ];
      for (const [nombre, texto] of textos) {
        expect(typeof texto, `${l}.${nombre}`).toBe("string");
        expect(texto, `${l}.${nombre}`).not.toMatch(prohibidos);
        if (l === "en") expect(texto, `${l}.${nombre}`).not.toMatch(/[^\x00-\x7f]/);
      }
    }
  });

  it("al tocar Mandar a Tinkazo queda dicho a dónde escribir, por si el equipo no tiene programa de correo", async () => {
    const { ponerDetalle } = await import("./detalle-error");
    const { T } = await import("../i18n");
    document.body.innerHTML = '<p id="st"></p>';
    ponerDetalle(document.getElementById("st") as HTMLElement, "2026-01-01T00:00:00Z / sello / testnet / sin-cuenta / errSello / E1");
    const caja = document.getElementById("st-detalle") as HTMLElement;
    const ayuda = caja.querySelector<HTMLElement>(".txdetalle-ayuda")!;
    expect(ayuda.getAttribute("role")).toBe("status");
    expect(ayuda.textContent).toBe("");
    const mandar = caja.querySelector<HTMLAnchorElement>("a")!;
    // jsdom no sigue enlaces de correo: el clic solo se anota.
    mandar.addEventListener("click", (e) => e.preventDefault());
    const { setLang } = await import("../i18n");
    vi.useFakeTimers();
    mandar.click();
    vi.advanceTimersByTime(1000);
    expect(ayuda.textContent).toBe("");
    expect(ayuda.dataset.i).toBeUndefined();
    vi.advanceTimersByTime(1000);
    expect(ayuda.textContent).toBe(T.es.errMandarAyuda as string);
    expect(ayuda.textContent).toContain("hola@tinkazo.app");
    try {
      setLang("en");
      expect(ayuda.textContent).toBe(T.en.errMandarAyuda);
      mandar.click();
      setLang("es");
      expect(ayuda.textContent).toBe("");
      expect(ayuda.dataset.i).toBeUndefined();
      vi.advanceTimersByTime(2000);
      expect(ayuda.textContent).toBe(T.es.errMandarAyuda);
    } finally {
      setLang("es");
    }
  });

  it.each([["un cartel del sistema le saca el foco, ofrece la ayuda", "blur"], ["se sale de la página, no la ofrece al volver", "visibilitychange"]])("si %s", async (_, evento) => {
    const { T } = await import("../i18n");
    const { ponerDetalle } = await import("./detalle-error");
    vi.useFakeTimers();
    document.body.innerHTML = '<p id="st"></p>';
    ponerDetalle(document.getElementById("st")!, "E1");
    const mandar = document.querySelector("a")!;
    const ayuda = document.querySelector<HTMLElement>(".txdetalle-ayuda")!;
    mandar.addEventListener("click", (e) => e.preventDefault());
    mandar.click();
    vi.advanceTimersByTime(1000);
    mandar.click();
    if (evento === "blur") window.dispatchEvent(new Event(evento));
    else {
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      document.dispatchEvent(new Event(evento));
      hidden.mockReturnValue(false);
    }
    vi.advanceTimersByTime(3000);
    expect(ayuda.textContent).toBe(evento === "blur" ? T.es.errMandarAyuda : "");
    expect(ayuda.dataset.i).toBe(evento === "blur" ? "errMandarAyuda" : undefined);
  });

  it("el botón para mandar y el de copiar están en la caja de acciones y tienen la clase que les da el tamaño", async () => {
    const { ponerDetalle } = await import("./detalle-error");
    document.body.innerHTML = '<p id="st"></p>';
    const status = document.getElementById("st") as HTMLElement;
    ponerDetalle(status, "2026-01-01T00:00:00Z / sello / testnet / sin-cuenta / errSello / E1");
    const acciones = document.querySelector(".txdetalle-acciones") as HTMLElement;
    const copiar = acciones.querySelector<HTMLButtonElement>("button")!;
    const mandar = acciones.querySelector<HTMLAnchorElement>("a")!;
    expect(copiar.classList.contains("mini")).toBe(true);
    expect(mandar.classList.contains("mini")).toBe(true);
    expect(mandar.classList.contains("solo-ico")).toBe(false);
    expect(acciones.contains(copiar)).toBe(true);
    expect(acciones.contains(mandar)).toBe(true);
  });

  it("al cambiar de idioma el enlace recalcula el asunto del correo", async () => {
    const { ponerDetalle } = await import("./detalle-error");
    const { setLang, T } = await import("../i18n");
    setLang("es");
    document.body.innerHTML = '<p id="st"></p>';
    const status = document.getElementById("st") as HTMLElement;
    ponerDetalle(status, "2026-01-01T00:00:00Z / sello / testnet / sin-cuenta / errSello / E1");
    const mandar = document.querySelector<HTMLAnchorElement>("#st-detalle a")!;
    try {
      expect(mandar.getAttribute("href")).toContain(encodeURIComponent(T.es.errAsunto as string));
      setLang("en");
      mandar.dispatchEvent(new Event("focus"));
      expect(mandar.getAttribute("href")).toContain(encodeURIComponent(T.en.errAsunto as string));
    } finally {
      setLang("es");
    }
  });

  it("si no entra ni la primera línea, avisa en inglés sin cortar un carácter ni pasarse del tope", async () => {
    const { enlaceDeError } = await import("./detalle-error");
    const { setLang } = await import("../i18n");
    try {
      setLang("en");
      const cuerpo = (linea: string) => enlaceDeError(linea).split("&body=")[1]!;
      expect(cuerpo("a".repeat(1400))).toBe("a".repeat(1400));
      const largo = cuerpo("🌍".repeat(200));
      expect(largo.length).toBeLessThanOrEqual(1400);
      expect(decodeURIComponent(largo)).toMatch(/^🌍+\n\(more in Copy\)$/u);
    } finally {
      setLang("es");
    }
  });

  it("con un registro largo el cuerpo del correo no pasa del largo que cortan los clientes", async () => {
    const { ponerDetalle } = await import("./detalle-error");
    const { anotar, olvidarRegistro, registroParaCopiar } = await import("../stellar/registro-red");
    document.body.innerHTML = '<p id="st"></p>';
    const status = document.getElementById("st") as HTMLElement;
    olvidarRegistro();
    for (let i = 0; i < 8; i++) {
      anotar(
        {
          red: "testnet",
          rpc: "soroban-testnet.stellar.org",
          paso: "sellar",
          caso: "rpc-caido",
          nivel: "rojo",
          ms: 1200,
          ledger: 1234567,
          protocolo: 27,
          accion: "reintentar con otra fuente de comision y revisar el saldo de la cuenta",
          final: "la red no contesto despues de varios intentos seguidos",
        },
        1_700_000_000_000 + i * 60_000,
      );
    }
    const registro = registroParaCopiar(8);
    expect(registro.length).toBeGreaterThan(1000);
    ponerDetalle(status, registro);
    const mandar = document.querySelector<HTMLAnchorElement>("#st-detalle a")!;
    const href = mandar.getAttribute("href")!;
    expect(href.length).toBeLessThan(2000);
    const cuerpo = decodeURIComponent(href.split("&body=")[1] ?? "");
    expect(cuerpo.length).toBeGreaterThan(0);
    const aviso = "\n(sigue en Copiar)";
    expect(cuerpo.endsWith(aviso)).toBe(true);
    const incluido = cuerpo.slice(0, -aviso.length);
    expect(incluido.length).toBeGreaterThan(0);
    expect(registro.startsWith(incluido + "\n")).toBe(true);
    expect(encodeURIComponent(cuerpo).length).toBeLessThanOrEqual(1400);
    // Lo que no entra en el correo sigue entero en el detalle y en Copiar.
    expect(document.querySelector("#st-detalle code")?.textContent).toBe(registro);
    olvidarRegistro();
  });
});
