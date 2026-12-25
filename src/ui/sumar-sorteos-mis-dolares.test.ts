// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import type { Oferta } from "../stellar/alta-oferta";
import { type EleccionDeLaHoja, type FuentesDeLaHoja, TOPE_DE_MIS_DOLARES_MS, abrirHojaDeSumar } from "./sumar-sorteos";
import { type EntradaDeLaHoja, type LoDeMisDolares, TOPE_DE_LECTURA_MS, TOPE_DE_PALABRAS, contarPalabras, vistaDeLaHoja } from "./sumar-sorteos-vista";

/** Mis dólares en la hoja de sumar (#725): va primero, abre en cinco, dice cuánto cuesta y cuánto queda, y apagada la hoja es la de siempre. */

const VENTA: Oferta = { alta: null, paquetes: [{ id: "sorteo", usdc: "0.49", sorteos: 1, dias: 365, unidad: { minimo: 1, maximo: 50, paso: 1 } }] };
const MIS: LoDeMisDolares = { saldo: "10.0000000", ventana: true, correo: "ana@example.org" };
const entrada = (o: Partial<EntradaDeLaHoja> = {}): EntradaDeLaHoja => ({ desde: "cuenta", idioma: "es", regalo: null, venta: true, oferta: VENTA, acceso: true, cupon: true, puedePrueba: true, qrActiva: false, misDolares: MIS, ...o });

beforeEach(() => {
  vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
  setLang("es");
});
afterEach(() => {
  // Una hoja abierta no deja abrir la siguiente.
  document.querySelector<HTMLElement>('[data-hoja="sumar"] [data-dlg="x"]')?.click();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("lo que dice la fila", () => {
  it("va primero, en cinco, con lo que cuesta y lo que queda", () => {
    const v = vistaDeLaHoja(entrada());
    expect(v.opciones.map((o) => [o.forma, o.nombre, o.precio])).toEqual([["mis-dolares", "Mis dólares", "Total US$ 2,45"], ["dolares", "Otra app", null]]);
    expect(v.opciones[0]?.contador).toMatchObject({ cantidad: 5, menosApagado: true, masApagado: false });
    expect(v.opciones[0]?.detalle).toBe("Valen un año. Quedan US$ 7,55.");
    expect(v.tecla).toEqual({ accion: "mis-dolares", icono: "pago", texto: "Pagar US$ 2,45 con Google" });
    expect(v.antesDeLaTecla).toBe("Elegí ana@example.org");
  });

  it("si no alcanza dice cuánto falta y lleva a cargar, y dice que se abre Google solo si se abre", () => {
    const v = vistaDeLaHoja(entrada({ misDolares: { ...MIS, saldo: "1.0000000" } }));
    expect(v.opciones[0]?.detalle).toBe("Valen un año. Faltan US$ 1,45.");
    expect(v.tecla).toMatchObject({ accion: "cargar", texto: "Cargar dólares" });
    expect(v.antesDeLaTecla).toBe("Se abre Google: elegí ana@example.org");
    expect(vistaDeLaHoja(entrada({ misDolares: { ...MIS, saldo: "1.0000000", ventana: false } })).antesDeLaTecla).toBeUndefined();
    expect(v.conDolares?.falta).toBe("1.4500000");
  });

  it("sin saber lo que hay no dice ningún número, y sin ventana la tecla dice cuánto se paga", () => {
    const v = vistaDeLaHoja(entrada({ misDolares: { ...MIS, saldo: null, ventana: false } }));
    expect(v.opciones[0]?.detalle).toBe("Valen un año.");
    expect(v.tecla?.texto).toBe("Pagar US$ 2,45");
    expect(v.antesDeLaTecla).toBeUndefined();
  });

  it("dice cuánto vale antes de pagar, con los días que dice el servidor y en los dos idiomas", () => {
    const deTreinta: Oferta = { alta: null, paquetes: [{ ...(VENTA.paquetes[0] as Oferta["paquetes"][number]), dias: 30 }] };
    for (const [idioma, unAno, treinta] of [["es", "Valen un año.", "Valen 30 días."], ["en", "One-year validity.", "30-day validity."]] as const) {
      expect(vistaDeLaHoja(entrada({ idioma })).opciones[0]?.detalle).toContain(unAno);
      expect(vistaDeLaHoja(entrada({ idioma, oferta: deTreinta })).opciones[0]?.detalle).toContain(treinta);
    }
  });

  it("llega hasta el tope del servidor, y si no vende cinco juntos no va", () => {
    expect(vistaDeLaHoja(entrada({ cantidadConDolares: 50 })).opciones[0]?.contador).toMatchObject({ cantidad: 50, masApagado: true });
    const deACuatro: Oferta = { alta: null, paquetes: [{ ...(VENTA.paquetes[0] as Oferta["paquetes"][number]), unidad: { minimo: 1, maximo: 4, paso: 1 } }] };
    expect(vistaDeLaHoja(entrada({ oferta: deACuatro })).opciones.map((o) => o.forma)).toEqual(["dolares"]);
  });

  it("con un regalo para pedir, el regalo sigue primero y es el elegido", () => {
    const v = vistaDeLaHoja(entrada({ regalo: 5 }));
    expect(v.opciones.map((o) => o.forma)).toEqual(["regalo", "mis-dolares", "dolares"]);
    expect(v.elegida).toBe("regalo");
  });

  it("nunca desde el sello, sin venta o sin acceso", () => {
    for (const o of [{ desde: "sello" as const }, { venta: false }, { acceso: false }]) expect(vistaDeLaHoja(entrada(o)).opciones.some((x) => x.forma === "mis-dolares"), JSON.stringify(o)).toBe(false);
  });

  it("ninguna vista pasa de 25 palabras, en los dos idiomas", () => {
    for (const idioma of ["es", "en"] as const)
      for (const saldo of ["10.0000000", "1.0000000", null])
        for (const elegida of ["mis-dolares", "dolares"] as const) {
          // Con la cuenta de siempre no hay ventana. Con la de Tinkazo sí, y no hay otra app.
          for (const mis of [{ ...MIS, saldo, ventana: false }, { ...MIS, saldo }]) {
            const v = vistaDeLaHoja(entrada({ idioma, elegida, misDolares: mis, soloConMisDolares: mis.ventana }));
            expect(contarPalabras(v.aLaVista), v.aLaVista.join(" | ")).toBeLessThanOrEqual(TOPE_DE_PALABRAS);
          }
        }
  });

  it("con una compra en camino lo dice en una línea corta, y todo lo demás sigue igual", () => {
    const { aLaVista: _, ...sinUna } = vistaDeLaHoja(entrada());
    for (const [idioma, dice] of [["es", "Hay una compra en camino."], ["en", "A purchase is on its way."]] as const) {
      const v = vistaDeLaHoja(entrada({ idioma, compraEnCamino: true }));
      expect(v.compraEnCamino).toBe(dice);
      expect(v.aLaVista).toContain(dice);
    }
    const { aLaVista: __, compraEnCamino: ___, ...conUna } = vistaDeLaHoja(entrada({ compraEnCamino: true }));
    expect(conUna).toEqual(sinUna);
  });

  it("si no contestó, la fila queda y lo dice: viene elegida la que anda, y tocarla ofrece probar de nuevo", () => {
    const sin = { misDolares: null, sinRespuesta: true };
    const v = vistaDeLaHoja(entrada(sin));
    expect(v.opciones.map((o) => [o.forma, o.nombre, o.detalle])).toEqual([["mis-dolares", "Mis dólares", "No hubo respuesta"], ["dolares", "Otra app", undefined]]);
    expect([v.elegida, v.tecla?.accion, v.qr]).toEqual(["dolares", "pagar", null]);
    expect(vistaDeLaHoja(entrada({ ...sin, elegida: "mis-dolares" })).tecla).toMatchObject({ accion: "de-nuevo", texto: "Probar de nuevo" });
    expect(vistaDeLaHoja(entrada({ ...sin, soloConMisDolares: true })).tecla?.accion).toBe("de-nuevo");
    // Lo que ya se sabe la deja afuera: no hay nada que volver a probar.
    for (const o of [{ acceso: false }, { venta: false }, { desde: "sello" as const }, { oferta: { alta: null, paquetes: [] } }]) expect(vistaDeLaHoja(entrada({ ...sin, ...o })).opciones.some((x) => x.forma === "mis-dolares"), JSON.stringify(o)).toBe(false);
  });

  it("con la bandera apagada la hoja es la de siempre, aunque le lleguen los datos", () => {
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "");
    const { misDolares: _, ...sinEso } = entrada();
    expect(vistaDeLaHoja(entrada({ sinRespuesta: true, compraEnCamino: true }))).toEqual(vistaDeLaHoja(sinEso));
  });
});

describe("la hoja", () => {
  const hoja = (): HTMLElement | null => document.querySelector('[data-hoja="sumar"]');
  const pasa = (ms = 0): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
  const fuentes = (o: Partial<FuentesDeLaHoja> = {}): FuentesDeLaHoja => ({
    desde: "cuenta",
    venta: true,
    cupon: true,
    qrActiva: false,
    puedePrueba: () => true,
    regalo: async () => null,
    oferta: async () => VENTA,
    acceso: async () => true,
    recibir: async () => "error",
    misDolares: { leer: async () => MIS },
    ...o,
  });
  async function abrir(f: FuentesDeLaHoja): Promise<Promise<EleccionDeLaHoja>[]> {
    vi.useFakeTimers();
    document.body.innerHTML = "";
    const e = abrirHojaDeSumar(f);
    await pasa();
    return [e];
  }
  const tecla = (): HTMLButtonElement => hoja()?.querySelector(".dlg-pie .tecla") as HTMLButtonElement;
  const fila = (f: string): HTMLInputElement | null | undefined => hoja()?.querySelector<HTMLInputElement>(`input[value="${f}"]`);
  const nombres = (): (string | null | undefined)[] => [...(hoja()?.querySelectorAll(".opcion") ?? [])].map((x) => x.querySelector(".opcion-nombre")?.textContent);
  const tarda = <T,>(x: T, ms: number) => (): Promise<T> => new Promise((r) => setTimeout(() => r(x), ms));

  it("con Mis dólares lento, el regalo y el cupón salen a tiempo, y su fila se prende en su lugar sin mover la elegida", async () => {
    const [e] = await abrir(fuentes({ regalo: async () => 5, misDolares: { leer: tarda<LoDeMisDolares | null>(MIS, 4_000) } }));
    await pasa(TOPE_DE_LECTURA_MS);
    const antes = nombres();
    expect(antes).toHaveLength(3);
    expect(antes[1]).toBe("Mis dólares");
    expect(fila("mis-dolares")?.disabled).toBe(true);
    expect(fila("regalo")?.checked).toBe(true);
    expect(hoja()?.querySelector('[data-accion="cupon"]')).not.toBeNull();
    const dijo = tecla().textContent;
    await pasa(4_000);
    expect(nombres()).toEqual(antes);
    expect(fila("mis-dolares")?.disabled).toBe(false);
    expect(fila("regalo")?.checked).toBe(true);
    expect(tecla().textContent).toBe(dijo);
    expect(hoja()?.querySelectorAll(".paso")).toHaveLength(0);
    fila("mis-dolares")?.click();
    expect(tecla().textContent).toBe("Pagar US$ 2,45 con Google");
    tecla().click();
    expect(await e).toMatchObject({ que: "mis-dolares", cantidad: 5 });
  });

  it("si al final no se puede, la fila se va y lo demás sigue", async () => {
    await abrir(fuentes({ misDolares: { leer: tarda<LoDeMisDolares | null>(null, 2_000) } }));
    await pasa(TOPE_DE_LECTURA_MS);
    expect(nombres()).toEqual(["Mis dólares", "Otra app"]);
    await pasa(2_000);
    expect(nombres()).toHaveLength(1);
    expect(tecla().dataset.accion).toBe("pagar");
  });

  it("los dos lentos no suman sus topes: a los seis segundos ya se sabe", async () => {
    await abrir(fuentes({ oferta: tarda<Oferta | null>(VENTA, 11_000), misDolares: { leer: tarda<LoDeMisDolares | null>(MIS, 5_500), cantidad: 8 } }));
    await pasa(TOPE_DE_MIS_DOLARES_MS);
    expect(tecla().getAttribute("aria-busy")).toBeNull();
  });

  it("sumar uno más cambia el precio y lo que queda, y la tecla devuelve lo que se vio", async () => {
    const [e] = await abrir(fuentes());
    const seOye = hoja()?.querySelector('.sr-only[role="status"]');
    expect(seOye?.textContent).toBe("");
    hoja()?.querySelector<HTMLElement>('[data-accion="mas"]')?.click();
    expect(hoja()?.querySelector(".opcion-detalle")?.textContent).toBe("Valen un año. Quedan US$ 7,06.");
    // La misma zona de antes del toque: una que nace con su texto no se anuncia.
    expect(seOye?.isConnected).toBe(true);
    expect(seOye?.textContent).toBe("6 sorteos. Total US$ 2,94. Quedan US$ 7,06.");
    expect(hoja()?.querySelectorAll('.opcion-bloque [aria-live="polite"]')).toHaveLength(0);
    expect(tecla().getAttribute("aria-describedby")).toBe("sumar-antes sumar-detalle");
    expect(document.getElementById("sumar-antes")?.textContent).toContain("ana@example.org");
    tecla().click();
    expect(await e).toEqual({ que: "mis-dolares", producto: VENTA.paquetes[0], cantidad: 6, total: "2.94", tenia: "10.0000000" });
  });

  it("si no alcanza, la tecla devuelve cuánto falta y cuántos había elegido", async () => {
    const [e] = await abrir(fuentes({ misDolares: { leer: async () => ({ ...MIS, saldo: "1.0000000" }), cantidad: 8 } }));
    tecla().click();
    expect(await e).toEqual({ que: "cargar", cantidad: 8, falta: "2.9200000" });
  });

  it("al volver de cargar trae lo elegido, también con un regalo a mano", async () => {
    const [e] = await abrir(fuentes({ regalo: async () => 5, misDolares: { leer: async () => MIS, cantidad: 8 } }));
    expect(hoja()?.querySelector(".paso-dice")?.textContent).toBe("8 sorteos");
    tecla().click();
    expect(await e).toMatchObject({ que: "mis-dolares", cantidad: 8 });
  });

  it("con la sesión propia no hay otra app: la tecla sigue revisando en su lugar, y si al final no se puede queda lo demás", async () => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    const [e] = await abrir(fuentes({ qrActiva: true, puedePrueba: () => false, pedir: { leer: async () => ({ mes: null }), puede: () => true }, misDolares: { leer: tarda<LoDeMisDolares | null>(null, 3_000), solo: true } }));
    await pasa(TOPE_DE_LECTURA_MS);
    expect(nombres()).toEqual(["Mis dólares"]);
    expect(hoja()?.textContent).not.toContain("Los gratis");
    expect(tecla().getAttribute("aria-busy")).toBe("true");
    expect(hoja()?.querySelector('[data-accion="cupon"]')).not.toBeNull();
    expect(hoja()?.textContent).not.toContain("Quiero más eventos");
    await pasa(3_000);
    expect(nombres()).toEqual([]);
    expect(tecla().hidden).toBe(true);
    expect(hoja()?.textContent).toContain("Quiero más eventos");
    hoja()?.querySelector<HTMLElement>('[data-accion="cupon"]')?.click();
    expect(await e).toEqual({ que: "cupon" });
  });

  it("con la sesión propia, si acá no se puede comprar dice dónde se piden los gratis, y con otra forma de pagar no", async () => {
    const nada = { leer: async () => null };
    await abrir(fuentes({ qrActiva: true, puedePrueba: () => false, misDolares: { ...nada, solo: true } }));
    expect(hoja()?.textContent).toContain("Los gratis se piden una vez por mes, en Tu cuenta.");
    expect(hoja()?.querySelector('[data-accion="cupon"]')).not.toBeNull();
    hoja()?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
    await pasa();
    await abrir(fuentes({ misDolares: nada }));
    expect(hoja()?.textContent).not.toContain("Los gratis");
  });

  it("con la sesión propia, si no hubo respuesta lo dice y ofrece probar de nuevo, no los gratis", async () => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    const solo = { solo: true as const, cantidad: 8 };
    const pedir = { leer: async () => ({ mes: null }), puede: () => true };
    const nunca = (): Promise<never> => new Promise(() => undefined);
    const CASOS: Partial<FuentesDeLaHoja>[] = [
      { misDolares: { ...solo, leer: async () => "sin-respuesta" as const } },
      { misDolares: { ...solo, leer: nunca } },
      { misDolares: { ...solo, leer: async () => MIS }, oferta: async () => null },
      { misDolares: { ...solo, leer: async () => MIS }, oferta: nunca },
    ];
    for (const caso of CASOS) {
      const [e] = await abrir(fuentes({ qrActiva: true, puedePrueba: () => false, pedir, ...caso }));
      await pasa(TOPE_DE_MIS_DOLARES_MS + TOPE_DE_LECTURA_MS);
      expect(hoja()?.querySelector(".dlg-cuerpo")?.textContent).toContain("No hubo respuesta");
      expect(hoja()?.querySelector('.sr-only[role="status"]')?.textContent).toBe("No hubo respuesta");
      expect(hoja()?.textContent).not.toMatch(/Los gratis|Quiero más eventos/);
      expect(tecla().textContent).toBe("Probar de nuevo");
      tecla().click();
      expect(await e).toEqual({ que: "de-nuevo", cantidad: 8 });
    }
  });

  it("con la cuenta de siempre es la misma regla: sin respuesta la fila no se va, nada se corre, y probar de nuevo devuelve lo elegido", async () => {
    for (const leer of [tarda("sin-respuesta" as const, 3_000), (): Promise<never> => new Promise(() => undefined)]) {
      const [e] = await abrir(fuentes({ misDolares: { leer } }));
      await pasa(TOPE_DE_LECTURA_MS);
      const antes = nombres();
      expect(antes).toEqual(["Mis dólares", "Otra app"]);
      const dijo = tecla().textContent;
      await pasa(TOPE_DE_MIS_DOLARES_MS);
      expect(nombres()).toEqual(antes);
      expect(tecla().textContent).toBe(dijo);
      expect(hoja()?.querySelector(".opcion-detalle")?.textContent).toBe("No hubo respuesta");
      expect(hoja()?.querySelector('.sr-only[role="status"]')?.textContent).toBe("No hubo respuesta");
      expect(fila("mis-dolares")?.disabled).toBe(false);
      fila("mis-dolares")?.click();
      expect(tecla().textContent).toBe("Probar de nuevo");
      tecla().click();
      expect(await e).toEqual({ que: "de-nuevo", cantidad: null });
    }
  });

  it("si vuelve de cargar y no hay respuesta, sigue en Mis dólares y no lo manda a pagar desde otra app", async () => {
    await abrir(fuentes({ misDolares: { leer: async () => "sin-respuesta" as const, cantidad: 8 } }));
    expect(fila("mis-dolares")?.checked).toBe(true);
    expect(tecla().textContent).toBe("Probar de nuevo");
  });

  it("la compra en camino se dice arriba y no frena nada", async () => {
    let enCamino = true;
    const [e] = await abrir(fuentes({ misDolares: { leer: async () => MIS, enCamino: () => enCamino } }));
    expect(hoja()?.querySelector(".dlg-cuerpo")?.firstElementChild?.textContent).toBe("Hay una compra en camino.");
    enCamino = false;
    hoja()?.querySelector<HTMLElement>('[data-accion="mas"]')?.click();
    expect(hoja()?.textContent).not.toContain("en camino");
    tecla().click();
    expect(await e).toMatchObject({ que: "mis-dolares", cantidad: 6 });
  });

  it("el precio en la moneda de la persona va al lado del que se ve, por ese total", async () => {
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    const linea = await import("../precios/linea");
    localStorage.setItem(linea.CLAVE_DE_LA_MONEDA, "BOB");
    await abrir(fuentes({ qrActiva: true }));
    await vi.waitFor(() => expect(hoja()?.querySelector("[data-usd]")).not.toBeNull());
    const renglon = (): HTMLElement | null | undefined => hoja()?.querySelector<HTMLElement>("[data-usd]");
    expect(renglon()?.previousElementSibling?.getAttribute("data-forma")).toBe("mis-dolares");
    expect(renglon()?.dataset.usd).toBe("24500000");
    fila("dolares")?.click();
    expect(renglon()?.previousElementSibling?.getAttribute("data-forma")).toBe("dolares");
    localStorage.clear();
  });

  it("los precios que tardan no la dejan afuera", async () => {
    const [e] = await abrir(fuentes({ oferta: () => new Promise((r) => setTimeout(() => r(VENTA), 2_000)) }));
    expect(tecla().textContent).toBe("Revisando tu cuenta…");
    await pasa(2_000);
    expect(fila("mis-dolares")?.disabled).toBe(false);
    hoja()?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
    expect(await e).toEqual({ que: "cerrar" });
  });
});
