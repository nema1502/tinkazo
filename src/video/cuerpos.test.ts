import { Plane, Vector3, type Material, type Mesh } from "three";
import { expect, it } from "vitest";
import { abrigado } from "../games/tres/gente/abrigo";
import { crearGente } from "../games/tres/gente/gente";
import { clave } from "../personajes/clave";
import { armarPersona, armarPremio, cortar } from "./cuerpos";
import { armarGente, type Plato } from "./plato";

const plato = { guardar: <T>(x: T): T => x } as unknown as Plato;

it("una persona es su muñeco de vinilo, y a quien no tiene nombre no se le inventa uno", () => {
  expect(armarPersona(plato, clave("Nora Flores")).sala?.cuantos).toBe(1);
  const nadie = armarPersona(plato, null);
  expect([nadie.sala, nadie.grupo.children.length]).toEqual([null, 0]);
  expect(() => cortar(nadie, 10, new Plane())).not.toThrow();
});

it("va con la ropa del juego, si el juego viste a todos: quien ganó es el mismo que corrió", () => {
  const nora = clave("Nora Flores"), forma = (vestuario?: typeof abrigado): number[] => {
    const p = { ...plato, vestuario } as Plato, una = armarPersona(p, nora).sala!, sala = armarGente(p, [nora], [{ x: 0, y: 0, z: 0, talla: 1, penumbra: 0 }]).grupo.children[0] as Mesh;
    return [una.malla.geometry.drawRange.count, sala.geometry.drawRange.count];
  };
  const suya = [crearGente([nora!], { distancia: "cerca", vestuario: abrigado }), crearGente([nora!], { distancia: "lejos", vestuario: abrigado })].map((g) => g.malla.geometry.drawRange.count);
  expect(forma(abrigado)).toEqual(suya);
  expect(forma()).not.toEqual(suya);
});

it("se la corta donde empieza su nombre, esté donde esté su carta", () => {
  const quien = armarPersona(plato, clave("Nora Flores")), corta = new Plane();
  quien.grupo.position.set(30, 12, 5);
  quien.grupo.scale.setScalar(2);
  cortar(quien, 13, corta);
  const lejos = (y: number): number => corta.distanceToPoint(new Vector3(0, y, 0));
  expect(lejos(12 + 13 * 2)).toBeCloseTo(0, 6);
  expect(lejos(60)).toBeGreaterThan(0);
  expect((quien.sala?.malla.material as Material).clippingPlanes).toEqual([corta]);
});

it("el premio mide lo que se le pide", () => {
  expect(armarPremio(plato, "gorra", 68).children[0]?.scale.x).toBe(2);
});
