import { expect, it } from "vitest";
import { Gobernador3D } from "./calidad";

it.each([false, true])("el 3D baja con 14 cuadros perdidos de 48 (con ritmo previo de 30: %s)", (prior) => {
  const changes: string[] = [];
  const governor = new Gobernador3D("media", (level) => changes.push(level));
  for (let i = 0; i < 30; i++) governor.cuadro(33.4);
  if (prior) {
    for (let i = 0; i < 48; i++) governor.cuadro(i === 10 ? 66.8 : 33.4);
    expect(changes).toEqual([]);
  }
  for (let i = 0; i < 48; i++) governor.cuadro(i < 34 ? 33.4 : 66.8);
  expect(changes).toEqual(["baja"]);
});
