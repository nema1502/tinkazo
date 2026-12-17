// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { pintarQr } = vi.hoisted(() => ({ pintarQr: vi.fn(async (_img: HTMLImageElement, _texto: string, _ancho?: number) => true) }));
vi.mock("./qr", () => ({ pintarQr }));

import { type OrdenDePago, memoIdDe } from "../stellar/alta-api";
import { setLang, t } from "../i18n";
import { DESTINO_DE_PRUEBA, enlaceDePagoDePrueba } from "./ayuda-de-pruebas-pago";
import { armarPanelDePago, panelDeLaOrden } from "./pago-panel";
import { type PanelDePago, montoQueFalta, panelDe } from "./pago-vista";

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
afterEach(() => vi.useRealTimers());

const valor = (el: HTMLElement, dato: string): string => el.querySelector(`[data-dato="${dato}"]`)?.textContent ?? "";
const copiar = (el: HTMLElement, dato: string): HTMLButtonElement => el.querySelector(`[data-copiar="${dato}"]`) as HTMLButtonElement;

describe("el panel del pago", () => {
  it("la moneda como dato, el monto con su moneda, la nota y la cuenta corta, en ese orden y de la orden tal cual", () => {
    const el = armarPanelDePago(PANEL);
    expect([...el.querySelectorAll(":scope > .pago-dato .pago-et")].map((x) => x.textContent)).toEqual(["Moneda", t("pagoMonto"), t("compraNotaRotulo"), t("pagoCuenta")]);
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
    expect(t("compraAppLinea")).not.toMatch(/USDC|Stellar/);
  });

  it("el QR del enlace y Abrir en mi app de pagos van plegados: en el celular nadie escanea su propia pantalla", () => {
    const el = armarPanelDePago(PANEL);
    const mas = el.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]') as HTMLDetailsElement;
    expect(mas.contains(el.querySelector("img.pago-qr"))).toBe(true);
    expect(mas.contains(el.querySelector("a[data-pago='app']"))).toBe(true);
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
    // Sin nada más para plegar, el pliegue igual lleva el QR del enlace y Abrir en mi app de pagos.
    expect(armarPanelDePago({ ...PANEL, detalles: [] }).querySelector("details a[data-pago='app']")).not.toBeNull();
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
