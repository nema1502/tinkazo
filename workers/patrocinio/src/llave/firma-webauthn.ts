/**
 * La firma de la passkey sobre la entrada del sello, comprobada en el portero con WebCrypto y sin ninguna llamada a la red
 * (decisión 10, paso d del diseño): lo mismo que comprueba el sitio antes de mandar (`comprobarFirma` de
 * `src/llave/firma.ts`), con lo que guarda el portero de la cuenta y no con lo que diga el pedido.
 *
 *  - La firma tiene la forma exacta de `firmaDeLaEntrada` (`leerFirma`): reglas `[0]`, un solo firmante `External` y las tres
 *    partes de WebAuthn. Si no, `forma`.
 *  - Ese firmante es el de la cuenta: el verificador de la red, y la llave y la credencial guardadas al crearla. Si no,
 *    `firmante`.
 *  - El desbloqueo es sobre el resumen de ESTA entrada con su vencimiento (`resumenDeEntrada`), desde un origen de la lista,
 *    para el RP ID de la cuenta, con presencia y verificación, y la firma P-256 verifica contra la llave guardada
 *    (`comprobarAsercion`). Sus motivos se traducen a las razones de `firma` del contrato de las rutas (`razonDeAsercion`).
 *
 * El juez final es la red: el sello se simula con la autorización exigida (`enforce`) antes de pagar nada.
 */
import { xdr } from "@stellar/stellar-sdk/base";
import { RAZONES_FIRMA } from "../../../../src/llave/contrato-portero";
import { ErrorDeFirma, type FirmaLeida, comprobarAsercion, leerFirma, resumenDeEntrada } from "../../../../src/llave/firma";

export type RazonDeFirma = (typeof RAZONES_FIRMA)[number];

/**
 * Los motivos de `comprobarAsercion` (`src/llave/firma.ts`, del paquete E) como razones de `firma` del contrato. Uno que no esté
 * acá (uno nuevo de E) sale como `forma`: nunca pasa por bueno.
 */
export const RAZON_DE_ASERCION: Readonly<Record<string, RazonDeFirma>> = Object.freeze({
  // El JSON del cliente: más largo de lo que acepta el verificador, que no se lee, o de otro tipo que un desbloqueo.
  "cliente-largo": "forma",
  "cliente-ilegible": "forma",
  "cliente-tipo": "forma",
  "cliente-desafio": "desafio",
  "cliente-origen": "origen",
  "cliente-cruzado": "origen",
  // Los datos del autenticador: cortos, de otro RP ID, o sin las banderas que pide la cuenta.
  "autenticador-corto": "forma",
  "autenticador-rp": "rp",
  "autenticador-presencia": "banderas",
  "autenticador-verificacion": "banderas",
  // Respaldada sin poder respaldarse: el verificador de la cuenta la rechaza (su error 3118).
  "autenticador-respaldo": "banderas",
  // La firma P-256: r o s fuera de rango o s alto, una llave que no es un punto de la curva, o una firma que no verifica.
  "firma-rango": "curva",
  "llave-curva": "curva",
  "firma-no-verifica": "curva",
});

/** La razón de `firma` de un motivo de `comprobarAsercion`. */
export const razonDeAsercion = (motivo: string): RazonDeFirma => (Object.hasOwn(RAZON_DE_ASERCION, motivo) ? (RAZON_DE_ASERCION[motivo] as RazonDeFirma) : "forma");

/** Lo que el portero sabe de la cuenta y de la red para comprobar la firma. */
export interface FirmaDeLaCuenta {
  /** El vencimiento que trae la entrada: entra en el resumen. */
  vence: number;
  passphrase: string;
  /** El verificador WebAuthn de la red. */
  verificador: string;
  /** La llave y la credencial guardadas al crear la cuenta: el único firmante que se acepta. */
  llave: Uint8Array;
  credencial: Uint8Array;
  /** El RP ID guardado con la cuenta. */
  rpId: string;
  /** Los orígenes de la configuración del portero. */
  origenes: readonly string[];
}

export type FirmaComprobada = { ok: true } | { ok: false; razon: RazonDeFirma; motivo: string };

const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * La firma de la entrada, comprobada contra lo que guarda el portero de la cuenta (ver el comentario del archivo). `motivo` es
 * el código fijo de lo que falló, para la bitácora: nunca lleva datos del pedido.
 */
export async function comprobarFirmaDelSello(entrada: xdr.SorobanAuthorizationEntry, c: FirmaDeLaCuenta, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<FirmaComprobada> {
  let leida: FirmaLeida;
  try {
    leida = leerFirma(entrada);
  } catch (e) {
    return { ok: false, razon: "forma", motivo: e instanceof ErrorDeFirma ? `forma-${e.codigo}` : "forma" };
  }
  if (leida.verificador !== c.verificador) return { ok: false, razon: "firmante", motivo: "verificador" };
  if (!iguales(leida.llave, c.llave)) return { ok: false, razon: "firmante", motivo: "llave" };
  if (!iguales(leida.credencial, c.credencial)) return { ok: false, razon: "firmante", motivo: "credencial" };
  let resumen: Uint8Array;
  try {
    resumen = resumenDeEntrada(entrada, c.vence, c.passphrase).resumen;
  } catch (e) {
    return { ok: false, razon: "forma", motivo: e instanceof ErrorDeFirma ? `resumen-${e.codigo}` : "resumen" };
  }
  const r = await comprobarAsercion(leida.partes, { desafio: resumen, rpId: c.rpId, origenes: c.origenes, llave: c.llave }, subtle);
  return r.ok ? r : { ok: false, razon: razonDeAsercion(r.motivo), motivo: r.motivo };
}
