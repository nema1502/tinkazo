/**
 * De qué color va cada cosa. La ropa y el gorro, del color de esa persona (`colorDePersona`), con otro color que los acompaña. El
 * pelo, en castaños. La piel es una sola para todos, de arcilla clara: el color de piel de nadie se dibuja ni se adivina.
 *
 * El dorado es de quien ganó y de nadie más: ningún color de acá se le parece. Esto no sabe nada del 3D, así que el dibujo de la lista
 * puede tomar los mismos colores.
 */
import { colorDePersona, COLORES } from "../../../personajes/color";
import { SEPARADOR, type Clave } from "../../../personajes/clave";
import type { Eleccion } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";
import { TINTA, TINTAS } from "./cosas";

/** Cada color de la casa con su versión clara y su sombra, en el orden de `COLORES`: rosa, naranja, verde agua y morado. */
const TELAS = [[0xe93d9c, 0xff86c8, 0x961a62], [0xff7a1a, 0xffa863, 0xb0440a], [0x00a896, 0x4fd8c6, 0x04665e], [0x6c4ce0, 0xa78fff, 0x3b2796]] as const;
const HUESO_DE_TELA = 0xfff0dc;
const PANTALONES = [0x34508f, 0x4a2a5e, 0x1f5560, 0x6a3440, 0x5a3b2c] as const;
const CASTANOS = [[0x46281c, 0x2a1610, 0x6e4530], [0x70422a, 0x38201a, 0x9c653f], [0xa9693c, 0x5c351f, 0xd0925a]] as const;

const DORADOS: Readonly<Partial<Record<keyof typeof TINTA, number>>> = {
  piel: 0xffde98, pielSombra: 0xefb75a, rubor: 0xffb45c, pelo: 0xe09c18, peloSombra: 0x7a4a08, peloClaro: 0xf6b93a, ropa: 0xffcb30, ropa2: 0xfff0b0, ropa3: 0xf59a12, ropaSombra: 0xc97c08,
  pantalon: 0xd98e0a, zapato: 0xffd65c, suela: 0xfff3c4, gorro: 0xffc629, gorro2: 0xfff0b0, cosa: 0xe09a14, cosa2: 0xfff0b0, destello: 0xffc629,
};

/** La paleta de alguien: un color de 24 bits por cada lugar de `TINTA`. Con `gana`, la misma persona en dorado. */
export function paleta(clave: Clave, p: Eleccion, gana = false): number[] {
  const nombre = clave.split(SEPARADOR)[0] ?? "", toca = (que: string, n: number): number => semilla(`${que} ${nombre}`) % n;
  const suyo = Math.max(0, COLORES.indexOf(colorDePersona(clave))), [base, claro, sombra] = TELAS[suyo]!;
  // El segundo color es uno de los otros tres o el de la tela sin teñir, y el tercero, otro distinto.
  const vuelta = 1 + toca("segundo", 3), otro = TELAS[(suyo + vuelta) % 4]!, tercero = TELAS[(suyo + (vuelta % 3) + 1) % 4]!;
  const luce = p.tonoCuerpo === "claro", crudo = toca("crudo", 5) === 0;
  // El pantalón nunca es del tono de la ropa.
  const pelo = CASTANOS[p.tonoPelo === "claro" ? 2 : toca("castano", 2)]!, pantalones = PANTALONES.filter((_, i) => i !== [3, 4, 2, 1][suyo]);
  const segundo = crudo ? HUESO_DE_TELA : otro[1];
  const c: Record<keyof typeof TINTA, number> = {
    piel: 0xf6c09c, pielSombra: 0xdb9872, rubor: 0xf39d84, pelo: pelo[0], peloSombra: pelo[1], peloClaro: pelo[2],
    ropa: luce ? claro : base, ropa2: luce ? (crudo ? HUESO_DE_TELA : base) : segundo, ropa3: tercero[luce ? 0 : 1], ropaSombra: sombra,
    pantalon: pantalones[toca("pantalon", pantalones.length)]!, zapato: otro[0], suela: 0xfff3e2,
    tinta: 0x1d1426, blanco: 0xffffff, lengua: 0xea5a70, destello: claro,
    gorro: p.tonoPelo === "claro" ? claro : base, gorro2: p.tonoPelo === "claro" ? (crudo ? sombra : otro[0]) : segundo, cosa: p.detalle === "mochila" ? otro[0] : 0x2f2447, cosa2: p.detalle === "mochila" ? HUESO_DE_TELA : otro[1],
  };
  const salida = new Array<number>(TINTAS).fill(0);
  for (const [k, i] of Object.entries(TINTA) as [keyof typeof TINTA, number][]) salida[i] = (gana && DORADOS[k]) || c[k];
  return salida;
}
