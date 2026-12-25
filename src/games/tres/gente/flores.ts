/** La flor de quien va hecho a medida, y cómo se la apoya en su cabeza: va sobre el pelo (`a-medida-piezas.ts`) o sobre el gorro (`abrigo.ts`). */
import { bulto, girada, parejo, type Forma, type Taller } from "./malla";

/** Lleva algo moldeado en el cero hasta un lugar de la cabeza, mirando hacia afuera. */
export const lugar = (x: number, y: number, z: number, lado: number, sube: number) => (f: Forma): Forma => {
  const g = girada(girada(f, 0, -sube), 1, lado);
  return (u, v) => { const p = g(u, v); return [p[0] + x, p[1] + y, p[2] + z]; };
};
/** Una flor: un centro y sus pétalos en ronda. Con `funde`, cada pétalo pasa de un color a otro, del centro a la punta. */
export function flor(t: Taller, en: (f: Forma) => Forma, o: { petalos: number; radio: number; ancho: number; largo: number; centro: number; tinta: number; tintaCentro: number; funde?: readonly number[] }): void {
  t.tinta = o.tinta;
  for (let i = 0; i < o.petalos; i++) t.superficie(en(girada(bulto([0, o.radio, 0], [o.ancho, o.largo, 0.75]), 2, (360 * i) / o.petalos)), t.fino ? (o.funde ? 12 : 8) : 6, o.funde ? parejo(o.funde.length - 1) : t.fino ? 5 : 3, undefined, o.funde);
  t.tinta = o.tintaCentro;
  t.superficie(en(bulto([0, 0, 0.55], [o.centro, o.centro, 1.15])), t.fino ? 14 : 8, t.fino ? 6 : 4);
}
