// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import type { Oferta } from "../stellar/alta-oferta";
import { type EleccionDeLaHoja, type FuentesDeLaHoja, TOPE_DE_MIS_DOLARES_MS, abrirHojaDeSumar } from "./sumar-sorteos";
import { type EntradaDeLaHoja, type LoDeMisDolares, TOPE_DE_LECTURA_MS, TOPE_DE_PALABRAS, contarPalabras, vistaDeLaHoja } from "./sumar-sorteos-vista";

/** Con Mis dólares en la hoja de sumar (#725): va primero, abre en cinco, dice las tres cosas, y apagada la hoja es la de siempre. */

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
  it("va primero, en cinco, con lo que cuesta, lo que hay y lo que queda", () => {
    const v = vistaDeLaHoja(entrada());
    expect(v.opciones.map((o) => [o.forma, o.nombre, o.precio])).toEqual([["mis-dolares", "Con Mis dólares", "US$ 2,45"], ["dolares", "Otra app", null]]);
    expect(v.opciones[0]?.contador).toMatchObject({ cantidad: 5, menosApagado: true, masApagado: false });
    expect(v.opciones[0]?.detalle).toBe("Valen un año. Tenés 10,00. Te quedan 7,55.");
    expect(v.tecla).toEqual({ accion: "mis-dolares", icono: "pago", texto: "Confirmá con Google" });
    expect(v.antesDeLaTecla).toBe("Elegí ana@example.org");
  });

  it("si no alcanza dice cuánto falta y lleva a cargar", () => {
    const v = vistaDeLaHoja(entrada({ misDolares: { ...MIS, saldo: "1.0000000" } }));
    expect(v.opciones[0]?.detalle).toBe("Valen un año. Tenés 1,00. Te faltan 1,45.");
    expect(v.tecla).toMatchObject({ accion: "cargar", texto: "Cargar mi cuenta" });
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
    for (const [idioma, unAno, treinta] of [["es", "Valen un año.", "Valen 30 días."], ["en", "Valid one year.", "Valid 30 days."]] as const) {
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
          for (const mis of [{ ...MIS, saldo, ventana: false }, { ...MIS, saldo, solo: true }]) {
            const v = vistaDeLaHoja(entrada({ idioma, elegida, misDolares: mis }));
            expect(contarPalabras(v.aLaVista), v.aLaVista.join(" | ")).toBeLessThanOrEqual(TOPE_DE_PALABRAS);
          }
        }
  });

  it("con la bandera apagada la hoja es la de siempre, aunque le lleguen los datos", () => {
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "");
    const { misDolares: _, ...sinEso } = entrada();
    expect(vistaDeLaHoja(entrada())).toEqual(vistaDeLaHoja(sinEso));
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
  const tecla = (): HTMLButtonElement => hoja()?.querySelector(".tecla") as HTMLButtonElement;
  const fila = (f: string): HTMLInputElement | null | undefined => hoja()?.querySelector<HTMLInputElement>(`input[value="${f}"]`);
  const nombres = (): (string | null | undefined)[] => [...(hoja()?.querySelectorAll(".opcion") ?? [])].map((x) => x.querySelector(".opcion-nombre")?.textContent);
  const tarda = <T,>(x: T, ms: number) => (): Promise<T> => new Promise((r) => setTimeout(() => r(x), ms));

  it("con Mis dólares lento, el regalo y el cupón salen a tiempo, y su fila se prende en su lugar sin mover la elegida", async () => {
    const [e] = await abrir(fuentes({ regalo: async () => 5, misDolares: { leer: tarda<LoDeMisDolares | null>(MIS, 4_000) } }));
    await pasa(TOPE_DE_LECTURA_MS);
    const antes = nombres();
    expect(antes).toHaveLength(3);
    expect(antes[1]).toBe("Con Mis dólares");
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
    expect(tecla().textContent).toBe("Confirmá con Google");
    tecla().click();
    expect(await e).toMatchObject({ que: "mis-dolares", cantidad: 5 });
  });

  it("si al final no se puede, la fila se va y lo demás sigue", async () => {
    await abrir(fuentes({ misDolares: { leer: tarda<LoDeMisDolares | null>(null, 2_000) } }));
    await pasa(TOPE_DE_LECTURA_MS);
    expect(nombres()).toEqual(["Con Mis dólares", "Otra app"]);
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
    hoja()?.querySelector<HTMLElement>('[data-accion="mas"]')?.click();
    expect(hoja()?.querySelector(".opcion-detalle")?.textContent).toBe("Valen un año. Tenés 10,00. Te quedan 7,06.");
    expect(tecla().getAttribute("aria-describedby")).toBe("sumar-antes");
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

  it("los precios que tardan no la dejan afuera, y si se abrió solo para esto y no se puede, se cierra sola", async () => {
    const [e] = await abrir(fuentes({ oferta: () => new Promise((r) => setTimeout(() => r(VENTA), 2_000)) }));
    expect(tecla().textContent).toBe("Revisando tu cuenta…");
    await pasa(2_000);
    expect(fila("mis-dolares")?.disabled).toBe(false);
    hoja()?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
    expect(await e).toEqual({ que: "cerrar" });
    const [otra] = await abrir(fuentes({ misDolares: { leer: async () => null, soloPara: true } }));
    expect(await otra).toEqual({ que: "no-se-ofrece" });
    expect(hoja()).toBeNull();
  });
});
