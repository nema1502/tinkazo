// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { pintarQr } = vi.hoisted(() => ({ pintarQr: vi.fn(async (_img: HTMLImageElement, _texto: string, _ancho?: number, _fijo?: boolean, _exigirLegible?: boolean) => true) }));
vi.mock("./qr", () => ({ pintarQr }));

import { type OrdenDePago, memoIdDe } from "../stellar/alta-api";
import { setLang, t } from "../i18n";
import { DESTINO_DE_PRUEBA, enlaceDePagoDePrueba } from "./ayuda-de-pruebas-pago";
import { ESPERA_DE_LA_APP_MS, abrirPuedeSerPrincipal, armarPanelDePago, marcarElPie, panelDeLaOrden } from "./pago-panel";
import { type PanelDePago, comoPagar, marcarSinForma, montoQueFalta, panelDe } from "./pago-vista";

/**
 * Los datos para pagar, en pantalla: a qué cuenta, cuánto y con qué nota, cada uno con «Copiar»; el QR del enlace de
 * pago y «Abrir en mi app de pagos». Todo sale del panel (que sale de la orden) tal cual: lo que se copia es exactamente
 * lo que mandó el servidor, y el sitio no arma ningún dato por su cuenta.
 */

const PANEL: PanelDePago = {
  correo: "a•••@gmail.com",
  destino: DESTINO_DE_PRUEBA,
  cuentaCorta: "GBRP…OX2H",
  usdc: "2.5",
  monto: "2,50",
  nota: "tk:o:ABCD2345",
  memoId: memoIdDe("ABCD2345") as string,
  enlace: enlaceDePagoDePrueba({ destino: DESTINO_DE_PRUEBA, usdc: "2.5", nota: "tk:o:ABCD2345" }),
  vence: Date.UTC(2026, 10, 14),
  detalles: [{ clave: "pagoParaCuenta", vars: { correo: "a•••@gmail.com" } }, { clave: "pagoSirve" }, { clave: "pagoDeMas" }],
};

let copiado: string[] = [];

beforeEach(() => {
  setLang("es");
  copiado = [];
  pintarQr.mockClear();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async (x: string) => void copiado.push(x)) } });
  document.body.innerHTML = "";
});
afterEach(() => {
  if (PANEL.enlace) marcarSinForma(PANEL.enlace, false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  segundoPlano(false);
});

/** La página a la vista o en segundo plano, como la deja el celular cuando otra app toma el enlace. */
function segundoPlano(si: boolean): void {
  if (si) Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  else delete (document as { visibilityState?: unknown }).visibilityState;
}

/** Un aparato táctil (el celular) o uno con mouse (la compu), como lo mira `esCelular()` de `mandar.ts`. */
function aparato(celular: boolean): void {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: celular && q === "(pointer: coarse)", media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }));
}

const valor = (el: HTMLElement, dato: string): string => el.querySelector(`[data-dato="${dato}"]`)?.textContent ?? "";
const copiar = (el: HTMLElement, dato: string): HTMLButtonElement => el.querySelector(`[data-copiar="${dato}"]`) as HTMLButtonElement;

describe("el panel del pago", () => {
  it("la moneda como dato, el monto con su moneda, la nota y la cuenta corta, en ese orden y de la orden tal cual", () => {
    const el = armarPanelDePago(PANEL);
    const datos = el.querySelector('details[data-pago="datos"]') as HTMLElement;
    expect([...datos.querySelectorAll(":scope > .pago-dato .pago-et")].map((x) => x.textContent)).toEqual(["Moneda", t("pagoMonto"), t("compraNotaRotulo"), t("pagoCuenta")]);
    // La moneda, a la vista y sin Copiar: es la única pantalla que la nombra, porque con otra el dinero se pierde.
    expect(valor(el, "moneda")).toBe("USDC en Stellar");
    expect(copiar(el, "moneda")).toBeNull();
    expect(valor(el, "monto")).toBe("2,50 USDC");
    expect(valor(el, "nota")).toBe(PANEL.nota);
    // La cuenta va corta a la vista: nadie la tipea, se copia entera.
    expect(valor(el, "destino")).toBe("GBRP…OX2H");
  });

  it("lo que rellena un hueco va tal cual: un valor con signo de dólar no se interpreta", () => {
    const el = armarPanelDePago({ ...PANEL, detalles: [{ clave: "pagoParaCuenta", vars: { correo: "a$&b" } }] });
    const detalle = el.querySelector(".pago-detalle");
    expect(detalle?.textContent).toBe(t("pagoParaCuenta").split("{correo}").join("a$&b"));
    expect(detalle?.textContent).toContain("a$&b");
    expect(detalle?.textContent).not.toContain("a{correo}b");
  });

  it("la línea de ayuda es la de pagar desde tu app, sin la moneda: la moneda va como dato", () => {
    for (const k of ["compraAppLinea", "compraAppLineaCelular", "compraAppLineaCompu"]) {
      for (const l of ["es", "en"] as const) {
        setLang(l);
        expect(t(k), `${l} ${k}`).not.toMatch(/USDC|Stellar/);
      }
    }
    setLang("es");
  });

  it("el QR del enlace y Abrir en mi app de pagos ya no van plegados en Más detalles", () => {
    for (const celular of [true, false]) {
      aparato(celular);
      const el = armarPanelDePago(PANEL);
      const mas = el.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]') as HTMLDetailsElement;
      expect(mas.querySelector("img.pago-qr, a[data-pago='app']"), String(celular)).toBeNull();
      expect(el.querySelector("a[data-pago='app']"), String(celular)).not.toBeNull();
    }
  });

  it("con el cambio ofrecido, Estoy en Bolivia va primero, antes de los datos, y su toque lo atiende quien muestra el panel", () => {
    const alCambiar = vi.fn();
    const el = armarPanelDePago({ ...PANEL, cambio: { clave: "compraEstoy" } }, { alCambiar });
    const primero = el.firstElementChild as HTMLElement;
    expect(primero.dataset.pago).toBe("cambio");
    expect(primero.textContent).toBe(t("compraEstoy"));
    // Sin decir que va en la hoja, el estilo de siempre. En la hoja, un botón de tono, y Más detalles con su ícono.
    expect(primero.className).toBe("cl-texto pago-cambio");
    expect(el.querySelector<HTMLElement>('details[data-pago="detalles"] > summary')?.dataset.ico).toBeUndefined();
    const enHoja = armarPanelDePago({ ...PANEL, cambio: { clave: "compraEstoy" } }, { alCambiar, enHoja: true });
    expect((enHoja.firstElementChild as HTMLElement).className).toBe("hoja-tono pago-cambio");
    expect(enHoja.querySelector<HTMLElement>('details[data-pago="detalles"] > summary')?.dataset.ico).toBe("mas");
    primero.click();
    expect(alCambiar).toHaveBeenCalledTimes(1);
    // Sin el cambio, o sin quien lo atienda, no hay enlace.
    expect(armarPanelDePago(PANEL, { alCambiar }).querySelector('[data-pago="cambio"]')).toBeNull();
    expect(armarPanelDePago({ ...PANEL, cambio: { clave: "compraEstoy" } }).querySelector('[data-pago="cambio"]')).toBeNull();
  });

  it("cada «Copiar» copia exactamente lo del servidor, y lo dice en el botón un momento", async () => {
    vi.useFakeTimers();
    const el = armarPanelDePago(PANEL);
    document.body.append(el);
    for (const [dato, esperado] of [
      ["destino", PANEL.destino],
      ["monto", "2.5"],
      ["nota", PANEL.nota],
    ] as const) {
      const b = copiar(el, dato);
      expect(b.textContent).toBe(t("pagoCopiar"));
      b.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(copiado.at(-1)).toBe(esperado);
      expect(b.textContent).toBe(t("pagoCopiado"));
      await vi.advanceTimersByTimeAsync(3000);
      expect(b.textContent).toBe(t("pagoCopiar"));
    }
  });

  it("sin permiso para copiar, deja elegido el dato para copiarlo a mano", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async () => Promise.reject(new Error("no"))) } });
    const el = armarPanelDePago(PANEL);
    document.body.append(el);
    copiar(el, "nota").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(String(window.getSelection())).toBe(PANEL.nota);
    expect(copiar(el, "nota").textContent).toBe(t("pagoCopiar"));
  });

  it("el QR y «Abrir en mi app de pagos» llevan el enlace de pago del servidor, sin tocarlo", () => {
    const el = armarPanelDePago(PANEL);
    expect(pintarQr).toHaveBeenCalledTimes(1);
    expect(pintarQr.mock.calls[0]?.[1]).toBe(PANEL.enlace);
    const a = el.querySelector<HTMLAnchorElement>("a[data-pago='app']");
    expect(a?.getAttribute("href")).toBe(PANEL.enlace);
    expect(a?.textContent).toBe(t("pagoAbrirApp"));
    expect(el.querySelector("img")?.getAttribute("alt")).toBe(t("pagoQrAlt"));
  });

  it("si el QR no se puede dibujar, no queda un recuadro roto", async () => {
    pintarQr.mockResolvedValueOnce(false);
    const el = armarPanelDePago(PANEL);
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("a[data-pago='app']")).not.toBeNull();
  });

  it("la nota numérica de la orden va plegada en Más detalles, con su Copiar y cuándo usarla", async () => {
    const el = armarPanelDePago(PANEL);
    const mas = el.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]') as HTMLDetailsElement;
    // Plegada: cerrada de entrada, y no entre los datos a la vista.
    expect(mas.open).toBe(false);
    expect(el.querySelector(":scope > .pago-dato [data-dato='memoId']")).toBeNull();
    // La fila existe dentro de Más detalles, con su rótulo y el memoId de la orden tal cual.
    const fila = el.querySelector('[data-dato="memoId"]')?.closest(".pago-dato") as HTMLElement;
    expect(fila).toBeTruthy();
    expect(mas.contains(fila)).toBe(true);
    expect(fila.querySelector(".pago-et")?.textContent).toBe(t("pagoMemoNumRotulo"));
    expect(valor(el, "memoId")).toBe(PANEL.memoId);
    // La línea corta de cuándo usarla, justo después de la fila.
    const uso = fila.nextElementSibling as HTMLElement;
    expect(uso.tagName).toBe("P");
    expect(uso.textContent).toBe(t("pagoMemoNumUso"));
    // Su Copiar copia exactamente el memoId de la orden, y lo dice en el botón un momento.
    document.body.append(el);
    copiar(el, "memoId").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(copiado.at(-1)).toBe(PANEL.memoId);
    expect(copiar(el, "memoId").textContent).toBe(t("pagoCopiado"));
    // En inglés, su rótulo y su línea en inglés.
    setLang("en");
    const en = armarPanelDePago(PANEL);
    const enFila = en.querySelector('[data-dato="memoId"]')?.closest(".pago-dato") as HTMLElement;
    expect(enFila.querySelector(".pago-et")?.textContent).toBe(t("pagoMemoNumRotulo"));
    expect(enFila.nextElementSibling?.textContent).toBe(t("pagoMemoNumUso"));
    setLang("es");
  });

  it("el memoId entra en la clave del panel: si cambia, se arma de nuevo", () => {
    const a = panelDeLaOrden(null, PANEL, "es");
    expect(a.orden).toContain(PANEL.memoId);
    const b = panelDeLaOrden(a, { ...PANEL, memoId: "999999" }, "es");
    expect(b.el).not.toBe(a.el);
    expect(valor(b.el, "memoId")).toBe("999999");
  });

  it("cada «Copiar» dice qué copia a quien no ve la pantalla, y ningún botón nombra una moneda ni una red", () => {
    const el = armarPanelDePago(PANEL);
    document.body.append(el);
    for (const dato of ["destino", "monto", "nota", "memoId"]) {
      const b = copiar(el, dato) as HTMLButtonElement;
      const id = b.getAttribute("aria-describedby") ?? "";
      expect(document.getElementById(id)?.textContent?.trim(), dato).toBeTruthy();
    }
    for (const b of el.querySelectorAll("button, a")) expect(b.textContent ?? "").not.toMatch(/\b(USDC|XLM|Stellar|memo|token|hash)\b/i);
  });

  it("lo que no hace falta para pagar va plegado en Más detalles, cerrado, con sus datos puestos", () => {
    const el = armarPanelDePago(PANEL);
    const mas = el.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]');
    expect(mas?.open).toBe(false);
    expect(mas?.querySelector("summary")?.textContent).toBe(t("pagoMasDetalles"));
    expect([...(mas?.querySelectorAll("p.pago-detalle") ?? [])].map((p) => p.textContent)).toEqual(["Este pago es para la cuenta a•••@gmail.com.", t("pagoSirve"), t("pagoDeMas"), t("pagoMemoNumUso")]);
    // Sin nada más para plegar, el pliegue igual lleva la nota numérica, y nunca el QR ni Abrir en mi app de pagos.
    const sinCasos = armarPanelDePago({ ...PANEL, detalles: [] }).querySelector('details[data-pago="detalles"]') as HTMLElement;
    expect(sinCasos.querySelector('[data-dato="memoId"]')).not.toBeNull();
    expect(sinCasos.querySelector("a[data-pago='app'], img.pago-qr")).toBeNull();
  });

  it("en inglés, sus rótulos en inglés", () => {
    setLang("en");
    const el = armarPanelDePago({ ...PANEL, monto: "2.50" });
    expect(el.textContent).toContain(t("pagoCuenta"));
    expect(valor(el, "monto")).toBe("2.50 USDC");
    expect(valor(el, "moneda")).toBe("USDC on Stellar");
    expect(el.textContent).toContain("Memo");
    expect(copiar(el, "destino").textContent).toBe(t("pagoCopiar"));
    setLang("es");
  });
});

describe("el panel de una orden se reusa mientras nada cambie", () => {
  const abierto = (el: HTMLElement): boolean => (el.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement).open;

  it("con lo mismo, devuelve el mismo panel y no arma otro ni vuelve a pedir el QR", () => {
    const a = panelDeLaOrden(null, PANEL, "es");
    const b = panelDeLaOrden(a, { ...PANEL }, "es");
    expect(b).toBe(a);
    expect(b.el).toBe(a.el);
    expect(pintarQr).toHaveBeenCalledTimes(1);
  });

  it("si se suman casos a Más detalles, arma el panel de nuevo con ellos y deja Más detalles como estaba", () => {
    const a = panelDeLaOrden(null, PANEL, "es");
    (a.el.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement).open = true;
    const conCasos = { ...PANEL, detalles: [...PANEL.detalles, { clave: "pagoOtraMoneda" }, { clave: "pagoOtraNotaEnviada" }] };
    const b = panelDeLaOrden(a, conCasos, "es");
    expect(b.el).not.toBe(a.el);
    expect(b.el.textContent).toContain(t("pagoOtraMoneda"));
    expect(b.el.textContent).toContain(t("pagoOtraNotaEnviada"));
    expect(abierto(b.el)).toBe(true);
    // Y con los casos ya puestos, vuelve a ser el mismo.
    expect(panelDeLaOrden(b, { ...conCasos }, "es")).toBe(b);
  });

  it("Más detalles cerrado sigue cerrado, y con otra orden empieza cerrado", () => {
    const a = panelDeLaOrden(null, PANEL, "es");
    const b = panelDeLaOrden(a, { ...PANEL, detalles: [...PANEL.detalles, { clave: "pagoOtraMoneda" }] }, "es");
    expect(abierto(b.el)).toBe(false);
    (b.el.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement).open = true;
    const otra = panelDeLaOrden(b, { ...PANEL, nota: "tk:o:WXYZ2345", enlace: "web+stellar:pay?memo=tk%3Ao%3AWXYZ2345" }, "es");
    expect(otra.el).not.toBe(b.el);
    expect(otra.el.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:WXYZ2345");
    expect(abierto(otra.el)).toBe(false);
  });

  it("al cambiar el idioma arma el panel de nuevo, en el idioma nuevo", () => {
    const a = panelDeLaOrden(null, PANEL, "es");
    setLang("en");
    const b = panelDeLaOrden(a, PANEL, "en");
    expect(b.el).not.toBe(a.el);
    expect(valor(b.el, "moneda")).toBe("USDC on Stellar");
    setLang("es");
  });

  it("el renglón del saldo entra en lo que reconoce el panel: con otro saldo, arma de nuevo y muestra el nuevo", () => {
    const conSaldo: PanelDePago = { ...PANEL, saldo: { clave: "pagoSaldoCorto", vars: { tiene: "1,50", falta: "1,50" } } };
    const a = panelDeLaOrden(null, conSaldo, "es");
    expect(a.el.querySelector('[data-pago="saldo"]')?.textContent).toContain("Tenés 1,50 dólares digitales, faltan 1,50");
    // La misma orden, con el saldo recargado desde otra app: la clave cambia y el panel se arma con lo nuevo.
    const conMasSaldo: PanelDePago = { ...conSaldo, saldo: { clave: "pagoSaldoCorto", vars: { tiene: "2,50", falta: "0,50" } } };
    const b = panelDeLaOrden(a, conMasSaldo, "es");
    expect(b.el).not.toBe(a.el);
    expect(b.el.querySelector('[data-pago="saldo"]')?.textContent).toContain("Tenés 2,50 dólares digitales, faltan 0,50");
  });

  it("con el mismo saldo y la misma orden devuelve el mismo panel: nunca queda otro", () => {
    const conSaldo: PanelDePago = { ...PANEL, saldo: { clave: "pagoSaldoCorto", vars: { tiene: "1,50", falta: "1,50" } } };
    const a = panelDeLaOrden(null, conSaldo, "es");
    const b = panelDeLaOrden(a, { ...conSaldo }, "es");
    expect(b).toBe(a);
    expect(b.el).toBe(a.el);
    expect(pintarQr).toHaveBeenCalledTimes(1);
  });
});

describe("el monto de un pago a medias", () => {
  const CUENTA = DESTINO_DE_PRUEBA;
  /** Una orden de 50 sorteos por 25 dólares, con el enlace como lo arma el servidor. */
  const ORDEN: OrdenDePago = {
    id: "ABCD2345",
    producto: "sorteo",
    usdc: "25",
    sorteos: 50,
    destino: CUENTA,
    nota: "tk:o:ABCD2345",
    memoId: memoIdDe("ABCD2345") as string,
    enlace: enlaceDePagoDePrueba({ destino: CUENTA, usdc: "25", nota: "tk:o:ABCD2345" }),
    vence: Date.UTC(2026, 10, 14),
  };
  const LLEGARON_040 = { recibido: "0.4", total: "25" };
  const cantidadDelEnlace = (e: string | null): string | null => new URLSearchParams((e ?? "").slice("web+stellar:pay?".length)).get("amount");

  it("con un pago a medias el panel no lleva el renglón del saldo aunque se lo pasen: diría otro faltante que el Monto", () => {
    const corto = { clave: "pagoSaldoCorto", vars: { tiene: "3", falta: "22" } };
    const conPago = panelDe(ORDEN, "a•••@gmail.com", "es", corto, false, false, LLEGARON_040);
    expect(conPago.saldo).toBeUndefined();
    expect("saldo" in conPago).toBe(false);
    expect(conPago.usdc).toBe("24.6");
    // Lo armado tampoco lo pinta.
    expect(armarPanelDePago(conPago).querySelector('[data-pago="saldo"]')).toBeNull();
    // Sin pago a medias, el renglón se queda: nada llegó, o lo que llegó ya cubre el total.
    for (const falta of [null, undefined, { recibido: "0", total: "25" }, { recibido: "25", total: "25" }]) {
      const sin = panelDe(ORDEN, "a•••@gmail.com", "es", corto, false, false, falta);
      expect(sin.saldo, JSON.stringify(falta)).toEqual(corto);
      expect(armarPanelDePago(sin).querySelector('[data-pago="saldo"]'), JSON.stringify(falta)).not.toBeNull();
    }
  });

  it("con una parte llegada, el panel dice lo que falta: el monto a la vista, lo que copia y el enlace", async () => {
    const p = panelDe(ORDEN, "a•••@gmail.com", "es", null, false, false, LLEGARON_040);
    expect(p.usdc).toBe("24.6");
    expect(p.monto).toBe("24,60");
    expect(cantidadDelEnlace(p.enlace)).toBe("24.6");
    const el = armarPanelDePago(p);
    document.body.append(el);
    expect(valor(el, "monto")).toBe("24,60 USDC");
    copiar(el, "monto").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(copiado.at(-1)).toBe("24.6");
    // El QR y Abrir en mi app de pagos llevan lo que falta, no el total.
    expect(cantidadDelEnlace(pintarQr.mock.calls.at(-1)?.[1] ?? null)).toBe("24.6");
    expect(cantidadDelEnlace(el.querySelector("a[data-pago='app']")?.getAttribute("href") ?? null)).toBe("24.6");
    // La cuenta, la nota y el activo no se tocan.
    expect(p.destino).toBe(CUENTA);
    expect(p.nota).toBe("tk:o:ABCD2345");
    expect(new URLSearchParams((p.enlace ?? "").slice("web+stellar:pay?".length)).get("memo")).toBe("tk:o:ABCD2345");
  });

  it("en inglés, el monto con punto", () => {
    setLang("en");
    const p = panelDe(ORDEN, "", "en", null, false, false, LLEGARON_040);
    expect(valor(armarPanelDePago(p), "monto")).toBe("24.60 USDC");
    expect(p.usdc).toBe("24.6");
    setLang("es");
  });

  it("sin una parte llegada, todo como hoy: el total de la orden y su enlace, tal cual", async () => {
    for (const falta of [undefined, null]) {
      const p = panelDe(ORDEN, "", "es", null, false, false, falta);
      expect(p.usdc, String(falta)).toBe("25");
      expect(p.monto).toBe("25");
      expect(p.enlace).toBe(ORDEN.enlace);
    }
    // Nada llegado no es un pago a medias.
    expect(montoQueFalta({ recibido: "0", total: "25" })).toBeNull();
    expect(panelDe(ORDEN, "", "es", null, false, false, { recibido: "0", total: "25" }).enlace).toBe(ORDEN.enlace);
  });

  it("con lo recibido igual o mayor que el total, o ilegible, no inventa un monto cero ni negativo: queda el total", () => {
    for (const recibido of ["25", "25.0000000", "30", "x", "-1"]) {
      expect(montoQueFalta({ recibido, total: "25" }), recibido).toBeNull();
      const p = panelDe(ORDEN, "", "es", null, false, false, { recibido, total: "25" });
      expect(p.usdc, recibido).toBe("25");
      expect(p.enlace, recibido).toBe(ORDEN.enlace);
    }
  });

  it("lo que falta se escribe sin ceros de más, con hasta siete decimales", () => {
    expect(montoQueFalta({ recibido: "0.4", total: "25" })).toBe("24.6");
    expect(montoQueFalta({ recibido: "5", total: "25" })).toBe("20");
    expect(montoQueFalta({ recibido: "24", total: "25" })).toBe("1");
    expect(montoQueFalta({ recibido: "24.9999999", total: "25" })).toBe("0.0000001");
    expect(montoQueFalta({ recibido: "0.1000000", total: "0.50" })).toBe("0.4");
    expect(montoQueFalta({ recibido: "4.5", total: "9" })).toBe("4.5");
    expect(montoQueFalta(null)).toBeNull();
  });

  it("si el enlace con lo que falta no se puede comprobar, no hay QR ni Abrir en mi app, y el monto sigue siendo lo que falta", () => {
    const conMas: OrdenDePago = { ...ORDEN, enlace: `${ORDEN.enlace}&callback=url%3Ahttps%3A%2F%2Fmalo.example` };
    const p = panelDe(conMas, "", "es", null, false, false, LLEGARON_040);
    expect(p.enlace).toBeNull();
    expect(p.usdc).toBe("24.6");
    pintarQr.mockClear();
    const el = armarPanelDePago(p);
    expect(valor(el, "monto")).toBe("24,60 USDC");
    expect(el.querySelector("img.pago-qr")).toBeNull();
    expect(el.querySelector("a[data-pago='app']")).toBeNull();
    expect(pintarQr).not.toHaveBeenCalled();
    // Los datos con su Copiar, y Más detalles con su contenido, siguen ahí.
    expect(copiar(el, "destino")).toBeTruthy();
    expect(el.querySelector('details[data-pago="detalles"]')).not.toBeNull();
  });

  it("nunca se ve un enlace con el total cuando ya llegó una parte", () => {
    for (const orden of [ORDEN, { ...ORDEN, enlace: "web+stellar:pay?destination=x&amount=25" }, { ...ORDEN, enlace: "https://malo.example" }]) {
      const p = panelDe(orden, "", "es", null, false, false, LLEGARON_040);
      expect(cantidadDelEnlace(p.enlace) === "25", orden.enlace).toBe(false);
    }
  });

  it("al llegar una parte, el panel se arma de nuevo con lo que falta y Más detalles queda como estaba", () => {
    const a = panelDeLaOrden(null, panelDe(ORDEN, "", "es"), "es");
    (a.el.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement).open = true;
    expect(valor(a.el, "monto")).toBe("25 USDC");
    const b = panelDeLaOrden(a, panelDe(ORDEN, "", "es", null, false, false, LLEGARON_040), "es");
    expect(b.el).not.toBe(a.el);
    expect(valor(b.el, "monto")).toBe("24,60 USDC");
    expect((b.el.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement).open).toBe(true);
    // Con lo mismo, el mismo panel; con otra cantidad llegada, otro.
    expect(panelDeLaOrden(b, panelDe(ORDEN, "", "es", null, false, false, { ...LLEGARON_040 }), "es")).toBe(b);
    expect(valor(panelDeLaOrden(b, panelDe(ORDEN, "", "es", null, false, false, { recibido: "5", total: "25" }), "es").el, "monto")).toBe("20 USDC");
  });
});

describe("pagar con un toque: en el celular se abre la app, en la compu se escanea el QR", () => {
  const datos = (el: HTMLElement): HTMLDetailsElement | null => el.querySelector<HTMLDetailsElement>('details[data-pago="datos"]');
  const app = (el: HTMLElement): HTMLAnchorElement | null => el.querySelector<HTMLAnchorElement>("a[data-pago='app']");

  it("en el celular, Abrir en mi app de pagos es la acción principal, arriba de los datos, y lleva el enlace del servidor tal cual", () => {
    aparato(true);
    const el = armarPanelDePago(PANEL);
    const a = app(el) as HTMLAnchorElement;
    // Lo primero del panel, y antes de los datos en el orden del foco.
    expect(el.firstElementChild).toBe(a);
    expect(a.getAttribute("href")).toBe(PANEL.enlace);
    expect(a.textContent).toBe(t("pagoAbrirApp"));
    expect(a.classList.contains("pago-app-principal")).toBe(true);
    expect(el.dataset.app).toBe("principal");
    // En el celular nadie escanea su propia pantalla: sin QR.
    expect(el.querySelector("img.pago-qr")).toBeNull();
    expect(pintarQr).not.toHaveBeenCalled();
    // Los datos con su Copiar, plegados de respaldo, con un resumen que lleva a la acción.
    const d = datos(el) as HTMLDetailsElement;
    expect(d.open).toBe(false);
    expect(d.querySelector("summary")?.textContent).toBe(t("pagoDatosSinApp"));
    for (const dato of ["moneda", "monto", "nota", "destino"]) expect(d.querySelector(`[data-dato="${dato}"]`), dato).not.toBeNull();
    expect(el.querySelector(":scope > .pago-dato")).toBeNull();
    expect(a.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("en el celular, si al tocar Abrir la página pasa a segundo plano, una app la tomó: Abrir pasa a secundaria y los datos siguen plegados", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    const a = app(el) as HTMLAnchorElement;
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
    // Todavía no se sabe si se abrió algo: sigue como estaba.
    expect(el.dataset.app).toBe("principal");
    expect(a.classList.contains("pago-app-principal")).toBe(true);
    vi.advanceTimersByTime(300);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    // Recién cuenta si sigue en la app pasada la espera: un vistazo a otra cosa no es una app abierta.
    expect(el.dataset.app).toBe("principal");
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("abierta");
    expect(a.classList.contains("pago-app-principal")).toBe(false);
    expect(a.getAttribute("href")).toBe(PANEL.enlace);
    // Al volver de la app, nada cambia: lo que sigue es Ya pagué y los datos siguen plegados.
    segundoPlano(false);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS * 2);
    expect(el.dataset.app).toBe("abierta");
    expect(datos(el)?.open).toBe(false);
  });

  it("en la compu, el QR del enlace a la vista y arriba de los datos, con su texto corto, y Abrir como secundaria debajo", () => {
    aparato(false);
    const el = armarPanelDePago(PANEL);
    const caja = el.firstElementChild as HTMLElement;
    expect(caja.classList.contains("pago-qr-caja")).toBe(true);
    const img = caja.querySelector("img.pago-qr") as HTMLImageElement;
    expect(img.getAttribute("alt")).toBe(t("pagoQrAlt"));
    // Lo que de verdad funciona: el código lo lee la app de pagos, no la cámara del sistema.
    expect(caja.textContent).toBe(t("pagoQrAyuda"));
    expect(caja.textContent).toBe("Escaneá con tu app de pagos");
    expect(pintarQr).toHaveBeenCalledTimes(1);
    expect(pintarQr.mock.calls[0]?.[1]).toBe(PANEL.enlace);
    // Del tamaño que se escanea bien desde un celular a 40 cm.
    expect(pintarQr.mock.calls[0]?.[2]).toBeGreaterThanOrEqual(200);
    const a = app(el) as HTMLAnchorElement;
    expect(caja.nextElementSibling).toBe(a);
    expect(a.getAttribute("href")).toBe(PANEL.enlace);
    expect(a.classList.contains("pago-app-principal")).toBe(false);
    expect(el.dataset.app).toBeUndefined();
    const d = datos(el) as HTMLDetailsElement;
    expect(d.open).toBe(false);
    expect(d.querySelector("summary")?.textContent).toBe(t("pagoDatosSinQr"));
    expect(d.querySelector('[data-copiar="nota"]')).not.toBeNull();
  });

  it("en la compu, el QR no queda con un alto fijo: si su caja es más angosta, se achica parejo y sigue cuadrado", async () => {
    aparato(false);
    // Como el de verdad: pone el ancho y el alto en la imagen, en px.
    pintarQr.mockImplementationOnce(async (img: HTMLImageElement) => {
      img.style.width = img.style.height = "224px";
      return true;
    });
    const el = armarPanelDePago(PANEL);
    const img = el.querySelector("img.pago-qr") as HTMLImageElement;
    await vi.waitFor(() => expect(pintarQr).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(img.style.height).toBe("auto"));
    expect(img.style.width).toBe("224px");
    expect(el.querySelector("img.pago-qr")).toBe(img);
  });

  it("en la compu, si el QR no se puede dibujar, los datos se abren solos: nunca un panel sin una forma de pagar a la vista", async () => {
    aparato(false);
    pintarQr.mockResolvedValueOnce(false);
    const el = armarPanelDePago(PANEL);
    const aviso = el.querySelector('[role="status"][data-pago="aviso"]') as HTMLElement;
    // El aviso existe vacío desde que se arma, para que el lector de pantalla lo diga cuando cambia.
    expect(aviso.textContent).toBe("");
    expect(aviso.classList.contains("sr-only")).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector("img.pago-qr")).toBeNull();
    expect(datos(el)?.open).toBe(true);
    // Sin QR, el resumen ya no pregunta por escanear, y quien usa lector de pantalla se entera.
    expect(datos(el)?.querySelector("summary")?.textContent).toBe(t("pagoDatosCopiar"));
    expect(aviso.textContent).toBe(t("pagoSinQrAviso"));
  });

  it("sin enlace comprobado, ni QR ni Abrir, y los datos a la vista como siempre, sin plegar", () => {
    for (const celular of [true, false]) {
      aparato(celular);
      pintarQr.mockClear();
      const el = armarPanelDePago({ ...PANEL, enlace: null });
      expect(app(el), String(celular)).toBeNull();
      expect(el.querySelector("img.pago-qr"), String(celular)).toBeNull();
      expect(pintarQr).not.toHaveBeenCalled();
      expect(datos(el), String(celular)).toBeNull();
      expect(el.dataset.app).toBeUndefined();
      expect([...el.querySelectorAll(":scope > .pago-dato .pago-et")].map((x) => x.textContent)).toEqual(["Moneda", t("pagoMonto"), t("compraNotaRotulo"), t("pagoCuenta")]);
    }
  });

  it("con un pago a medias, Abrir y el QR llevan lo que falta, y lo que se copia también", async () => {
    const orden: OrdenDePago = {
      id: "ABCD2345",
      producto: "sorteo",
      usdc: "25",
      sorteos: 50,
      destino: DESTINO_DE_PRUEBA,
      nota: "tk:o:ABCD2345",
      memoId: memoIdDe("ABCD2345") as string,
      enlace: enlaceDePagoDePrueba({ destino: DESTINO_DE_PRUEBA, usdc: "25", nota: "tk:o:ABCD2345" }),
      vence: Date.UTC(2026, 10, 14),
    };
    const p = panelDe(orden, "", "es", null, false, false, { recibido: "0.4", total: "25" });
    const cantidad = (e: string | null | undefined): string | null => new URLSearchParams((e ?? "").slice("web+stellar:pay?".length)).get("amount");
    aparato(true);
    const cel = armarPanelDePago(p);
    expect(cel.firstElementChild).toBe(app(cel));
    expect(cantidad(app(cel)?.getAttribute("href"))).toBe("24.6");
    aparato(false);
    const compu = armarPanelDePago(p);
    expect(cantidad(pintarQr.mock.calls.at(-1)?.[1])).toBe("24.6");
    expect(cantidad(app(compu)?.getAttribute("href"))).toBe("24.6");
    document.body.append(compu);
    copiar(compu, "monto").click();
    await new Promise((r) => setTimeout(r, 0));
    expect(copiado.at(-1)).toBe("24.6");
  });

  it("con Estoy en Bolivia, el QR del banco sigue primero, y después la forma de pagar con un toque", () => {
    const alCambiar = vi.fn();
    for (const celular of [true, false]) {
      aparato(celular);
      const el = armarPanelDePago({ ...PANEL, cambio: { clave: "compraEstoy" } }, { alCambiar });
      expect((el.firstElementChild as HTMLElement).dataset.pago, String(celular)).toBe("cambio");
      const segundo = el.children[1] as HTMLElement;
      if (celular) expect(segundo).toBe(app(el));
      else expect(segundo.classList.contains("pago-qr-caja")).toBe(true);
    }
  });

  it("el saldo que no alcanza queda a la vista, fuera de todo pliegue y después de los datos, y Más detalles sigue con lo suyo", () => {
    for (const celular of [true, false]) {
      aparato(celular);
      const conSaldo = armarPanelDePago({ ...PANEL, saldo: { clave: "pagoSaldoCorto", vars: { tiene: "1,50", falta: "1,00" } } });
      const fila = conSaldo.querySelector('[data-pago="saldo"]') as HTMLElement;
      expect(fila.parentElement, String(celular)).toBe(conSaldo);
      expect(fila.closest("details"), String(celular)).toBeNull();
      expect(fila.textContent).toContain("1,50");
      // Después de los datos plegados, para que no se lea como lo que hay que mandar.
      expect((datos(conSaldo) as HTMLElement).compareDocumentPosition(fila) & Node.DOCUMENT_POSITION_FOLLOWING, String(celular)).toBeTruthy();
    }
    aparato(true);
    const el = armarPanelDePago({ ...PANEL, saldo: { clave: "pagoSaldoCorto", vars: { tiene: "1,50", falta: "1,00" } } });
    const d = datos(el) as HTMLDetailsElement;
    const mas = el.querySelector('details[data-pago="detalles"]') as HTMLElement;
    expect(mas.querySelector('[data-dato="memoId"]')).not.toBeNull();
    expect(mas.textContent).toContain(t("pagoSirve"));
    // Los datos van antes de Más detalles.
    expect(d.compareDocumentPosition(mas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("en la hoja, Abrir lleva el ícono del celular y el pliegue de los datos es un botón de tono con su ícono", () => {
    aparato(true);
    const el = armarPanelDePago(PANEL, { enHoja: true });
    expect(app(el)?.dataset.ico).toBe("celular");
    expect(datos(el)?.querySelector("summary")?.dataset.ico).toBe("mas");
    aparato(false);
    const compu = armarPanelDePago(PANEL, { enHoja: true });
    expect(app(compu)?.className).toContain("hoja-tono");
    expect(armarPanelDePago(PANEL).querySelector("summary")?.dataset.ico).toBeUndefined();
  });

  it("en inglés, sus textos en inglés", () => {
    setLang("en");
    aparato(true);
    expect(datos(armarPanelDePago(PANEL))?.querySelector("summary")?.textContent).toBe("App didn't open? Pay by copying the details");
    aparato(false);
    const compu = armarPanelDePago(PANEL);
    expect(datos(compu)?.querySelector("summary")?.textContent).toBe("Can't scan it? Pay by copying the details");
    expect(compu.querySelector(".pago-qr-caja")?.textContent).toBe("Scan it with your payments app");
    setLang("es");
  });

  it("panelDeLaOrden recuerda el pliegue de los datos y que ya se abrió la app, y con otra orden empieza de nuevo", () => {
    vi.useFakeTimers();
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es");
    (datos(a.el) as HTMLDetailsElement).open = true;
    const enlace = app(a.el) as HTMLAnchorElement;
    enlace.addEventListener("click", (e) => e.preventDefault());
    enlace.click();
    window.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(a.el.dataset.app).toBe("abierta");
    // Se suman casos a Más detalles: se arma de nuevo y queda como estaba.
    const b = panelDeLaOrden(a, { ...PANEL, detalles: [...PANEL.detalles, { clave: "pagoOtraMoneda" }] }, "es");
    expect(b.el).not.toBe(a.el);
    expect(datos(b.el)?.open).toBe(true);
    expect(b.el.dataset.app).toBe("abierta");
    expect(app(b.el)?.classList.contains("pago-app-principal")).toBe(false);
    // Con lo mismo, el mismo panel.
    expect(panelDeLaOrden(b, { ...PANEL, detalles: [...PANEL.detalles, { clave: "pagoOtraMoneda" }] }, "es")).toBe(b);
    // Otra orden: los datos plegados y Abrir de nuevo como principal.
    const otra = panelDeLaOrden(b, { ...PANEL, nota: "tk:o:WXYZ2345", enlace: enlaceDePagoDePrueba({ destino: DESTINO_DE_PRUEBA, usdc: "2.5", nota: "tk:o:WXYZ2345" }) }, "es");
    expect(datos(otra.el)?.open).toBe(false);
    expect(otra.el.dataset.app).toBe("principal");
  });

  it("si cambia el aparato, el panel se arma de nuevo para ese aparato", () => {
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es");
    expect(a.el.querySelector("img.pago-qr")).toBeNull();
    aparato(false);
    const b = panelDeLaOrden(a, PANEL, "es");
    expect(b.el).not.toBe(a.el);
    expect(b.el.querySelector("img.pago-qr")).not.toBeNull();
  });
});

describe("Abrir en mi app de pagos nunca da por abierta una app que no se abrió", () => {
  const datos = (el: HTMLElement): HTMLDetailsElement | null => el.querySelector<HTMLDetailsElement>('details[data-pago="datos"]');
  const app = (el: HTMLElement): HTMLAnchorElement => el.querySelector<HTMLAnchorElement>("a[data-pago='app']") as HTMLAnchorElement;
  const tocarAbrir = (el: HTMLElement): void => {
    const a = app(el);
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
  };

  it("si la página sigue a la vista, ninguna app tomó el enlace: se abren los datos para copiar, se avisa, y Abrir pasa a secundaria", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS - 1);
    expect(el.dataset.app).toBe("principal");
    expect(datos(el)?.open).toBe(false);
    vi.advanceTimersByTime(1);
    expect(el.dataset.app).toBe("sin-app");
    expect(datos(el)?.open).toBe(true);
    expect(app(el).classList.contains("pago-app-principal")).toBe(false);
    expect(el.querySelector('[role="status"][data-pago="aviso"]')?.textContent).toBe(t("pagoSinAppAviso"));
    // Lo que se copia sigue siendo lo del servidor, y el enlace no se tocó.
    expect(datos(el)?.querySelector('[data-dato="nota"]')?.textContent).toBe(PANEL.nota);
    expect(app(el).getAttribute("href")).toBe(PANEL.enlace);
  });

  it("si el celular pregunta con qué app abrirlo, espera la respuesta: con una app elegida queda anotada como abierta", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    // La pregunta del sistema (elegir la app o dar permiso) le saca el foco a la página, que sigue a la vista.
    vi.advanceTimersByTime(200);
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS * 3);
    // Mientras tanto, nada se abre solo y al lector de pantalla no se le dice que la app no se abrió.
    expect(el.dataset.app).toBe("principal");
    expect(datos(el)?.open).toBe(false);
    expect(el.querySelector('[data-pago="aviso"]')?.textContent).toBe("");
    window.dispatchEvent(new Event("pagehide"));
    expect(el.dataset.app).toBe("abierta");
    expect(datos(el)?.open).toBe(false);
  });

  it("si la pregunta del celular se cierra sin elegir una app, recién ahí se abren los datos para copiar", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS * 2);
    expect(el.dataset.app).toBe("principal");
    window.dispatchEvent(new Event("focus"));
    expect(el.dataset.app).toBe("sin-app");
    expect(datos(el)?.open).toBe(true);
    expect(el.querySelector('[data-pago="aviso"]')?.textContent).toBe(t("pagoSinAppAviso"));
  });

  it("la pantalla que se bloquea un rato después del toque no cuenta como una app abierta: al volver, los datos para copiar", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(2_000);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS * 4);
    expect(el.dataset.app).toBe("principal");
    segundoPlano(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(el.dataset.app).toBe("sin-app");
    expect(datos(el)?.open).toBe(true);
    expect(el.querySelector('[data-pago="aviso"]')?.textContent).toBe(t("pagoSinAppAviso"));
  });

  it("una app que se abrió y la página volvió antes de la espera sigue contando como abierta: no se avisa que no se abrió", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(400);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(600);
    segundoPlano(false);
    document.dispatchEvent(new Event("visibilitychange"));
    // Volvió pronto: todavía no corrió el reloj y a la vuelta no se decide nada.
    expect(el.dataset.app).toBe("principal");
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("abierta");
    expect(datos(el)?.open).toBe(false);
    expect(el.querySelector('[data-pago="aviso"]')?.textContent).toBe("");
  });

  it("una app lenta, que toma el enlace después de la ventana pero con la página ya sin foco, cuenta como abierta", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event("blur"));
    // La página se oculta pasada la ventana de 1,5 s, pero antes de la espera, y sigue oculta cuando corre el reloj.
    vi.advanceTimersByTime(1_700);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("abierta");
    expect(datos(el)?.open).toBe(false);
    expect(el.querySelector('[data-pago="aviso"]')?.textContent).toBe("");
  });

  it("una app lenta que se oculta pasada la espera, con la pérdida de foco de antes: abierta, y volver no la desdice", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS + 500);
    // El reloj vio la página a la vista y sin foco: pregunta. Al ocultarse, abierta.
    expect(el.dataset.app).toBe("principal");
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(el.dataset.app).toBe("abierta");
    segundoPlano(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(el.dataset.app).toBe("abierta");
    expect(datos(el)?.open).toBe(false);
  });

  it("ocultada pasada la ventana y con el foco perdido justo después, el reloj la da por abierta", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(1_800);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("abierta");
  });

  it("si la pregunta se cerró (el foco volvió) y después se bloquea la pantalla, no se da por abierta", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(300);
    window.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(1_600);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS * 2);
    expect(el.dataset.app).toBe("principal");
    segundoPlano(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(el.dataset.app).toBe("sin-app");
    expect(datos(el)?.open).toBe(true);
  });

  it("si el celular frena el reloj mientras la app está abierta, al volver igual queda anotada como abierta", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(300);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    // Medio minuto en la app, con el reloj de la página parado: el aviso de volver llega antes que el de la espera.
    vi.setSystemTime(Date.now() + 30_000);
    segundoPlano(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(el.dataset.app).toBe("abierta");
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("abierta");
    expect(datos(el)?.open).toBe(false);
  });

  it("ya decidido que la app no se abrió, bloquear la pantalla después no la da por abierta", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("sin-app");
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    expect(el.dataset.app).toBe("sin-app");
    expect(datos(el)?.open).toBe(true);
  });

  it("si el panel se arma de nuevo mientras se mira la app, el nuevo sigue mirando: con la app abierta queda anotada", () => {
    vi.useFakeTimers();
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es");
    tocarAbrir(a.el);
    // Algo cambia lo que muestra el panel (otro caso en Más detalles) justo después del toque.
    const b = panelDeLaOrden(a, { ...PANEL, detalles: [...PANEL.detalles, { clave: "pagoOtraMoneda" }] }, "es");
    expect(b.el).not.toBe(a.el);
    vi.advanceTimersByTime(300);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(b.el.dataset.app).toBe("abierta");
    expect(app(b.el).classList.contains("pago-app-principal")).toBe(false);
    expect(datos(b.el)?.open).toBe(false);
  });

  it("si el panel se arma de nuevo mientras se mira la app, el nuevo sigue mirando: sin app, abre sus datos y avisa", () => {
    vi.useFakeTimers();
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es");
    tocarAbrir(a.el);
    setLang("en");
    const b = panelDeLaOrden(a, PANEL, "en");
    setLang("es");
    expect(b.el).not.toBe(a.el);
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(b.el.dataset.app).toBe("sin-app");
    expect(app(b.el).classList.contains("pago-app-principal")).toBe(false);
    expect(datos(b.el)?.open).toBe(true);
    expect(b.el.querySelector('[data-pago="aviso"]')?.textContent).not.toBe("");
    // Al rearmarse otra vez, lo recuerda.
    expect(panelDeLaOrden(b, { ...PANEL, detalles: [{ clave: "pagoOtraMoneda" }] }, "es").el.dataset.app).toBe("abierta");
  });

  it("si al rearmarse el enlace cambió (llegó una parte del pago), la espera del enlace anterior ya no toca al panel nuevo", () => {
    vi.useFakeTimers();
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es");
    tocarAbrir(a.el);
    const otroEnlace = enlaceDePagoDePrueba({ destino: DESTINO_DE_PRUEBA, usdc: "1.5", nota: PANEL.nota });
    const b = panelDeLaOrden(a, { ...PANEL, usdc: "1.5", monto: "1,50", enlace: otroEnlace }, "es");
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS * 2);
    expect(b.el.dataset.app).toBe("principal");
    expect(app(b.el).classList.contains("pago-app-principal")).toBe(true);
    expect(datos(b.el)?.open).toBe(false);
  });

  it("un aviso de visibilidad con la página todavía a la vista no cuenta como abierta", () => {
    vi.useFakeTimers();
    aparato(true);
    const el = armarPanelDePago(PANEL);
    tocarAbrir(el);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(el.dataset.app).toBe("principal");
  });

  it.each(["es", "en"] as const)("en la compu, Abrir muestra el respaldo sin dar por fallida la app (%s)", (idioma) => {
    vi.useFakeTimers();
    setLang(idioma);
    aparato(false);
    const el = armarPanelDePago(PANEL);
    const aviso = el.querySelector('[role="status"][data-pago="aviso"]');
    expect(aviso?.textContent).toBe("");
    app(el).addEventListener("click", (e) => {
      expect(e.defaultPrevented).toBe(false);
      e.preventDefault();
    });
    app(el).click();
    expect(datos(el)?.open).toBe(true);
    expect(aviso?.textContent).toBe(t("pagoSinAppAviso"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS * 2);
    expect(el.dataset.app).toBeUndefined();
    expect(app(el).getAttribute("href")).toBe(PANEL.enlace);
    expect(comoPagar(PANEL.enlace, false).clave).toBe("compraAppLineaCompu");
  });
});

describe("Abrir es la principal solo cuando la del pie es Ya pagué", () => {
  const app = (el: HTMLElement): HTMLAnchorElement => el.querySelector<HTMLAnchorElement>("a[data-pago='app']") as HTMLAnchorElement;

  it("solo Ya pagué prendida y sin buscar deja a Abrir de principal", () => {
    expect(abrirPuedeSerPrincipal({ accion: "ya-pague", clave: "pagoYaPague", apagado: false })).toBe(true);
    // Probar de nuevo usa la misma acción tras un error: es lo que sigue, y va de principal.
    expect(abrirPuedeSerPrincipal({ accion: "ya-pague", clave: "clProbarDeNuevo", apagado: false })).toBe(false);
    expect(abrirPuedeSerPrincipal({ accion: "ya-pague", clave: "pagoBuscando", apagado: true, ocupado: true })).toBe(false);
    // El producto por unidad se mira solo: su pie es siempre Buscando tu pago, que no es una acción. Ahí Abrir es la única.
    expect(abrirPuedeSerPrincipal({ accion: "ya-pague", clave: "pagoBuscando", apagado: true, ocupado: true }, true)).toBe(true);
    expect(abrirPuedeSerPrincipal({ accion: "ya-pague", clave: "pagoYaPague", apagado: false }, true)).toBe(true);
    expect(abrirPuedeSerPrincipal({ accion: "ya-pague", clave: "clProbarDeNuevo", apagado: false }, true)).toBe(false);
    expect(abrirPuedeSerPrincipal({ accion: "cerrar", clave: "acctClose", apagado: false }, true)).toBe(false);
    expect(abrirPuedeSerPrincipal({ accion: "otra-nota", clave: "pagoBuscando", apagado: true, ocupado: true }, true)).toBe(false);
    expect(abrirPuedeSerPrincipal({ accion: "ya-pague", clave: "pagoYaPague", apagado: true })).toBe(false);
    expect(abrirPuedeSerPrincipal({ accion: "cerrar", clave: "acctClose", apagado: false })).toBe(false);
    expect(abrirPuedeSerPrincipal({ accion: "otra-nota", clave: "pagoOtraNota", apagado: false })).toBe(false);
    expect(abrirPuedeSerPrincipal(null)).toBe(false);
  });

  it("con otra principal en el pie, Abrir va de secundaria, y vuelve a principal en el mismo panel cuando vuelve Ya pagué", () => {
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es", { abrirPrincipal: false });
    expect(a.el.dataset.app).toBe("en-espera");
    expect(app(a.el).classList.contains("pago-app-principal")).toBe(false);
    expect(app(a.el).className).toContain("cl-secundario");
    const b = panelDeLaOrden(a, PANEL, "es", { abrirPrincipal: true });
    expect(b).toBe(a);
    expect(b.el.dataset.app).toBe("principal");
    expect(app(b.el).classList.contains("pago-app-principal")).toBe(true);
    const c = panelDeLaOrden(b, PANEL, "es", { abrirPrincipal: false, enHoja: true });
    expect(c.el.dataset.app).toBe("en-espera");
    expect(app(c.el).className).toContain("hoja-tono");
  });

  it("ya tocada, no vuelve a ser la principal aunque vuelva Ya pagué, y lo recuerda al rearmarse", () => {
    vi.useFakeTimers();
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es");
    const enlace = app(a.el);
    enlace.addEventListener("click", (e) => e.preventDefault());
    enlace.click();
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(a.el.dataset.app).toBe("sin-app");
    expect(panelDeLaOrden(a, PANEL, "es", { abrirPrincipal: true }).el.dataset.app).toBe("sin-app");
    const b = panelDeLaOrden(a, { ...PANEL, detalles: [{ clave: "pagoOtraMoneda" }] }, "es", { abrirPrincipal: true });
    expect(b.el).not.toBe(a.el);
    expect(b.el.dataset.app).toBe("abierta");
    expect(app(b.el).classList.contains("pago-app-principal")).toBe(false);
    expect((b.el.querySelector('details[data-pago="datos"]') as HTMLDetailsElement).open).toBe(true);
  });
});

describe("el botón del pie se ve secundario sin depender de :has()", () => {
  const app = (el: HTMLElement): HTMLAnchorElement => el.querySelector<HTMLAnchorElement>("a[data-pago='app']") as HTMLAnchorElement;

  it("mientras Abrir es la principal, el botón del pie lleva la marca, y la pierde cuando Abrir deja de serlo", () => {
    vi.useFakeTimers();
    aparato(true);
    const pie = document.createElement("button");
    const a = panelDeLaOrden(null, PANEL, "es");
    marcarElPie(a.el, pie);
    expect(pie.dataset.demotada).toBe("1");
    // Abrir pasa a secundaria cuando ninguna app toma el enlace: el pie vuelve a ser la principal ahí mismo.
    const enlace = app(a.el);
    enlace.addEventListener("click", (e) => e.preventDefault());
    enlace.click();
    expect(pie.dataset.demotada).toBe("1");
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(a.el.dataset.app).toBe("sin-app");
    expect(pie.dataset.demotada).toBeUndefined();
  });

  it("con otra principal en el pie, o sin panel, no se marca; y al volver Ya pagué, Abrir y la marca vuelven juntos", () => {
    aparato(true);
    const pie = document.createElement("button");
    const a = panelDeLaOrden(null, PANEL, "es", { abrirPrincipal: false });
    marcarElPie(a.el, pie);
    expect(pie.dataset.demotada).toBeUndefined();
    expect(panelDeLaOrden(a, PANEL, "es", { abrirPrincipal: true })).toBe(a);
    expect(pie.dataset.demotada).toBe("1");
    expect(panelDeLaOrden(a, PANEL, "es", { abrirPrincipal: false })).toBe(a);
    expect(pie.dataset.demotada).toBeUndefined();
    panelDeLaOrden(a, PANEL, "es", { abrirPrincipal: true });
    expect(pie.dataset.demotada).toBe("1");
    marcarElPie(null, pie);
    expect(pie.dataset.demotada).toBeUndefined();
  });

  it("en la compu no hay principal en el panel: el pie nunca se marca", () => {
    aparato(false);
    const pie = document.createElement("button");
    marcarElPie(armarPanelDePago(PANEL), pie);
    expect(pie.dataset.demotada).toBeUndefined();
  });
});

describe("el QR del enlace en la compu, de tamaño entero y pedido de nuevo si cambia la ventana", () => {
  const datos = (el: HTMLElement): HTMLDetailsElement | null => el.querySelector<HTMLDetailsElement>('details[data-pago="datos"]');

  it("se pide en tamaño fijo, medido con su caja", () => {
    aparato(false);
    armarPanelDePago(PANEL);
    expect(pintarQr).toHaveBeenCalledTimes(1);
    expect(pintarQr.mock.calls[0]?.[1]).toBe(PANEL.enlace);
    expect(pintarQr.mock.calls[0]?.[2]).toBe(224);
    expect((pintarQr.mock.calls[0] as unknown[])[3]).toBe(true);
  });

  it("con zoom alto pide que el QR deje lugar en el alto, sin perder el ancho, y lo recupera aunque la caja no cambie de ancho", () => {
    aparato(false);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("innerHeight", 360);
    const el = armarPanelDePago(PANEL);
    document.body.append(el);
    const img = el.querySelector("img");
    expect(pintarQr).toHaveBeenLastCalledWith(img, PANEL.enlace, 224, true, true, 144);
    vi.stubGlobal("innerHeight", 800);
    window.dispatchEvent(new Event("resize"));
    expect(pintarQr).toHaveBeenLastCalledWith(img, PANEL.enlace, 224, true, true, 320);
    el.remove();
    window.dispatchEvent(new Event("resize"));
    expect(pintarQr).toHaveBeenCalledTimes(2);
  });

  it("pide que el QR se lea: un QR de pago que no entra con módulos legibles no se dibuja", () => {
    aparato(false);
    armarPanelDePago(PANEL);
    expect((pintarQr.mock.calls[0] as unknown[])[4]).toBe(true);
  });

  it("al cambiar la ventana se dibuja de nuevo, y un panel que ya no está a la vista no se vuelve a dibujar", async () => {
    aparato(false);
    const el = armarPanelDePago(PANEL);
    document.body.append(el);
    await vi.waitFor(() => expect(pintarQr).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new Event("resize"));
    expect(pintarQr).toHaveBeenCalledTimes(2);
    expect((pintarQr.mock.calls[1] as unknown[])[3]).toBe(true);
    el.remove();
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("resize"));
    expect(pintarQr).toHaveBeenCalledTimes(2);
  });

  it("si al cambiar la ventana ya no se puede dibujar, queda el dibujo de antes y no se abre nada", async () => {
    aparato(false);
    const el = armarPanelDePago(PANEL);
    document.body.append(el);
    await vi.waitFor(() => expect(pintarQr).toHaveBeenCalledTimes(1));
    pintarQr.mockResolvedValueOnce(false);
    window.dispatchEvent(new Event("resize"));
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector("img.pago-qr")).not.toBeNull();
    expect(datos(el)?.open).toBe(false);
  });
});

describe("Abrir en mi app de pagos, como principal, se lleva a la vista al armar el panel", () => {
  const llevar = vi.fn();
  beforeEach(() => {
    llevar.mockClear();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, writable: true, value: llevar });
  });
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("en el celular, con Abrir de principal, se lleva a la vista lo mínimo y una sola vez por orden", async () => {
    aparato(true);
    const a = panelDeLaOrden(null, PANEL, "es");
    document.body.append(a.el);
    await Promise.resolve();
    expect(llevar).toHaveBeenCalledTimes(1);
    expect(llevar.mock.contexts[0]).toBe(a.el.querySelector("a[data-pago='app']"));
    expect(llevar.mock.calls[0]?.[0]).toEqual({ block: "nearest" });
    // Con lo mismo, el mismo panel y nadie lo mueve de nuevo. Armado otra vez (otro caso en Más detalles), tampoco.
    panelDeLaOrden(a, PANEL, "es");
    const b = panelDeLaOrden(a, { ...PANEL, detalles: [...PANEL.detalles, { clave: "pagoOtraMoneda" }] }, "es");
    document.body.append(b.el);
    await Promise.resolve();
    expect(llevar).toHaveBeenCalledTimes(1);
    // Otra orden: a la vista de nuevo.
    const otra = panelDeLaOrden(b, { ...PANEL, nota: "tk:o:WXYZ2345", enlace: enlaceDePagoDePrueba({ destino: DESTINO_DE_PRUEBA, usdc: "2.5", nota: "tk:o:WXYZ2345" }) }, "es");
    document.body.append(otra.el);
    await Promise.resolve();
    expect(llevar).toHaveBeenCalledTimes(2);
  });

  it("si Abrir no es la principal (compu, o la principal del pie es otra), no se mueve nada", async () => {
    aparato(false);
    document.body.append(panelDeLaOrden(null, PANEL, "es").el);
    aparato(true);
    document.body.append(panelDeLaOrden(null, { ...PANEL, nota: "tk:o:OTRA2345" }, "es", { abrirPrincipal: false }).el);
    await Promise.resolve();
    expect(llevar).not.toHaveBeenCalled();
  });

  it("si el panel no llegó a la página, no se mueve nada ni se rompe", async () => {
    aparato(true);
    panelDeLaOrden(null, PANEL, "es");
    await Promise.resolve();
    expect(llevar).not.toHaveBeenCalled();
  });
});

describe("la línea de arriba sigue a lo que de verdad se ve para pagar", () => {
  const datos = (el: HTMLElement): HTMLDetailsElement | null => el.querySelector<HTMLDetailsElement>('details[data-pago="datos"]');
  const linea = (celular: boolean): string => comoPagar(PANEL.enlace, celular).clave;

  it("en la compu, si el QR no se pudo dibujar, quien muestra el panel repinta y la línea manda a copiar los datos", async () => {
    aparato(false);
    expect(linea(false)).toBe("compraAppLineaCompu");
    pintarQr.mockResolvedValueOnce(false);
    const alSinForma = vi.fn();
    const el = armarPanelDePago(PANEL, { alSinForma });
    await vi.waitFor(() => expect(alSinForma).toHaveBeenCalledTimes(1));
    expect(el.querySelector("img")).toBeNull();
    expect(datos(el)?.open).toBe(true);
    expect(linea(false)).toBe("compraAppLinea");
  });

  it("si el QR sale, la línea sigue mandando a escanearlo y nadie repinta", async () => {
    aparato(false);
    const alSinForma = vi.fn();
    armarPanelDePago(PANEL, { alSinForma });
    await vi.waitFor(() => expect(pintarQr).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(alSinForma).not.toHaveBeenCalled();
    expect(linea(false)).toBe("compraAppLineaCompu");
  });

  it("si el QR no salió y después un panel nuevo sí lo dibuja, la línea vuelve a mandar a escanearlo", async () => {
    aparato(false);
    pintarQr.mockResolvedValueOnce(false);
    const alSinForma = vi.fn();
    armarPanelDePago(PANEL, { alSinForma });
    await vi.waitFor(() => expect(alSinForma).toHaveBeenCalledTimes(1));
    armarPanelDePago(PANEL, { alSinForma });
    await vi.waitFor(() => expect(alSinForma).toHaveBeenCalledTimes(2));
    expect(linea(false)).toBe("compraAppLineaCompu");
  });

  it("en el celular, si ninguna app tomó el enlace, la línea deja de mandar a abrir la app y repinta", () => {
    vi.useFakeTimers();
    aparato(true);
    expect(linea(true)).toBe("compraAppLineaCelular");
    const alSinForma = vi.fn();
    const el = armarPanelDePago(PANEL, { alSinForma });
    const a = el.querySelector<HTMLAnchorElement>("a[data-pago='app']") as HTMLAnchorElement;
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS - 1);
    expect(alSinForma).not.toHaveBeenCalled();
    expect(linea(true)).toBe("compraAppLineaCelular");
    vi.advanceTimersByTime(1);
    expect(el.dataset.app).toBe("sin-app");
    expect(alSinForma).toHaveBeenCalledTimes(1);
    expect(linea(true)).toBe("compraAppLinea");
  });

  const angosto = async (img: HTMLImageElement): Promise<boolean> => {
    img.dataset.qrAngosto = "1";
    return false;
  };
  const caja = (el: HTMLElement): HTMLElement => el.querySelector(".pago-qr-caja") as HTMLElement;

  it("si la caja se achica a menos de lo que deja leer el QR, el QR se esconde aunque antes hubiera salido, y los datos quedan a la vista", async () => {
    aparato(false);
    const alSinForma = vi.fn();
    const el = armarPanelDePago(PANEL, { alSinForma });
    document.body.append(el);
    await vi.waitFor(() => expect(pintarQr).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    pintarQr.mockImplementationOnce(angosto);
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(caja(el).dataset.sinQr).toBe("1"));
    expect(datos(el)?.open).toBe(true);
    expect(alSinForma).toHaveBeenCalledTimes(1);
    expect(linea(false)).toBe("compraAppLinea");
    expect(el.querySelector('[data-pago="aviso"]')?.textContent).toBe(t("pagoSinQrAviso"));
  });

  it("si el QR se había escondido por la caja angosta y la caja vuelve a ensancharse, el QR vuelve y la línea manda a escanearlo", async () => {
    aparato(false);
    const alSinForma = vi.fn();
    pintarQr.mockImplementationOnce(angosto);
    const el = armarPanelDePago(PANEL, { alSinForma });
    document.body.append(el);
    await vi.waitFor(() => expect(caja(el).dataset.sinQr).toBe("1"));
    expect(linea(false)).toBe("compraAppLinea");
    expect(datos(el)?.querySelector("summary")?.textContent).toBe(t("pagoDatosCopiar"));
    // La ventana se ensancha (menos zoom, el aparato girado): el QR se dibuja de nuevo en la misma caja.
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(caja(el).dataset.sinQr).toBeUndefined());
    expect(pintarQr).toHaveBeenCalledTimes(2);
    expect(linea(false)).toBe("compraAppLineaCompu");
    expect(alSinForma).toHaveBeenCalledTimes(2);
    expect(datos(el)?.querySelector("summary")?.textContent).toBe(t("pagoDatosSinQr"));
    expect(el.querySelector('[data-pago="aviso"]')?.textContent).toBe("");
  });

  it("mientras la caja sigue angosta, cada cambio de la ventana la mira de nuevo sin repetir el aviso ni repintar", async () => {
    aparato(false);
    const alSinForma = vi.fn();
    pintarQr.mockImplementationOnce(angosto).mockImplementationOnce(angosto).mockImplementationOnce(angosto);
    const el = armarPanelDePago(PANEL, { alSinForma });
    document.body.append(el);
    await vi.waitFor(() => expect(caja(el).dataset.sinQr).toBe("1"));
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(pintarQr).toHaveBeenCalledTimes(3));
    await new Promise((r) => setTimeout(r, 0));
    expect(caja(el).dataset.sinQr).toBe("1");
    expect(alSinForma).toHaveBeenCalledTimes(1);
  });

  it("en el celular, un panel nuevo del mismo enlace con Abrir de principal suelta la marca vieja: la línea vuelve a mandar a abrir la app", async () => {
    aparato(true);
    expect(marcarSinForma(PANEL.enlace as string)).toBe(true);
    expect(linea(true)).toBe("compraAppLinea");
    const alSinForma = vi.fn();
    armarPanelDePago(PANEL, { alSinForma });
    await vi.waitFor(() => expect(alSinForma).toHaveBeenCalledTimes(1));
    expect(linea(true)).toBe("compraAppLineaCelular");
  });

  it("pero un panel que se arma de nuevo con Abrir ya tocado (cambió el idioma) conserva la marca: ninguna app lo tomó", async () => {
    aparato(true);
    expect(marcarSinForma(PANEL.enlace as string)).toBe(true);
    const alSinForma = vi.fn();
    armarPanelDePago(PANEL, { alSinForma, abrio: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(alSinForma).not.toHaveBeenCalled();
    expect(linea(true)).toBe("compraAppLinea");
  });

  it("en el celular, si ninguna app tomó el enlace y al tocar Abrir de nuevo sí, la línea vuelve a decir que se abra la app", () => {
    vi.useFakeTimers();
    aparato(true);
    const alSinForma = vi.fn();
    const el = armarPanelDePago(PANEL, { alSinForma });
    const a = el.querySelector<HTMLAnchorElement>("a[data-pago='app']") as HTMLAnchorElement;
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("sin-app");
    expect(linea(true)).toBe("compraAppLinea");
    // Otro toque: esta vez la página pasa a segundo plano.
    a.click();
    vi.advanceTimersByTime(300);
    segundoPlano(true);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(ESPERA_DE_LA_APP_MS);
    expect(el.dataset.app).toBe("abierta");
    expect(linea(true)).toBe("compraAppLineaCelular");
    expect(alSinForma).toHaveBeenCalledTimes(2);
  });
});
