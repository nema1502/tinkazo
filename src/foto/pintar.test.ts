// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { pngDe } from "./pintar";

it.each([true, false])("vacía el lienzo recién al recibir la respuesta del navegador (hay PNG: %s)", async (ok) => {
  const lienzo = document.createElement("canvas");
  lienzo.width = 1080;
  lienzo.height = 1920;
  const respuesta = ok ? new Blob(["foto"], { type: "image/png" }) : null;
  const convertir = vi.fn<HTMLCanvasElement["toBlob"]>();
  lienzo.toBlob = convertir;
  const foto = pngDe(async () => lienzo);
  await Promise.resolve();
  expect(convertir).toHaveBeenCalledWith(expect.any(Function), "image/png");
  expect([lienzo.width, lienzo.height]).toEqual([1080, 1920]);
  convertir.mock.calls[0]![0](respuesta);
  expect(await foto).toBe(respuesta);
  expect([lienzo.width, lienzo.height]).toEqual([0, 0]);
});

it("vacía también el lienzo si el navegador lanza al convertir", async () => {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 1080;
  lienzo.toBlob = () => { throw new DOMException(); };
  expect(await pngDe(async () => lienzo)).toBeNull();
  expect([lienzo.width, lienzo.height]).toEqual([0, 0]);
});

it("sigue devolviendo null si ni siquiera se pudo armar el lienzo", async () => {
  expect(await pngDe(async () => { throw new DOMException(); })).toBeNull();
});
