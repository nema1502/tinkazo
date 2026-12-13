// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { setLang } from "../idioma";
import { CUENTA, OTRA_CUENTA, SESION, prepararCelular, propio } from "./celular-falso";

const { cargar, comprobar } = vi.hoisted(() => ({ cargar: vi.fn(), comprobar: vi.fn() }));
vi.mock("./comprobar", () => {
  cargar();
  return { comprobar };
});

const resultado = { sorteo: "7", comprobante: "/verificar.html#rabc", ganadoras: [CUENTA] };
const montar = (gano: boolean) => prepararCelular({
  sesion: async () => SESION,
  yo: async () => ({ ...propio("sorteada"), sorteo: "7", ronda: 22, gano }),
  resultado: async () => gano ? resultado : { ...resultado, ganadoras: [OTRA_CUENTA] },
  movimientoReducido: () => true,
});

afterEach(() => {
  comprobar.mockReset();
  document.body.innerHTML = "";
  setLang("es");
});

it("300 celulares con resultado no bajan la comprobación ni leen la red sin un toque", async () => {
  for (let i = 0; i < 300; i++) {
    const { raiz, vista } = await montar(i % 2 === 0);
    expect(raiz.querySelector(".cmp-comprobar button")?.textContent).toBe("Comprobar yo");
    vista.desmontar();
  }
  await vi.dynamicImportSettled();
  expect(cargar).not.toHaveBeenCalled();
  expect(comprobar).not.toHaveBeenCalled();
}, 15000);

it("si /resultado falla, una persona puede volver a pedirlo sin perder el código ni duplicar pedidos", async () => {
  const pedir = vi.fn().mockResolvedValueOnce("red").mockResolvedValueOnce("red").mockResolvedValue(resultado);
  comprobar.mockResolvedValue("coincide");
  const { raiz, vista } = await prepararCelular({
    persona: { google: { montar: () => () => undefined }, pantallas: PANTALLAS_DE_PERSONA },
    sesion: async () => SESION,
    yo: async () => ({ ...propio("sorteada"), sorteo: "7", ronda: 22, gano: true, codigo: "4821" }),
    resultado: pedir,
  });
  const codigo = raiz.querySelector(".cmp-codigo");
  expect(codigo?.textContent).toBe("4821");
  const boton = () => raiz.querySelector<HTMLButtonElement>(".cmp-comprobar button")!;
  expect(pedir).toHaveBeenCalledTimes(1);
  boton().click();
  boton().click();
  await vi.dynamicImportSettled();
  expect(pedir).toHaveBeenCalledTimes(2);
  expect(comprobar).not.toHaveBeenCalled();
  expect(boton().textContent).toContain("Reintentar");
  boton().click();
  await vi.dynamicImportSettled();
  expect(pedir).toHaveBeenCalledTimes(3);
  expect(comprobar).toHaveBeenCalledTimes(1);
  expect(comprobar).toHaveBeenCalledWith(expect.objectContaining({ resultado }));
  expect(raiz.querySelector(".cmp-comprobar")?.textContent).toContain("El resultado coincide");
  expect(raiz.querySelector(".cmp-codigo")).toBe(codigo);
  vista.desmontar();
});

it("si el reloj ya pidió la lista, el toque comparte el pedido y el veredicto sigue a la vista", async () => {
  let responder!: (r: typeof resultado) => void;
  const pendiente = new Promise<typeof resultado>((resolver) => { responder = resolver; });
  const pedir = vi.fn().mockResolvedValueOnce("red").mockReturnValue(pendiente);
  comprobar.mockResolvedValue("coincide");
  const { raiz, vista, disparar } = await prepararCelular({
    persona: { google: { montar: () => () => undefined }, pantallas: PANTALLAS_DE_PERSONA },
    sesion: async () => SESION,
    yo: async () => ({ ...propio("sorteada"), sorteo: "7", ronda: 22, gano: true, codigo: "4821" }),
    resultado: pedir,
  });
  await disparar(60_000);
  expect(pedir).toHaveBeenCalledTimes(2);
  raiz.querySelector<HTMLButtonElement>(".cmp-comprobar button")!.click();
  responder(resultado);
  await vi.dynamicImportSettled();
  expect(pedir).toHaveBeenCalledTimes(2);
  expect(comprobar).toHaveBeenCalledTimes(1);
  expect(raiz.querySelector(".cmp-comprobar")?.textContent).toContain("El resultado coincide");
  expect(raiz.querySelector(".cmp-codigo")?.textContent).toBe("4821");
  expect(raiz.querySelector("h1")?.textContent).toBe("Ganaste");
  vista.desmontar();
});

it("solo un pedido por toque; permite reintentar sin repintar el premio y traduce el resultado", async () => {
  comprobar.mockRejectedValueOnce(new Error("sin conexión")).mockResolvedValueOnce("coincide");
  const { raiz, vista, deps, disparar } = await montar(true);
  const principal = raiz.querySelector(".cmp-gano .primary");
  const boton = () => raiz.querySelector<HTMLButtonElement>(".cmp-comprobar button")!;
  boton().click();
  boton().click();
  await vi.dynamicImportSettled();
  expect(comprobar).toHaveBeenCalledTimes(1);
  expect(comprobar).toHaveBeenCalledWith(expect.objectContaining({ resultado, sala: expect.objectContaining({ ronda: 22, sorteo: "7", total: 37 }) }));
  expect(raiz.querySelector(".cmp-comprobar")?.textContent).toContain("La red no responde");
  boton().click();
  await vi.dynamicImportSettled();
  expect(raiz.querySelector(".cmp-comprobar")?.textContent).toBe("Lista sellada antes del sorteo. El resultado coincide.");
  expect(raiz.querySelector(".cmp-gano .primary")).toBe(principal);
  setLang("en");
  vista.pintar();
  expect(raiz.querySelector(".cmp-comprobar")?.textContent).toBe("List sealed before the draw. The result matches.");
  expect(comprobar).toHaveBeenCalledTimes(2);
  deps.resultado = async () => ({ ...resultado, sorteo: "8" });
  await disparar(60_000);
  expect(boton().textContent).toBe("Check it myself");
  expect(comprobar).toHaveBeenCalledTimes(2);
  vista.desmontar();
});
