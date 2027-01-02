/**
 * Las dos redes de esta página. Cuál va la decide el armado con `configuracion.json`, y nunca el enlace: cada armado lleva una sola.
 *
 * El código de la cuenta, el que comprueba la huella y quien crea las cuentas son los mismos de `src/llave/fila-*.ts`. Acá van escritos para no
 * traer lo demás de esas filas, y una prueba los compara.
 */
import { DOLARES_DE_PRUEBA, DOLARES_DE_VERDAD } from "../../../src/dolares/redes";
import { CODIGO_CUENTA } from "../../../src/llave/red-base";
import type { Lugar } from "./lugar";

/** La de prueba se abre en la compu de quien prueba. Quién crea las cuentas cambia en cada corrida, porque esa red se reinicia. */
export const lugarDePrueba = (desplegador: string, direccion: string): Lugar => ({
  dolares: DOLARES_DE_PRUEBA,
  circle: "https://iris-api-sandbox.circle.com/v2",
  cuenta: { codigoCuenta: CODIGO_CUENTA, verificador: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F" },
  desplegador,
  rpId: "localhost",
  direccion,
  gratis: "https://channels.openzeppelin.com/testnet",
  mirar: { stellar: "https://stellar.expert/explorer/testnet/tx/", base: "https://sepolia.basescan.org/tx/" },
});

export const LUGAR_DE_VERDAD: Lugar = {
  dolares: DOLARES_DE_VERDAD,
  circle: "https://iris-api.circle.com/v2",
  cuenta: { codigoCuenta: CODIGO_CUENTA, verificador: "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR" },
  desplegador: "GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66",
  rpId: "tinkazo.app",
  direccion: "https://salida.tinkazo.app",
  gratis: "https://channels.openzeppelin.com",
  mirar: { stellar: "https://stellar.expert/explorer/public/tx/", base: "https://basescan.org/tx/" },
};
