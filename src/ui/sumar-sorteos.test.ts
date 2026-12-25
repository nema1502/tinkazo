// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { type Oferta, varsDelTotal } from "../stellar/alta-oferta";
import type { ReciboDelRegalo } from "./cuenta-lista-flujo";
import { AVISO_MS, CIERRE_TRAS_REGALO_MS, type EleccionDeLaHoja, type FuentesDeLaHoja, MOTIVO_MS, PIDIENDO_TRAS_MS, abrirHojaDeSumar } from "./sumar-sorteos";
import { TOPE_DE_LECTURA_MS } from "./sumar-sorteos-vista";

/**
 * La hoja Sumar sorteos con DOM y fuentes de mentira: lo que hace cada acción, el foco, Escape, la tecla trabajando, lo
 * que llega tarde y el contador. Sin red, con el reloj de mentira.
 */

const UNIDAD = { id: "unidad", usdc: "0.5", sorteos: 1, dias: 365, unidad: { minimo: 1, maximo: 50, paso: 1 } };
const VENTA: Oferta = { alta: null, paquetes: [UNIDAD] };

function fuentes(o: Partial<FuentesDeLaHoja> & { recibo?: ReciboDelRegalo } = {}): FuentesDeLaHoja & { recibir: ReturnType<typeof vi.fn> } {
  const recibir = vi.fn(() => new Promise<ReciboDelRegalo>((r) => setTimeout(() => r(o.recibo ?? "dado"), 2_000)));
  return {
    desde: "cuenta",
    venta: true,
    cupon: true,
    qrActiva: false,
    puedePrueba: () => true,
    regalo: async () => 5,
    oferta: async () => VENTA,
    acceso: async () => true,
    ...o,
    recibir,
  };
}

const hoja = (): HTMLElement | null => document.querySelector('[data-hoja="sumar"]');
const tecla = (): HTMLButtonElement => hoja()?.querySelector(".tecla") as HTMLButtonElement;
const accion = (a: string): HTMLElement | null => hoja()?.querySelector<HTMLElement>(`[data-accion="${a}"]`) ?? null;
const pasa = (ms = 0): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
let opener: HTMLButtonElement;

async function abrir(f: FuentesDeLaHoja): Promise<{ eleccion: Promise<EleccionDeLaHoja> }> {
  const eleccion = abrirHojaDeSumar(f);
  await pasa();
  return { eleccion };
}

beforeEach(() => {
  vi.useFakeTimers();
  setLang("es");
  document.body.innerHTML = "";
  opener = document.createElement("button");
  opener.textContent = "Tu cuenta";
  document.body.append(opener);
  opener.focus();
});
afterEach(async () => {
  (hoja()?.querySelector('[data-dlg="x"]') as HTMLButtonElement | null)?.click();
  await pasa(10_000);
  vi.useRealTimers();
});

describe("mientras lee", () => {
  it("solo el título y la tecla trabajando con Revisando tu cuenta, y después todo de una vez", async () => {
    let dar: (n: number | null) => void = () => undefined;
    await abrir(fuentes({ regalo: () => new Promise((r) => (dar = r)) }));
    expect(hoja()?.querySelector(".dlg-h")?.textContent).toBe("Sumar sorteos");
    expect(hoja()?.querySelector(".dlg-cuerpo")?.children.length).toBe(0);
    expect(tecla().textContent).toBe("Revisando tu cuenta…");
    expect(tecla().getAttribute("aria-busy")).toBe("true");
    dar(5);
    await pasa();
    expect(tecla().textContent).toBe("Dame mis 5 sorteos");
    expect([...(hoja()?.querySelectorAll(".opcion") ?? [])].map((x) => (x as HTMLElement).dataset.forma)).toEqual(["regalo", "dolares"]);
  });

  it("lo que se vende que no llegó a los 1,2 s no se pierde: Dólares digitales queda en su lugar, y lo que llega después no mueve nada", async () => {
    let dar: (o: Oferta) => void = () => undefined;
    const { eleccion } = await abrir(fuentes({ regalo: async () => null, oferta: () => new Promise((r) => (dar = r)) }));
    await pasa(TOPE_DE_LECTURA_MS);
    expect([...(hoja()?.querySelectorAll(".opcion") ?? [])].map((x) => (x as HTMLElement).dataset.forma)).toEqual(["dolares"]);
    expect(hoja()?.querySelector('[data-forma="dolares"] .opcion-nombre')?.textContent).toBe("Dólares digitales");
    expect(accion("menos")).toBeNull();
    expect(tecla().textContent).toBe("Pagar");
    const antes = hoja()?.querySelector(".dlg-cuerpo")?.innerHTML;
    dar(VENTA);
    await pasa(100);
    expect(hoja()?.querySelector(".dlg-cuerpo")?.innerHTML).toBe(antes);
    expect(hoja()?.querySelectorAll(".tecla").length).toBe(1);
    // Pagar sigue a la ventana de los paquetes, que pregunta cuántos ella misma.
    tecla().click();
    await expect(eleccion).resolves.toEqual({ que: "pagar", producto: null, cantidad: null });
  });

  it("desde Tu cuenta, el acceso que llega tarde y dice que no: Dólares digitales se va", async () => {
    let dar: (a: boolean | null) => void = () => undefined;
    await abrir(fuentes({ acceso: () => new Promise((r) => (dar = r)) }));
    await pasa(TOPE_DE_LECTURA_MS);
    expect([...(hoja()?.querySelectorAll(".opcion") ?? [])].map((x) => (x as HTMLElement).dataset.forma)).toEqual(["regalo", "dolares"]);
    dar(false);
    await pasa(100);
    expect(hoja()?.querySelector('[data-forma="dolares"]')).toBeNull();
    expect(tecla().textContent).toBe("Dame mis 5 sorteos");
  });

  it("el servidor de precios no contestó a tiempo: Dólares digitales sale sin precio y Pagar sigue a la ventana", async () => {
    const { eleccion } = await abrir(fuentes({ regalo: async () => null, oferta: async () => null }));
    await pasa();
    expect([...(hoja()?.querySelectorAll(".opcion") ?? [])].map((x) => (x as HTMLElement).dataset.forma)).toEqual(["dolares"]);
    expect(hoja()?.querySelector(".opcion-precio")).toBeNull();
    expect(tecla().hidden).toBe(false);
    expect(tecla().textContent).toBe("Pagar");
    tecla().click();
    await expect(eleccion).resolves.toEqual({ que: "pagar", producto: null, cantidad: null });
  });

  it("la venta en pausa llega a tiempo (el servidor contestó y no vende): ni Dólares digitales ni Pagar", async () => {
    await abrir(fuentes({ regalo: async () => null, oferta: async () => ({ alta: null, paquetes: [] }) }));
    await pasa();
    expect(hoja()?.querySelector('[data-forma="dolares"]')).toBeNull();
    expect(accion("pagar")).toBeNull();
    expect(tecla().dataset.accion).not.toBe("pagar");
    expect(tecla().hidden).toBe(true);
  });

  it("el servidor de precios contesta tarde sin respuesta, con acceso: Dólares digitales se queda", async () => {
    let dar: (o: Oferta | null) => void = () => undefined;
    await abrir(fuentes({ regalo: async () => null, oferta: () => new Promise((r) => (dar = r)) }));
    await pasa(TOPE_DE_LECTURA_MS);
    dar(null);
    await pasa(100);
    expect(hoja()?.querySelector('[data-forma="dolares"]')).not.toBeNull();
    expect(tecla().textContent).toBe("Pagar");
  });

  it("la venta en pausa llega tarde: Dólares digitales se va y Pagar con ella", async () => {
    let dar: (o: Oferta | null) => void = () => undefined;
    await abrir(fuentes({ oferta: () => new Promise((r) => (dar = r)) }));
    await pasa(TOPE_DE_LECTURA_MS);
    expect([...(hoja()?.querySelectorAll(".opcion") ?? [])].map((x) => (x as HTMLElement).dataset.forma)).toEqual(["regalo", "dolares"]);
    dar({ alta: null, paquetes: [] });
    await pasa(100);
    expect(hoja()?.querySelector('[data-forma="dolares"]')).toBeNull();
    expect(tecla().textContent).toBe("Dame mis 5 sorteos");
  });

  it("sin la venta a la vista no le pregunta nada a nadie sobre la venta", async () => {
    const oferta = vi.fn(async () => VENTA);
    const acceso = vi.fn(async () => true);
    await abrir(fuentes({ venta: false, regalo: async () => null, oferta, acceso }));
    expect(oferta).not.toHaveBeenCalled();
    expect(acceso).not.toHaveBeenCalled();
    // Sin ninguna forma no hay tecla: el cupón y el QR.
    expect(tecla().hidden).toBe(true);
    expect((hoja()?.querySelector(".dlg-pie") as HTMLElement).hidden).toBe(true);
    expect(accion("cupon")?.textContent).toBe("Tengo un cupón");
    expect(accion("qr")).not.toBeNull();
  });
});

describe("Dame mis 5 sorteos", () => {
  it("trabajando no acepta otro toque, a los 0,9 s dice Pidiendo 5, y desde Tu cuenta llega, avisa y Listo cierra", async () => {
    const f = fuentes();
    const { eleccion } = await abrir(f);
    tecla().click();
    await pasa();
    tecla().click();
    expect(f.recibir).toHaveBeenCalledTimes(1);
    expect(tecla().getAttribute("aria-busy")).toBe("true");
    expect(tecla().textContent).toBe("Dame mis 5 sorteos");
    await pasa(PIDIENDO_TRAS_MS);
    expect(tecla().textContent).toBe("Pidiendo 5");
    await pasa(2_000);
    const aviso = hoja()?.querySelector('[role="status"]');
    expect(aviso?.textContent).toBe("Llegaron tus sorteos");
    expect(tecla().textContent).toBe("Listo");
    await pasa(AVISO_MS);
    expect(hoja()?.querySelector(".hoja-aviso")).toBeNull();
    tecla().click();
    await expect(eleccion).resolves.toEqual({ que: "regalo" });
    expect(document.activeElement).toBe(opener);
  });

  it.each(["sello", "ficha"] as const)("desde %s, si llega, la hoja se cierra sola y devuelve que sumó", async (desde) => {
    const { eleccion } = await abrir(fuentes({ desde, recibo: "dado" }));
    tecla().click();
    await pasa(2_000);
    expect(hoja()?.querySelector('[role="status"]')?.textContent).toBe("Llegaron tus sorteos");
    await pasa(CIERRE_TRAS_REGALO_MS);
    await expect(eleccion).resolves.toEqual({ que: "regalo" });
    expect(hoja()).toBeNull();
  });

  it.each([
    ["lleno", "Ahora no hay", false],
    ["sin-sorteos", "Ahora no hay", false],
    ["ya", "Ya los pediste", false],
    ["error", "No hubo respuesta", true],
  ] as const)("si no llega (%s), el motivo va 1,5 s en la tecla y la opción %s", async (recibo, motivo, queda) => {
    await abrir(fuentes({ recibo }));
    tecla().click();
    await pasa(2_000);
    expect(tecla().textContent).toBe(motivo);
    expect(tecla().classList.contains("tecla-motivo")).toBe(true);
    await pasa(MOTIVO_MS);
    expect(!!hoja()?.querySelector('[data-forma="regalo"]')).toBe(queda);
    expect(tecla().textContent).toBe(queda ? "Dame mis 5 sorteos" : "Pagar 0,50 dólares");
  });
});

describe("el regalo que no llegó con sorteos en la cuenta, y cerrar mientras se pide", () => {
  it.each([
    ["lleno-con-sorteos", "Ahora no hay"],
    ["ya-con-sorteos", "Ya los pediste"],
  ] as const)("%s: no dice que llegaron, dice el motivo, y desde el sello se cierra para que vuelva a mirar", async (recibo, motivo) => {
    const { eleccion } = await abrir(fuentes({ desde: "sello", recibo }));
    tecla().click();
    await pasa(2_000);
    expect(hoja()?.querySelector(".hoja-aviso")).toBeNull();
    expect(tecla().textContent).toBe(motivo);
    await pasa(MOTIVO_MS);
    await expect(eleccion).resolves.toEqual({ que: "regalo" });
  });

  it("lleno-con-sorteos desde Tu cuenta: el motivo, la fila se va y la tecla pasa a Listo", async () => {
    await abrir(fuentes({ recibo: "lleno-con-sorteos" }));
    tecla().click();
    await pasa(2_000);
    expect(tecla().textContent).toBe("Ahora no hay");
    await pasa(MOTIVO_MS);
    expect(hoja()?.querySelector('[data-forma="regalo"]')).toBeNull();
    expect(hoja()?.querySelector(".hoja-aviso")).toBeNull();
    expect(tecla().textContent).toBe("Listo");
  });

  it.each([
    ["dado", { que: "regalo" }],
    ["ya-con-sorteos", { que: "regalo" }],
    ["error", { que: "cerrar" }],
  ] as const)("cerrar mientras se pide (%s): la hoja se va y lo que devuelve espera la respuesta", async (recibo, esperada) => {
    const { eleccion } = await abrir(fuentes({ desde: "sello", recibo }));
    tecla().click();
    await pasa(100);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await pasa();
    expect(hoja()).toBeNull();
    let resuelta: EleccionDeLaHoja | null = null;
    void eleccion.then((e) => (resuelta = e));
    await pasa(100);
    expect(resuelta).toBeNull();
    await pasa(2_000);
    expect(resuelta).toEqual(esperada);
  });

  it("cerrada mientras se pide, se puede abrir otra enseguida", async () => {
    const { eleccion } = await abrir(fuentes({ desde: "sello" }));
    tecla().click();
    await pasa(100);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await pasa();
    const otra = abrirHojaDeSumar(fuentes({ desde: "sello" }));
    await pasa();
    expect(hoja()).not.toBeNull();
    expect(otra).not.toBe(eleccion);
  });
});

describe("pagar, el cupón, Prueba y cerrar", () => {
  it("el contador respeta el mínimo y el máximo, y Pagar devuelve el producto y la cantidad con el total de varsDelTotal", async () => {
    const { eleccion } = await abrir(fuentes({ regalo: async () => null }));
    expect((accion("menos") as HTMLButtonElement).disabled).toBe(true);
    const marcas: string[] = [];
    for (let n = 1; n < 50; n++) {
      if ([1, 2, 7].includes(n)) marcas.push(tecla().textContent ?? "");
      (accion("mas") as HTMLButtonElement).click();
      await pasa();
    }
    marcas.push(tecla().textContent ?? "");
    expect(marcas).toEqual([1, 2, 7, 50].map((n) => `Pagar ${varsDelTotal(UNIDAD, n, "es").total}`));
    expect((accion("mas") as HTMLButtonElement).disabled).toBe(true);
    expect(hoja()?.querySelector(".paso-dice")?.textContent).toBe("50 sorteos");
    tecla().click();
    await expect(eleccion).resolves.toEqual({ que: "pagar", producto: UNIDAD, cantidad: 50 });
  });

  it("con las dos formas, tocar el contador elige Dólares digitales", async () => {
    await abrir(fuentes());
    expect(tecla().textContent).toBe("Dame mis 5 sorteos");
    (accion("mas") as HTMLButtonElement).click();
    await pasa();
    expect(tecla().textContent).toBe("Pagar 1 dólar");
    expect((hoja()?.querySelector('input[value="dolares"]') as HTMLInputElement).checked).toBe(true);
  });

  it("Tengo un cupón y Sortear en Prueba cierran la hoja y devuelven lo elegido", async () => {
    const a = await abrir(fuentes({ desde: "sello" }));
    accion("cupon")?.click();
    await expect(a.eleccion).resolves.toEqual({ que: "cupon" });
    const b = await abrir(fuentes({ desde: "sello" }));
    accion("prueba")?.click();
    await expect(b.eleccion).resolves.toEqual({ que: "prueba" });
  });

  it("mientras se pide el regalo, Tengo un cupón y Sortear en Prueba quedan apagados y la respuesta no se pierde", async () => {
    const { eleccion } = await abrir(fuentes({ desde: "sello", recibo: "dado" }));
    tecla().click();
    await pasa(100);
    expect((accion("cupon") as HTMLButtonElement).disabled).toBe(true);
    expect((accion("prueba") as HTMLButtonElement).disabled).toBe(true);
    accion("cupon")?.click();
    accion("prueba")?.click();
    await pasa(2_000 + CIERRE_TRAS_REGALO_MS);
    await expect(eleccion).resolves.toEqual({ que: "regalo" });
  });

  it("Escape cierra, devuelve cerrar y el foco vuelve a quien la abrió", async () => {
    const { eleccion } = await abrir(fuentes());
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await expect(eleccion).resolves.toEqual({ que: "cerrar" });
    expect(document.activeElement).toBe(opener);
  });
});

describe("la fila del QR", () => {
  it("no paga: abre su vista sin tecla, Volver deja el foco en la fila y Escape cierra la hoja entera", async () => {
    const f = fuentes();
    const { eleccion } = await abrir(f);
    const fila = accion("qr") as HTMLButtonElement;
    expect(fila.getAttribute("aria-label")).toBe("QR de tu banco. Muy pronto. Todavía no se puede pagar así.");
    fila.click();
    await pasa();
    expect(hoja()?.querySelector(".dlg-h")?.textContent).toBe("QR de tu banco");
    expect(hoja()?.querySelector(".hoja-marca-qr")?.textContent).toBe("Muy pronto");
    expect([...(hoja()?.querySelectorAll(".hoja-dato") ?? [])].map((x) => x.textContent)).toEqual([
      "Tu identidad, una vez",
      "Primera vez: 4 dólares más y 2 sorteos de regalo",
      "Después: 0,50 dólares más",
    ]);
    expect((hoja()?.querySelector(".dlg-pie") as HTMLElement).hidden).toBe(true);
    expect(f.recibir).not.toHaveBeenCalled();
    const volver = hoja()?.querySelector<HTMLButtonElement>(".hoja-volver");
    expect(volver?.getAttribute("aria-label")).toBe("Volver");
    volver?.click();
    await pasa();
    expect(document.activeElement).toBe(accion("qr"));
    expect(hoja()?.querySelector(".dlg-h")?.textContent).toBe("Sumar sorteos");
    accion("qr")?.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await expect(eleccion).resolves.toEqual({ que: "cerrar" });
  });

  it("con la compra con QR prendida no sale", async () => {
    await abrir(fuentes({ qrActiva: true }));
    expect(accion("qr")).toBeNull();
  });
});

describe("Quiero más eventos (#775)", () => {
  const nada = (o: Partial<FuentesDeLaHoja> = {}): FuentesDeLaHoja => fuentes({ venta: false, regalo: async () => null, ...o });
  const pieza = (): HTMLElement | null => hoja()?.querySelector<HTMLElement>(".pedir-eventos") ?? null;
  beforeEach(() => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
  });
  afterEach(() => vi.unstubAllEnvs());

  /** No le queda ninguno, y los gratis que ya recibió son de `mes`. */
  const sinNinguno = (mes: string | null = null, puede = () => true): NonNullable<FuentesDeLaHoja["pedir"]> => ({ leer: async () => ({ mes }), puede });
  const cerrar = async (): Promise<void> => {
    (hoja()?.querySelector('[data-dlg="x"]') as HTMLButtonElement).click();
    await pasa(10_000);
  };

  it("sin nada que sume ahora, es la principal, con cuándo tiene más y el cupón debajo, y no pasa de las palabras de la hoja", async () => {
    const abrirEnlace = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    for (const l of ["es", "en"] as const) {
      setLang(l);
      await abrir(nada({ pedir: sinNinguno("2026-12") }));
      expect(pieza()?.querySelector("p")?.textContent).toBe(l === "es" ? "El 1 de enero podés pedir 5 más, mientras haya lugar." : "Get 5 more on January 1, while there's room.");
      expect(accion("cupon")).not.toBeNull();
      const palabras = [...(hoja()?.querySelectorAll(".dlg-h, .pedir-eventos p, .pedir-eventos button, .cuadro, .hoja-qr-texto, .hoja-marca") ?? [])].map((x) => x.textContent).join(" ");
      expect(palabras.split(/\s+/u).filter(Boolean).length, palabras).toBeLessThanOrEqual(25);
      accion("pedir-eventos")?.click();
      expect(pieza()?.querySelector('[role="status"]')?.textContent).toContain("hola@tinkazo.app");
      (hoja()?.querySelector('[data-dlg="x"]') as HTMLButtonElement).click();
      await pasa(10_000);
    }
    expect(abrirEnlace).toHaveBeenCalledTimes(2);
    abrirEnlace.mockRestore();
  });

  it("con el regalo o la compra a mano no está, y sin pedirlo tampoco", async () => {
    for (const f of [fuentes({ pedir: sinNinguno() }), fuentes({ regalo: async () => null, pedir: sinNinguno() }), nada()]) {
      await abrir(f);
      expect(hoja()).not.toBeNull();
      expect(pieza()).toBeNull();
      (hoja()?.querySelector('[data-dlg="x"]') as HTMLButtonElement).click();
      await pasa(10_000);
    }
  });

  it("si le queda alguno o no se sabe, no está: el mensaje dice que se le acabaron. Y la hoja no espera de más", async () => {
    const noSeSabe: NonNullable<FuentesDeLaHoja["pedir"]>["leer"][] = [async () => null, () => Promise.reject(new TypeError("Failed to fetch")), () => new Promise(() => undefined)];
    for (const leer of noSeSabe) {
      await abrir(nada({ pedir: { leer, puede: () => true } }));
      await pasa(TOPE_DE_LECTURA_MS);
      expect(tecla().dataset.accion).toBe("ninguna");
      expect(accion("cupon")).not.toBeNull();
      expect(pieza()).toBeNull();
      await cerrar();
    }
    // Lo que se sabe sin la fecha sale igual, solo con que nos escriba.
    await abrir(nada({ pedir: sinNinguno() }));
    expect(pieza()?.querySelector("p")?.textContent).toBe("Si los necesitás ahora, escribinos.");
  });

  it("si pidió los gratis y no llegaron, queda Quiero más eventos", async () => {
    await abrir(fuentes({ venta: false, recibo: "lleno", pedir: sinNinguno() }));
    expect(pieza()).toBeNull();
    tecla().click();
    await pasa(2_000 + MOTIVO_MS);
    expect(accion("pedir-eventos")?.textContent).toBe("Quiero más eventos");
  });

  it("con un sorteo sin terminar no está, y si empezó con la hoja abierta el toque no abre nada", async () => {
    const abrirEnlace = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    let libre = false;
    await abrir(nada({ pedir: sinNinguno(null, () => libre) }));
    expect(pieza()).toBeNull();
    await cerrar();
    libre = true;
    await abrir(nada({ pedir: sinNinguno(null, () => libre) }));
    expect(pieza()).not.toBeNull();
    libre = false;
    accion("pedir-eventos")?.click();
    expect(abrirEnlace).not.toHaveBeenCalled();
    expect(pieza()).toBeNull();
    abrirEnlace.mockRestore();
  });
});

describe("el precio en la moneda de esta persona (VITE_PRECIOS_LOCALES)", () => {
  const cuerpo = (): string => hoja()?.querySelector(".dlg-cuerpo")?.innerHTML ?? "";
  const renglon = (): string | undefined => hoja()?.querySelector("[data-usd]")?.textContent?.replaceAll("\u00a0", " ");
  /** Lo que baja después, ya bajado: acá se mira la hoja, no la red. */
  const conLoQueBaja = async (): Promise<void> => {
    vi.useRealTimers();
    await import("../precios/linea");
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 25));
    localStorage.setItem("tinkazo.moneda", "BOB");
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it("prendido, al lado del precio en dólares va cuánto es más o menos, y cambia con la cantidad", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    await abrir(fuentes({ regalo: async () => null }));
    expect(hoja()?.querySelector(".opcion-precio")?.textContent).toBe("0,50 dólares");
    expect(renglon()).toBe("unos Bs 6");
    accion("mas")?.click();
    accion("mas")?.click();
    expect(hoja()?.querySelector(".opcion-precio")?.textContent).toBe("1,50 dólares");
    expect(renglon()).toBe("unos Bs 18");
    expect(tecla().textContent).toBe("Pagar 1,50 dólares");
  });

  it("verlo en otra moneda es un botón, y elegirla no toca la compra", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    await abrir(fuentes({ regalo: async () => null }));
    const abrirMonedas = hoja()?.querySelector<HTMLButtonElement>(".tm-abrir");
    expect(abrirMonedas?.textContent).toBe("Ver en otra moneda");
    abrirMonedas?.click();
    hoja()?.querySelector<HTMLButtonElement>('[data-moneda="USD"]')?.click();
    expect(renglon()).toBe("");
    expect(hoja()?.querySelector(".opcion-precio")?.textContent).toBe("0,50 dólares");
    expect(localStorage.getItem("tinkazo.moneda")).toBe("USD");
  });

  it("sin nada para pagar no hay renglón ni botón", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    await abrir(fuentes({ oferta: async () => null }));
    expect(hoja()?.querySelector("[data-usd], .tm-elegir")).toBeNull();
  });

  it("apagada, vacía o con otra cosa, la hoja es la de siempre", async () => {
    await conLoQueBaja();
    const vistas: string[] = [];
    for (const v of [undefined, "", "0", " 1", "true"]) {
      vi.stubEnv("VITE_PRECIOS_LOCALES", v);
      await abrir(fuentes({ regalo: async () => null }));
      vistas.push(cuerpo());
      (hoja()?.querySelector('[data-dlg="x"]') as HTMLButtonElement | null)?.click();
      await pasa(10_000);
    }
    expect(vistas[0]).toContain("0,50 dólares");
    expect(new Set(vistas).size).toBe(1);
    expect(vistas[0]).not.toMatch(/data-usd|tm-/);
  });
});
