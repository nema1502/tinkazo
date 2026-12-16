// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { asentar, CUENTA, OTRA_CUENTA, prepararCelular, propio, SESION } from "./celular-falso";
import type { Consulta, Dictamen } from "./comprobar";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

async function preparar(gano: boolean, sorteo = "7") {
  const comprobar = vi.fn<(datos: Consulta) => Promise<Dictamen>>().mockResolvedValue("coincide");
  const cargar = vi.fn(async () => ({ comprobar }));
  const mundo = await prepararCelular({
    sesion: async () => SESION,
    yo: async () => ({ ...propio("sorteada"), gano, ronda: 1000, sorteo }),
    resultado: async () => ({ ganadoras: [gano ? CUENTA : OTRA_CUENTA], comprobante: "/verificar.html#abc" }),
    bajarComprobacion: cargar,
  });
  const boton = () => mundo.raiz.querySelector<HTMLButtonElement>(".cmp-comprobar button");
  return { ...mundo, comprobar, cargar, boton };
}

it.each([true, false])("solo carga al tocar, una vez y sin repintar (ganó: %s)", async (gano) => {
  const { raiz, comprobar, cargar, boton, vista } = await preparar(gano);
  const principal = raiz.querySelector(".primary");
  expect(principal).not.toBeNull();
  expect(cargar).not.toHaveBeenCalled();
  expect(boton()?.textContent).toBe("Comprobar yo");
  comprobar.mockRejectedValueOnce(new Error("red"));
  boton()!.click();
  boton()!.click();
  await asentar();
  expect(cargar).toHaveBeenCalledTimes(1);
  expect(comprobar).toHaveBeenCalledTimes(1);
  expect(boton()?.textContent).toContain("Reintentar");
  boton()!.click();
  await asentar();
  expect(raiz.textContent).toContain("Mismo resultado");
  expect(raiz.querySelector(".primary")).toBe(principal);
  vista.desmontar();
});

it("no pega una respuesta a otra vista al desmontar", async () => {
  const { raiz, comprobar, boton, vista } = await preparar(true);
  let resolver!: (dato: Dictamen) => void;
  comprobar.mockReturnValueOnce(new Promise((resolve) => { resolver = resolve; }));
  boton()!.click();
  await asentar();
  vista.pintar();
  expect(boton()?.disabled).toBe(true);
  vista.desmontar();
  resolver("coincide");
  await asentar();
  expect(raiz.textContent).not.toContain("Mismo resultado");
});

it("al colgarse la descarga deja reintentar y no lanza lecturas automáticas", async () => {
  const { comprobar, cargar, boton, vista } = await preparar(true);
  let entregar!: (modulo: Awaited<ReturnType<typeof cargar>>) => void;
  cargar.mockReturnValueOnce(new Promise((resolve) => { entregar = resolve; }));
  boton()!.click();
  await vi.advanceTimersByTimeAsync(15_000);
  expect(boton()?.textContent).toBe("Sin respuesta. Reintentar");
  entregar({ comprobar });
  await asentar();
  expect(comprobar).not.toHaveBeenCalled();
  vista.desmontar();
});

it("el mismo plazo cubre la comprobación colgada, incluso si el SDK tarda después de Horizon", async () => {
  const { comprobar, boton, vista, raiz } = await preparar(true);
  let resolver!: (dato: Dictamen) => void;
  comprobar.mockReturnValueOnce(new Promise((resolve) => { resolver = resolve; }));
  boton()!.click();
  await asentar();
  expect(comprobar).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(boton()?.disabled).toBe(false);
  expect(boton()?.textContent).toBe("Sin respuesta. Reintentar");
  expect(comprobar.mock.calls[0]![0].signal?.aborted).toBe(true);
  boton()!.click();
  await asentar();
  expect(comprobar).toHaveBeenCalledTimes(2);
  expect(raiz.textContent).toContain("Mismo resultado");
  resolver("sin-confirmar");
  await asentar();
  expect(raiz.textContent).toContain("Mismo resultado");
  vista.desmontar();
});

it("sin número del sorteo no ofrece confirmar", async () => {
  const { boton, vista } = await preparar(false, "");
  expect(boton()).toBeNull();
  vista.desmontar();
});
