// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { asentar, CUENTA, OTRA_CUENTA, prepararCelular, propio, SESION } from "./celular-falso";
import { BAJAR_MS, cerrarLaComprobacion } from "./comprobar-abrir";
import type { ParaComprobar } from "./comprobar-panel";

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
