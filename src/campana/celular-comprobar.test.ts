// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { TEXTOS_JUNTOS } from "../juntos/textos";
import { asentar, CUENTA, OTRA_CUENTA, prepararCelular, propio, SESION } from "./celular-falso";
import { BAJAR_MS, cerrarLaComprobacion } from "./comprobar-abrir";
import type { ParaComprobar } from "./comprobar-panel";
import { TEXTOS_CAMPANA } from "./textos";
import { TEXTOS_COMPROBAR } from "./textos-comprobar";

/** La hoja de la ventana llega adentro del módulo: en las pruebas, una de mentira. */
vi.mock("./comprobar-panel.css?inline", () => ({ default: ".cyo { color: teal }" }));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cerrarLaComprobacion();
  vi.useRealTimers();
});

async function preparar(gano: boolean, comprobante: string | null = "/verificar.html#abc") {
  const cerrar = vi.fn();
  const abrirPanel = vi.fn((_: ParaComprobar, __: HTMLElement) => cerrar);
  const cargar = vi.fn(async () => ({ abrirPanel }));
  const mundo = await prepararCelular({
    sesion: async () => SESION,
    yo: async () => ({ ...propio("sorteada"), gano, ronda: 1000, sorteo: "7" }),
    resultado: async () => ({ ganadoras: [gano ? CUENTA : OTRA_CUENTA], comprobante }),
    bajarComprobacion: cargar,
  });
  const boton = () => mundo.raiz.querySelector<HTMLButtonElement>("[data-comprobar]");
  return { ...mundo, abrirPanel, cerrar, cargar, boton };
}

it.each([true, false])("un solo toque, una sola descarga y un solo pedido aunque se toque dos veces (ganó: %s)", async (gano) => {
  const { raiz, abrirPanel, cargar, boton, vista } = await preparar(gano);
  expect(cargar).not.toHaveBeenCalled();
  expect(boton()?.textContent).toBe("Comprobar yo");
  // Ganaste tiene lo suyo como principal. A quien no salió, comprobar es lo que le queda.
  expect(raiz.querySelectorAll(".primary")).toHaveLength(1);
  expect(boton()?.classList.contains("primary")).toBe(!gano);
  boton()!.click();
  expect(boton()?.getAttribute("aria-busy")).toBe("true");
  boton()!.click();
  await asentar();
  expect(cargar).toHaveBeenCalledTimes(1);
  expect(abrirPanel).toHaveBeenCalledTimes(1);
  const [para, volverA] = abrirPanel.mock.calls[0]!;
  expect(volverA).toBe(boton());
  expect(para).toMatchObject({ idioma: "es", quien: "cuenta", detalles: "/verificar.html#abc" });
  expect(para.consulta()).toMatchObject({ persona: CUENTA, gano, ganadoras: [gano ? CUENTA : OTRA_CUENTA], sorteo: "7", ronda: 1000, comprobante: "/verificar.html#abc" });
  expect(boton()?.hasAttribute("aria-busy")).toBe(false);
  vista.desmontar();
});

it.each([true, false])("sin conexión para bajar la ventana lo dice, deja probar de nuevo y vuelve a poner el comprobante a mano (ganó: %s)", async (gano) => {
  const { raiz, abrirPanel, cargar, boton, vista } = await preparar(gano);
  const enlace = () => raiz.querySelector('#cmp-estado a[href="/verificar.html#abc"]');
  expect(enlace()).toBeNull();
  cargar.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  boton()!.click();
  await asentar();
  expect(boton()?.textContent).toBe("No hay conexión. Probar de nuevo");
  // Hay navegadores que no vuelven a pedir lo que falló: siempre queda un camino, y una sola acción principal.
  expect(enlace()?.textContent).toBe("Ver cómo se eligió");
  expect(raiz.querySelectorAll(".primary")).toHaveLength(1);
  boton()!.click();
  await asentar();
  expect(abrirPanel).toHaveBeenCalledTimes(1);
  expect(boton()?.textContent).toBe("Comprobar yo");
  expect(enlace()).toBeNull();
  vista.desmontar();
});

it("una descarga colgada se suelta sola, y si termina después no abre nada", async () => {
  const { abrirPanel, cargar, boton, vista } = await preparar(true);
  let entregar!: (m: Awaited<ReturnType<typeof cargar>>) => void;
  cargar.mockReturnValueOnce(new Promise((listo) => { entregar = listo; }));
  boton()!.click();
  await vi.advanceTimersByTimeAsync(BAJAR_MS);
  expect(boton()?.textContent).toContain("Probar de nuevo");
  entregar({ abrirPanel });
  await asentar();
  expect(abrirPanel).not.toHaveBeenCalled();
  vista.desmontar();
});

it("al irse de la página se cierra la ventana, y la que estaba bajando no se abre", async () => {
  const m = await preparar(true);
  m.boton()!.click();
  await asentar();
  m.vista.desmontar();
  expect(m.cerrar).toHaveBeenCalledTimes(1);
  const otra = await preparar(true);
  otra.boton()!.click();
  otra.vista.desmontar();
  await asentar();
  expect(otra.abrirPanel).not.toHaveBeenCalled();
});

it("si la pantalla se repinta, el botón vuelve con el idioma de ahora", async () => {
  const { boton, vista } = await preparar(false);
  setLang("en");
  vista.pintar();
  expect(boton()?.textContent).toBe("Check for myself");
  setLang("es");
  vista.desmontar();
});

it("con un comprobante que no trae la lista queda el enlace de siempre, y sin comprobante no hay nada que tocar", async () => {
  const demo = await preparar(true, "/verificar.html?demo=1");
  expect(demo.boton()).toBeNull();
  expect(demo.raiz.querySelector('a[href="/verificar.html?demo=1"]')?.textContent).toBe("Ver cómo se eligió");
  demo.vista.desmontar();
  const sin = await preparar(true, null);
  expect(sin.boton()).toBeNull();
  sin.vista.desmontar();
});

it.each([true, false])("Comprobar yo va donde estaba el enlace: la acción principal queda igual y en su lugar (ganó: %s)", async (gano) => {
  // Las medidas en 320 y 360 px con el navegador están en docs/ux.md. Esto cuida lo que las hace valer: la misma casilla.
  const lugar = (e: Element | null | undefined) => e && { padre: e.parentElement?.className, en: [...(e.parentElement?.children ?? [])].indexOf(e) };
  const conEnlace = await preparar(gano, "/verificar.html?demo=1");
  const enlace = conEnlace.raiz.querySelector('#cmp-estado a[href="/verificar.html?demo=1"]');
  const antes = { lugar: lugar(enlace), principal: conEnlace.raiz.querySelector("#cmp-estado .cmp-accion")?.outerHTML ?? null };
  conEnlace.vista.desmontar();
  const conBoton = await preparar(gano);
  expect(lugar(conBoton.boton())).toEqual(antes.lugar);
  if (gano) {
    // En Ganaste va en el bloque de arriba, y Recibir mi premio sigue sola abajo, igual que con el enlace.
    expect(conBoton.boton()?.closest(".cmp-hero") && !conBoton.boton()?.closest(".cmp-accion")).toBe(true);
    expect(conBoton.raiz.querySelector("#cmp-estado .cmp-accion")?.outerHTML ?? null).toBe(antes.principal);
  } else {
    // A quien no salió el enlace era la principal: el botón la reemplaza, en la misma casilla y con el mismo color.
    expect(conBoton.raiz.querySelector("#cmp-estado .cmp-accion .primary")).toBe(conBoton.boton());
  }
  conBoton.vista.desmontar();
});

describe("si la red falla al comprobar", () => {
  /** Lo que diría que la persona no está en la lista, que no ganó o que perdió. Una falla de la red no dice nada de eso. */
  const VEREDICTO = /no est[áa]s|no est[áa] en|not on|isn't on|no (te )?toc[óo]|perdi|lost|no ganaste|didn't win|otra persona|someone else/iu;

  it.each(["es", "en"] as const)("la ventana lo dice sin veredicto y deja probar de nuevo, en %s", async (idioma) => {
    const panel = await import("./comprobar-panel");
    const comprobar = vi.fn(async () => Promise.reject(new TypeError("Failed to fetch")));
    const m = await preparar(false);
    const deVerdad = vi.fn((para: ParaComprobar, b: HTMLElement) => panel.abrirPanel({ ...para, comprobar }, b));
    m.cargar.mockImplementation(async () => ({ abrirPanel: deVerdad as unknown as typeof m.abrirPanel }));
    setLang(idioma);
    m.vista.pintar();
    m.boton()!.click();
    await asentar();
    const ventana = document.querySelector("dialog.cyo");
    const texto = TEXTOS_COMPROBAR[idioma];
    expect(ventana?.querySelector("h2")?.textContent).toBe(texto.sinLeer);
    expect(ventana?.textContent).toContain(texto.sinLeerB);
    expect(ventana?.textContent).not.toMatch(VEREDICTO);
    const otraVez = [...(ventana?.querySelectorAll<HTMLButtonElement>(".cyo-acc button") ?? [])].find((b) => b.textContent === texto.denuevo);
    expect(otraVez?.classList.contains("primary")).toBe(true);
    otraVez!.click();
    await asentar();
    expect(comprobar).toHaveBeenCalledTimes(2);
    setLang("es");
    m.vista.desmontar();
  });

  it("ninguna palabra de una falla, en la ventana ni en el botón, dice que no está o que no ganó", () => {
    const deFalla = ["leyendo", "leyendoB", "sinLeer", "sinLeerB", "sinDatosB", "viejoB", "mandar", "enlaceCopiado", "pendienteB", "selloDuda", "cuentaDuda", "nombreDuda", "listaDuda", "resultadoDuda", "denuevo", "detalles", "cerrar"] as const;
    for (const idioma of ["es", "en"] as const) {
      for (const clave of deFalla) expect(TEXTOS_COMPROBAR[idioma][clave]).not.toMatch(VEREDICTO);
      for (const clave of ["cpSinRed", "cpProbarDeNuevo"] as const) expect(TEXTOS_CAMPANA[idioma][clave]).not.toMatch(VEREDICTO);
      expect(TEXTOS_JUNTOS[idioma].jvComprobarFallo).not.toMatch(VEREDICTO);
      // La regla atrapa lo que dice quien de verdad no está en la lista.
      expect(TEXTOS_COMPROBAR[idioma].fuera).toMatch(VEREDICTO);
    }
  });
});
