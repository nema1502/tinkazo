/**
 * @vitest-environment jsdom
 */
import { AccessibilitySystem, type Renderer } from "pixi.js";
import { expect, it } from "vitest";
import { sinBotonDelMotor } from "./sin-boton-del-motor";

it("en un celular, el botón en inglés que agrega el motor no se alcanza con el teclado ni con el lector, y al terminar se va", () => {
  const celular = { phone: true, tablet: false, any: true, android: { device: true } };
  const accessibility = new AccessibilitySystem({ runners: { postrender: { add() {}, remove() {} } } } as unknown as Renderer, celular as never);
  const boton = document.querySelector("button");
  expect(boton?.title).toContain("accessibility");
  sinBotonDelMotor({ accessibility });
  expect(getComputedStyle(boton as HTMLElement).display).toBe("none");
  // El motor lo saca él mismo al terminar el show: tiene que seguir donde lo dejó.
  expect(() => accessibility.destroy()).not.toThrow();
  expect(document.querySelector("button")).toBeNull();
});

it("en la compu no hay botón y no pasa nada", () => {
  expect(() => sinBotonDelMotor({ accessibility: { hookDiv: null } })).not.toThrow();
});
