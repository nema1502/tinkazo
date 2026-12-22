import { InstancedMesh, Matrix4, Points, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { crearRondaDeVelas } from "./ejemplo-velas";
import { crearArgolla, crearPalo, crearRegalo, crearVela, crearVenda, MECHA, type Cosa } from "./utileria";
import { LUZ } from "./vinilo";

const COSAS: [string, () => Cosa, alto: number][] = [["la vela", crearVela, 10], ["la argolla", crearArgolla, 13], ["el palo", crearPalo, 43], ["la venda", crearVenda, 16], ["el regalo", crearRegalo, 22]];

describe("lo que la gente lleva", () => {
  it.each(COSAS)("%s se moldea entera, se agarra por el cero y se suelta del todo", (_nombre, crear, alto) => {
    const { malla, destruir } = crear(), pos = malla.geometry.getAttribute("position").array, y = Array.from(pos).filter((_, i) => i % 3 === 1);
    expect(Array.from(pos).every(Number.isFinite)).toBe(true);
    expect(Math.min(...y)).toBeLessThan(1.5);
    expect(Math.max(...y) - Math.min(...y)).toBeLessThan(alto);
    expect(malla.geometry.index!.count / 3).toBeLessThan(2900);
    let sueltos = 0;
    malla.geometry.addEventListener("dispose", () => sueltos++);
    destruir();
    expect(sueltos).toBe(1);
  });
});

describe("la ronda de velas del ejemplo", () => {
  const k = (n: string): Clave => clave(n)!, quienes = ["Ana", "Beto", "Nora"].map(k), lugar = (i: number): { x: number; z: number; giro: number } => ({ x: i * 40, z: 0, giro: 0 });
  const datos = (r: ReturnType<typeof crearRondaDeVelas>): Float32Array => (r.gente.malla.material as unknown as { userData: { datos: Float32Array } }).userData.datos;

  it("la vela apagada no alumbra, no tiene fuego y deja a la persona en penumbra", () => {
    const r = crearRondaDeVelas(quienes, lugar, "lejos");
    r.cuadro(1, (i) => (i === 1 ? 0 : 1), [40, 100, 100]);
    const fila = datos(r).length / 3, luz = (i: number): number => datos(r)[i * fila + LUZ * 4 + 3]!, penumbra = (i: number): number => datos(r)[i * fila + (LUZ + 1) * 4]!;
    expect([luz(0) > 1, luz(1), luz(2) > 1]).toEqual([true, 0, true]);
    expect([penumbra(0), penumbra(2)]).toEqual([0, 0]);
    expect(penumbra(1)).toBeGreaterThan(0.5);
    const [cera, fuego] = r.gente.malla.children.filter((x): x is InstancedMesh => x instanceof InstancedMesh), m = new Matrix4(), ancho = (i: number): number => { fuego!.getMatrixAt(i, m); return new Vector3().setFromMatrixScale(m).x; };
    expect(ancho(0)).toBeGreaterThan(0.5);
    expect(ancho(1)).toBe(0);
    // El fuego sale de la mecha de su propia vela, y la vela está adelante de quien la cuida.
    const vela = new Matrix4();
    cera!.getMatrixAt(2, vela);
    fuego!.getMatrixAt(2, m);
    const mecha = new Vector3(0, MECHA, 0).applyMatrix4(vela), base = new Vector3().setFromMatrixPosition(m);
    expect(mecha.distanceTo(base)).toBeLessThan(1);
    expect(Math.abs(base.x - 80)).toBeLessThan(3);
    expect(base.z).toBeGreaterThan(6);
    expect(r.gente.malla.children.some((x) => x instanceof Points)).toBe(true);
    r.destruir();
  });

  it("a la misma hora, el mismo cuadro, y todas las velas prendidas son iguales de fuertes", () => {
    const uno = crearRondaDeVelas(quienes, lugar, "lejos"), otro = crearRondaDeVelas(quienes, lugar, "lejos");
    otro.cuadro(7, () => 0.2, [0, 0, 100]);
    for (const r of [uno, otro]) r.cuadro(2.5, () => 1, [0, 0, 100]);
    expect(Array.from(datos(uno))).toEqual(Array.from(datos(otro)));
    uno.destruir();
    otro.destruir();
  });
});
