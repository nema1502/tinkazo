// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VALE_LO_LEIDO_MS, type Novedades, type RenglonLeido } from "../contrato-contacto";
import { INTENTOS_MS, guardarAlEntrar, loLeido, novedadesConElProveedor, seguirGuardando } from "./contacto";
import { CLAVE_POR_GUARDAR, dejarPorGuardar, porGuardar } from "./por-guardar";

/** Guardar quién es quien entró con el código de su correo: de fondo, con paciencia y sin lanzar nunca. */

const LEIDO: RenglonLeido = { version: "1", idioma: "es", aparato: "compu", novedades: true };
const GUARDADA: Novedades = { guardado: true, novedades: true };
const CUENTA = `G${"A".repeat(55)}`, OTRA = `G${"B".repeat(55)}`;
const T = Date.UTC(2026, 11, 25, 12, 0, 0);
const ya = async (): Promise<void> => undefined;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => vi.useRealTimers());

describe("al entrar con un código", () => {
  it("lo que se vio en la ventana, con el idioma y el aparato. Sin haberlo visto no hay nada que guardar", () => {
    expect(loLeido({ novedades: true })).toEqual(LEIDO);
    for (const nada of [null, undefined]) expect(loLeido(nada)).toBeNull();
  });

  it("si el servicio dice que espere, pide otra vez más tarde y con el token de ese momento", async () => {
    let n = 0;
    const esperas: number[] = [], pedir = vi.fn(async (): Promise<Novedades | "espera"> => (n < 3 ? "espera" : GUARDADA));
    expect(await guardarAlEntrar(CUENTA, LEIDO, async () => `token-${++n}`, pedir, async (ms) => (esperas.push(ms), void vi.setSystemTime(Date.now() + ms)))).toEqual(GUARDADA);
    // Cada intento dice cuánto hace que lo leyó: el servicio no lo toma por una aceptación nueva.
    expect(pedir.mock.calls).toEqual([[1, 0], [2, 15_000], [3, 75_000]].map(([i, hace]) => [`token-${i}`, { leido: LEIDO, hace }]));
    expect(esperas).toEqual(INTENTOS_MS.slice(1, 3));
  });

  it("para cuando ya salió, cuando el servicio no la conoce o cuando se acaban los intentos, y nunca lanza", async () => {
    const pedir = vi.fn(async () => null);
    expect(await guardarAlEntrar(CUENTA, LEIDO, async () => null, pedir, ya)).toBeNull();
    expect(pedir).not.toHaveBeenCalled();
    expect(await guardarAlEntrar(CUENTA, LEIDO, () => Promise.reject(new Error("corte")), pedir, ya)).toBeNull();
    expect(await guardarAlEntrar(CUENTA, LEIDO, async () => "t", pedir, ya)).toBeNull();
    expect(pedir).toHaveBeenCalledTimes(1);
    const cae = vi.fn(() => Promise.reject(new Error("corte")));
    expect(await guardarAlEntrar(CUENTA, LEIDO, async () => "t", cae, ya)).toBeNull();
    expect(cae).toHaveBeenCalledTimes(INTENTOS_MS.length);
  });
});

describe("si la página se cierra antes de que el servicio conteste", () => {
  it("lo leído y el sí quedan en el navegador, sin el correo, y al volver con esa cuenta salen una sola vez", async () => {
    const cae = vi.fn(async (): Promise<"espera"> => "espera"), anda = vi.fn(async () => GUARDADA);
    await guardarAlEntrar(CUENTA, LEIDO, async () => "t", cae, ya);
    expect(JSON.parse(localStorage.getItem(CLAVE_POR_GUARDAR) ?? "null")).toEqual({ cuenta: CUENTA, leido: LEIDO, hora: T });
    // Volvió dos veces y a la primera tampoco contestó: sigue siendo la misma lectura.
    vi.setSystemTime(T + 60_000);
    await seguirGuardando(CUENTA, async () => "t", cae, ya);
    vi.setSystemTime(T + 3_600_000);
    expect(await seguirGuardando(OTRA, async () => "t", anda, ya)).toBeNull();
    expect(anda).not.toHaveBeenCalled();
    expect(await seguirGuardando(CUENTA, async () => "t2", anda, ya)).toEqual(GUARDADA);
    expect(anda.mock.calls).toEqual([["t2", { leido: LEIDO, hace: 3_600_000 }]]);
    expect(localStorage.getItem(CLAVE_POR_GUARDAR)).toBeNull();
    expect(await seguirGuardando(CUENTA, async () => "t", anda, ya)).toBeNull();
    expect(anda).toHaveBeenCalledTimes(1);
  });

  it("sin su sesión, o con un servicio de antes que no la conoce, sigue pendiente. Entrar otra vez sin marcar no pierde el sí", async () => {
    await guardarAlEntrar(CUENTA, LEIDO, async () => null, vi.fn(), ya);
    const deAntes = vi.fn(async () => null);
    await seguirGuardando(CUENTA, async () => "t", deAntes, ya);
    expect(porGuardar(CUENTA)).toEqual({ leido: LEIDO, hora: T });
    vi.setSystemTime(T + 5_000);
    await guardarAlEntrar(CUENTA, { ...LEIDO, aparato: "celular", novedades: false }, async () => "t", deAntes, ya);
    // El sí es el de antes, con su hora. Si lo vuelve a marcar, es de ahora.
    expect(deAntes).toHaveBeenLastCalledWith("t", { leido: { ...LEIDO, aparato: "celular" }, hace: 5_000 });
    await guardarAlEntrar(CUENTA, LEIDO, async () => "t", deAntes, ya);
    expect(deAntes).toHaveBeenLastCalledWith("t", { leido: LEIDO, hace: 0 });
  });

  it("a la semana no vale más, y con otra cuenta no hereda nada", () => {
    dejarPorGuardar(CUENTA, LEIDO, 1);
    expect(porGuardar(CUENTA, VALE_LO_LEIDO_MS)).toEqual({ leido: LEIDO, hora: 1 });
    // Tampoco se borra si la pregunta es por otra cuenta y todavía vale.
    expect(porGuardar(OTRA, VALE_LO_LEIDO_MS)).toBeNull();
    expect(localStorage.getItem(CLAVE_POR_GUARDAR)).not.toBeNull();
    expect(porGuardar(CUENTA, VALE_LO_LEIDO_MS + 1)).toBeNull();
    // Y la vencida no queda en el navegador.
    expect(localStorage.getItem(CLAVE_POR_GUARDAR)).toBeNull();
    dejarPorGuardar(CUENTA, LEIDO, 1);
    // Con el reloj atrasado después, no se sabe cuánto hace.
    expect(porGuardar(CUENTA, 0)).toBeNull();
    expect(dejarPorGuardar(OTRA, { ...LEIDO, novedades: false }, 2).leido.novedades).toBe(false);
    localStorage.setItem(CLAVE_POR_GUARDAR, "{");
    expect(porGuardar(CUENTA)).toBeNull();
  });
});

it("en Tu cuenta mira y cambia sus novedades con esa misma sesión", async () => {
  const pedir = vi.fn(async (): Promise<Novedades | "espera"> => GUARDADA);
  const preguntar = novedadesConElProveedor(CUENTA, async () => "t", pedir);
  expect(await preguntar()).toEqual(GUARDADA);
  await preguntar({ novedades: false, frase: "1" });
  expect(pedir.mock.calls).toEqual([["t", {}], ["t", { cambio: { novedades: false, frase: "1" } }]]);
  pedir.mockResolvedValue("espera");
  expect(await preguntar()).toBeNull();
  expect(await novedadesConElProveedor(CUENTA, async () => null, pedir)()).toBeNull();
});

it("al cambiarlas en Tu cuenta, el sí que no había salido ya no se manda. Solo si el servicio la tiene, y nunca el de otra cuenta", async () => {
  const pedir = vi.fn(async (): Promise<Novedades | "espera" | null> => ({ guardado: true, novedades: false }));
  const apagar = (cuenta: string) => novedadesConElProveedor(cuenta, async () => "t", pedir)({ novedades: false, frase: "1" });
  dejarPorGuardar(CUENTA, LEIDO);
  await novedadesConElProveedor(CUENTA, async () => "t", pedir)();
  await apagar(OTRA);
  for (const r of ["espera", null, { guardado: false, novedades: false }] as const) {
    pedir.mockResolvedValueOnce(r);
    await apagar(CUENTA);
  }
  expect(porGuardar(CUENTA)).toEqual({ leido: LEIDO, hora: T });
  await apagar(CUENTA);
  expect(localStorage.getItem(CLAVE_POR_GUARDAR)).toBeNull();
});
