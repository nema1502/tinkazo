import { C, cuadro, ronda, tarjeta, type Molde } from "../premios/molde";
import { acomodar } from "../premios/premios";

/**
 * Las dos cosas de vinilo que solo se ven al entrar: el sobre del correo y la billetera. `scripts/entrada-a-imagen.mjs` las hace imagen, y el
 * sitio no baja este archivo.
 */
const CARTA = 0xfff3e2, SOLAPA = 0xffd9e8, CUERO = 0x17b3a5, CUERO_CLARO = 0x5fe0d0;

export const COSAS_DE_ENTRAR = {
  /** Un sobre gordito, con su sello. */
  sobre(m: Molde): void {
    m.grupo(() => {
      m.de(CARTA).placa(tarjeta(18, 12.6, 3.6), 4.6, 72, 0.5, 0, 14);
      m.de(SOLAPA).placa(ronda([[15.6, 11.2], [0, 12.4], [-15.6, 11.2], [-7.4, 3.2], [0, -2.2], [7.4, 3.2]], 0.55), 1.9, 60, 0.6, 3.7, 10, 0, 6);
      m.de(C.rosa).bola([0, -0.6, 5.4], [3.5, 3.5, 1.7], 24, 14);
      m.de(C.rosaClaro).bola([-0.9, 0.5, 6.7], [1, 0.8, 0.4], 12, 8);
      m.carita(0, -6.3, { k: 1.12, abre: 13.5, boca: -0.4 });
    }, 0, 13, 0, [0, 0, 4]);
  },
  /** Con dos papeles que asoman. */
  billetera(m: Molde): void {
    m.grupo(() => {
      m.de(C.lila).grupo(() => { m.placa(tarjeta(13, 8, 1.6), 0.9, 48, 0.5, 0, 8); }, 2.4, 9.6, -1.6, [0, 0, -9]);
      m.de(C.rosaClaro).grupo(() => { m.placa(tarjeta(13, 8, 1.6), 0.9, 48, 0.5, 0, 8); }, -2.4, 9.2, 0.8, [0, 0, 7]);
      m.de(CUERO).caja([0, 0, 0], [18, 12.4, 6.4], 0.36, 48, 26, 0.34);
      m.de(CUERO_CLARO).placa(cuadro(17.2, 1.5, 0.4), 6.9, 40, 0.5, 0, 8, 0, 0);
    }, 0, 12.4, 0);
    m.de(C.naranja).caja([13.6, 12.4, 5], [6.6, 4.2, 3], 0.5, 30, 16);
    m.de(C.crema).bola([10.6, 12.4, 7.9], [1.7, 1.7, 0.9], 16, 10);
    m.carita(-4.2, 9, { k: 1.25, abre: 8.6 });
  },
} as const;

export type CosaDeEntrar = keyof typeof COSAS_DE_ENTRAR;
export const moldearCosaDeEntrar = (cual: CosaDeEntrar, duerme = false): Molde => acomodar(COSAS_DE_ENTRAR[cual], duerme);
