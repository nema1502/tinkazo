/**
 * Los iconos de vinilo: lo que acompaña a un texto en las páginas y en las ventanas, de la misma caja que los premios y con la misma luz.
 * No se pueden elegir como premio, y por eso no están en `MOLDES`.
 *
 * Son dibujos fijos: ningún juego los usa, y la página muestra su imagen (`public/iconos/`). Si cambia un molde se rehacen con
 * `node scripts/iconos-a-imagen.mjs`, y `iconos.test.ts` avisa si alguien se olvidó.
 */
import { LADOS } from "../gente/malla";
import { aro, C, corrido, elipse, estrella, type Molde, type Punto } from "../premios/molde";
import { acomodar } from "../premios/premios";
import { TECNO } from "../premios/tecno";

/** El turquesa de lo que quedó cerrado, el coral de lo que no está bien (tibio, para que preocupe sin asustar) y el metal claro. */
const TURQUESA = 0x1fc8bb, ESPUMA = 0x8cf0e4, CORAL = 0xff8068, METAL = 0xe9e2f4;

interface Gesto {
  readonly k?: number;
  readonly abre?: number;
  readonly rubor?: number | null;
  /** La boca y las cejas, en puntos desde el medio de los ojos. */
  readonly boca: readonly Punto[];
  readonly cejas: readonly (readonly Punto[])[];
}
/** La carita de siempre con otro ánimo: su boca y sus cejas. */
const gesto = (m: Molde, x: number, y: number, { k = 1, abre = 7.4, rubor = C.rubor, boca, cejas }: Gesto): void => {
  m.carita(x, y, { k, abre, rubor, boca: null }).de(C.tinta);
  for (const linea of [boca, ...cejas]) m.raya(linea.map(([a, b]) => [x + a * k, y + b * k] as const), 0.46 * k, 12, 6, 0.14);
};

/** Un arco de frente, gordo y de puntas redondas. Los ángulos van en grados, como en un reloj: 0 es arriba y suben hacia la derecha. */
const arco = (m: Molde, cy: number, R: number, r: number, desde: number, hasta: number, cortes: number): Molde =>
  m.tubo(Array.from({ length: cortes + 1 }, (_, i) => {
    const a = ((desde + ((hasta - desde) * i) / cortes) * Math.PI) / 180;
    return [R * Math.sin(a), cy + R * Math.cos(a), 0, r] as const;
  }), 16, cortes * 5, 1, 0.05);

export const ICONOS = {
  /** La lista se cierra antes. */
  candado(m: Molde) {
    m.de(METAL).tubo([[-7.8, 14, 0, 2.7], [-7.8, 23, 0, 2.7], [-5.8, 29.6, 0, 2.7], [0, 32.4, 0, 2.7], [5.8, 29.6, 0, 2.7], [7.8, 23, 0, 2.7], [7.8, 14, 0, 2.7]], 14, 34, 1, 0.03);
    m.de(ESPUMA);
    for (const l of LADOS) m.forma(aro([7.8 * l, 19.8, 0], 3, 1.3, 1), 22, 8);
    m.de(TURQUESA).caja([0, 10, 0], [14, 10.2, 8], 0.5, 38, 20, 0.44);
    m.carita(0, 10.4, { k: 1.4, abre: 8 });
  },
  /** El azar es público: está en el cielo de todos. */
  estrella(m: Molde) {
    m.grupo(() => {
      m.de(C.lila).placa(estrella(17.8, 5, 0.6), 5.4, 160, 0.72, 0, 20);
      m.carita(0, 1, { k: 1.2, abre: 6.6 });
    }, 0, 17, 0, [0, 0, 5]);
  },
  /** Se rehace en tu celular. Es el mismo aparato que el del premio. */
  celular: TECNO.celular,
  /** La llave de este aparato. Turquesa, el color de lo que quedó cerrado: el amarillo es solo de quien gana. */
  llave(m: Molde) {
    m.de(ESPUMA).forma(aro([0, 34.4, 0], 3, 1.5), 24, 8);
    m.de(TURQUESA).tubo([[0, 16, 0, 3.7], [0, 8, 0, 3.7], [0, 0.6, 0, 3.7]], 18, 10, 1, 0.06);
    m.caja([5.6, 3.1, 0], [5.6, 2.7, 2.9], 0.5, 18, 12).caja([4.8, 9.4, 0], [4.8, 2.4, 2.9], 0.5, 18, 12);
    m.de(ESPUMA).caja([0, 13.6, 0], [5.6, 1.6, 5], 0.6, 24, 8);
    m.de(TURQUESA).placa(corrido(elipse(13.4, 11), 0, 23.6), 5.4, 48, 0.6, 0, 12, 0, 23.6);
    m.carita(0, 24.2, { k: 1.45, abre: 7.6 });
  },
  /** Falta algo: una vuelta que no se completó, con la boca derechita y una ceja en alto. */
  casi(m: Molde) {
    m.de(C.humo);
    arco(m, 17, 13.4, 2.2, 262, 368, 10);
    m.de(C.naranja);
    arco(m, 17, 13.4, 3.7, 0, 270, 20);
    m.de(C.crema).placa(corrido(elipse(11.6), 0, 17), 4.4, 40, 0.6, 0, 10, 0, 17);
    gesto(m, 0, 18, { k: 1.25, boca: [[-1.9, -3.5], [0, -3.5], [1.9, -3.5]], cejas: [[[1.7, 4], [3.7, 4.9], [5.6, 4.1]], [[-5.4, 3.1], [-3.7, 3.3], [-2, 3.1]]] });
  },
  /** No se sabe, o se está mirando: un signo de pregunta, con la cara en el punto. */
  duda(m: Molde) {
    m.de(C.cielo).tubo([[-9, 28.4, 0, 3.9], [-7.4, 34.6, 0, 3.9], [0, 38, 0, 3.9], [7.8, 34.8, 0, 3.9], [9, 28.6, 0, 3.9], [5.4, 24.4, 0, 3.8], [1.2, 21.8, 0, 3.7], [0, 20, 0, 3.6]], 16, 40, 1, 0.07);
    m.bola([0, 8.8, 0], [10.2, 8.8, 9], 30, 18);
    gesto(m, 0.6, 9.8, { k: 1.12, abre: 6.8, rubor: null, boca: [[-0.9, -3.4], [0, -3], [0.9, -3.4], [0, -3.9], [-0.9, -3.4]], cejas: [[[1.6, 3.9], [3.4, 4.6], [5, 3.8]], [[-5, 3.6], [-3.4, 4.5], [-1.7, 4]]] });
  },
  /** Algo no está bien: una equis preocupada, con su gotita. */
  mal(m: Molde) {
    m.grupo(() => { m.de(CORAL).caja([0, 0, 0], [18.4, 6.2, 5.4], 0.52, 64, 24).caja([0, 0, 0], [6.2, 18.4, 5.4], 0.52, 48, 40); }, 0, 15, 0, [0, 0, 45]);
    gesto(m, 0, 15.6, { k: 1.3, rubor: 0xf4596a, boca: [[-1.8, -4.2], [-0.9, -3.4], [0, -3.1], [0.9, -3.4], [1.8, -4.2]], cejas: [[[1.9, 4.5], [3.6, 4], [5.4, 2.8]], [[-1.9, 4.5], [-3.6, 4], [-5.4, 2.8]]] });
    m.de(C.cielo).tubo([[9.4, 26, 4.4, 0.3], [9.6, 23.4, 5, 1.3], [9.7, 21, 5.4, 2.1], [9.7, 19, 5.6, 1.9]], 14, 16, 1, 0.24);
  },
} as const satisfies Readonly<Record<string, (m: Molde) => void>>;

export type Icono = keyof typeof ICONOS;

/** Un icono ya moldeado, con la misma medida y el mismo piso que un premio. Con `duerme`, con los ojos cerrados. */
export const moldearIcono = (cual: Icono, duerme = false): Molde => acomodar(ICONOS[cual], duerme);
