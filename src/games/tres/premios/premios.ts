/**
 * Los premios de vinilo: cada cosa de la lista (`src/premios-vivos/catalogo.ts`) hecha juguete, de la misma caja que los muñecos. En 3D
 * (`crearPremio`) están listos para que quien gana ataje el suyo y baile con él en alto, y todavía no los usa ningún juego.
 *
 * Los moldes están por estante. De acá salen también las imágenes de `public/premios/`, que son las que se ven donde no hay un juego en
 * 3D: si cambia un molde se rehacen con `node scripts/premios-a-imagen.mjs`, y `premios.test.ts` avisa si alguien se olvidó.
 */
import type { Material } from "three";
import type { Pintable } from "../../../premios-vivos/dibujos";
import { HUESOS } from "../gente/cosas";
import { crearCosa, type Cosa } from "../gente/utileria";
import { CASA } from "./casa";
import { MERCH } from "./merch";
import { Molde } from "./molde";
import { SALIDAS } from "./salidas";
import { PLATA, TECNO } from "./tecno";

/** Lo que mide el lado más largo de un premio, en las unidades del muñeco. */
export const LADO_DEL_PREMIO = 34;

export const MOLDES: Readonly<Record<Pintable, (m: Molde) => void>> = { ...MERCH, ...PLATA, ...TECNO, ...SALIDAS, ...CASA };

const crudo = (hace: (m: Molde) => void, duerme: boolean): Molde => {
  const m = new Molde(duerme);
  hace(m);
  return m;
};

/**
 * Una cosa ya moldeada: apoyada en el piso, con el cero abajo en el medio y del tamaño de todos. Con `duerme`, con los ojos cerrados y lo
 * demás en el mismo lugar justo.
 */
export function acomodar(hace: (m: Molde) => void, duerme = false): Molde {
  const m = crudo(hace, duerme), p = m.pos, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  (duerme ? crudo(hace, false).pos : p).forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3]!, v);
    max[i % 3] = Math.max(max[i % 3]!, v);
  });
  const k = LADO_DEL_PREMIO / Math.max(max[0]! - min[0]!, max[1]! - min[1]!), cero = [(min[0]! + max[0]!) / 2, min[1]!, (min[2]! + max[2]!) / 2];
  for (let i = 0; i < p.length; i++) p[i] = (p[i]! - cero[i % 3]!) * k;
  return m;
}
export const moldear = (cual: Pintable, duerme = false): Molde => acomodar(MOLDES[cual], duerme);

/**
 * El premio para un juego. Se lo agarra de abajo: con `sala.sostener(i, premio.malla)` y la pose `gana` va en alto entre las dos manos.
 * `brilla` le sube los colores: en un lugar de noche es lo primero que se tiene que entender.
 */
export function crearPremio(cual: Pintable, brilla = 1): Cosa {
  const m = moldear(cual), cosa = crearCosa(m.colores, (t) => void Object.assign(t, { pos: m.pos, nor: m.nor, dat: m.dat, idx: m.idx }));
  const { datos } = (cosa.malla.material as Material).userData as { datos: Float32Array };
  for (let i = 0; i < m.colores.length * 4; i++) if (i % 4 < 3) datos[HUESOS * 12 + i]! *= brilla;
  return cosa;
}
