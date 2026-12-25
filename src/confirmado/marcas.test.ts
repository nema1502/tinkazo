// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { decirAhoraNo, ENTRE_RENGLONES_MS, faltaEntrar, marcar, marcasDe, tomarLaQueFalta, VALE_MS, vaElRenglon, volvioSinCuenta } from "./marcas";

beforeEach(() => {
  localStorage.clear();
  faltaEntrar(null);
});
afterEach(() => void vi.useRealTimers());

it("cada persona tiene lo suyo, y en el navegador no queda quién es", () => {
  marcar("tk:ana", { ahoraNo: true });
  marcar("tk:beto", { fiesta: true });
  marcar("tk:ana", { fue: 5 });
  expect(marcasDe("tk:ana")).toMatchObject({ ahoraNo: true, fue: 5 });
  expect(marcasDe("tk:beto")).toMatchObject({ fiesta: true });
  expect(marcasDe("tk:nora")).toEqual({});
  marcar("tk:ana", { ahoraNo: undefined });
  expect(marcasDe("tk:ana").ahoraNo).toBeUndefined();
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/ana|beto/u);
});

it("lo guardado roto no rompe nada", () => {
  for (const x of ["{", "3", "[null,1,{}]"]) {
    localStorage.setItem("tinkazo.confirmado", x);
    expect(marcasDe("tk:ana")).toEqual({});
  }
  marcar("tk:ana", { fiesta: true });
  expect(marcasDe("tk:ana").fiesta).toBe(true);
});

it("el renglón sale una vez por semana, tres en total, y nunca después de un Ahora no", () => {
  const dia = ENTRE_RENGLONES_MS / 7, hoy = 100 * dia;
  expect(vaElRenglon("tk:ana", hoy)).toBe(true);
  marcar("tk:ana", { veces: 1, ultima: hoy });
  expect([vaElRenglon("tk:ana", hoy + 6 * dia), vaElRenglon("tk:ana", hoy + 7 * dia)]).toEqual([false, true]);
  marcar("tk:ana", { veces: 3 });
  expect(vaElRenglon("tk:ana", hoy + 90 * dia)).toBe(false);
  marcar("tk:beto", { ahoraNo: true });
  expect(vaElRenglon("tk:beto", hoy)).toBe(false);
});

it("Ahora no también deja de esperar lo que estaba en marcha", () => {
  marcar("tk:ana", { fue: 5, a: "#sortear", volvio: true, fiesta: true });
  decirAhoraNo("tk:ana");
  expect(marcasDe("tk:ana")).toEqual({ de: expect.any(String), ahoraNo: true, fiesta: true });
});

it("quien volvió sin su cuenta es quien se fue último, y sin nadie que se haya ido no se anota nada", () => {
  marcar("tk:beto", { fiesta: true });
  volvioSinCuenta();
  expect(marcasDe("tk:beto").volvio).toBeUndefined();
  marcar("tk:ana", { fue: 9 });
  marcar("tk:nora", { fue: 5 });
  volvioSinCuenta();
  expect([marcasDe("tk:ana").volvio, marcasDe("tk:nora").volvio]).toEqual([true, undefined]);
});

it("el número de quien tiene que entrar se usa una sola vez, aguanta una recarga y vence", async () => {
  faltaEntrar("abc");
  vi.resetModules();
  const recargada = await import("./marcas");
  expect([recargada.tomarLaQueFalta(), recargada.tomarLaQueFalta()]).toEqual(["abc", null]);
  vi.useFakeTimers({ toFake: ["Date"] });
  faltaEntrar("abc");
  vi.setSystemTime(Date.now() + VALE_MS + 1);
  expect(tomarLaQueFalta()).toBeNull();
});
