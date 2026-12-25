// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { guardarLoQuePedia, tomarLoQuePedia } from "./entrar-de-nuevo";

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = '<button id="btn-freeze"></button>';
});

describe("volver a la ventana de entrar después de recargar", () => {
  it("vuelve a las billeteras con lo que decía y a dónde iba el foco, una sola vez", () => {
    const volverA = document.getElementById("btn-freeze") as HTMLElement;
    guardarLoQuePedia({ motivo: "Entrá para sellar tu lista", detalle: "Con otra cuenta.", volverA });
    expect(tomarLoQuePedia()).toEqual({ paso: "billetera", motivo: "Entrá para sellar tu lista", detalle: "Con otra cuenta.", volverA });
    expect(tomarLoQuePedia()).toBeNull();
  });

  it("si hacía falta una cuenta con dirección, sigue haciendo falta", () => {
    guardarLoQuePedia({ conDireccion: true });
    expect(tomarLoQuePedia()).toEqual({ paso: "billetera", conDireccion: true });
  });

  it("sin motivo alcanza con el paso, y lo que no se entiende no abre nada", () => {
    guardarLoQuePedia({});
    expect(tomarLoQuePedia()).toEqual({ paso: "billetera" });
    sessionStorage.setItem("tinkazo.ingresar.sigue", "{roto");
    expect(tomarLoQuePedia()).toBeNull();
  });
});
