/** Cuentas y datos fijos para las pruebas de `src/dinero/`. No entra en ningún armado. */
import { Keypair } from "@stellar/stellar-sdk/base";
import type { Casa } from "./casa";
import type { QuienFirma } from "./papeles";

/** Una llave de prueba, siempre la misma para el mismo número. */
export const llaveDePrueba = (n: number): Keypair => Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(n));
export const quienFirma = (k: Keypair): QuienFirma => ({ direccion: k.publicKey(), firmar: (hash) => k.sign(hash) });

export const DUENA = llaveDePrueba(1);
export const AYUDANTE = llaveDePrueba(2);
export const DESTINO = llaveDePrueba(3).publicKey();
export const RESERVAS = llaveDePrueba(4);
export const COBROS = llaveDePrueba(5).publicKey();
export const COMISIONES = llaveDePrueba(6).publicKey();
export const OTRA = llaveDePrueba(7).publicKey();

/** El costo es un número inventado. */
export const COSTO = 5_000_000n;
export const CASA: Casa = { red: "mainnet", reservas: RESERVAS.publicKey(), cobros: COBROS, costo: COSTO, otras: [COMISIONES] };
/** Una cuenta que nació en el ledger 55.000.000 y se movió siete veces. */
export const SECUENCIA = ((55_000_000n << 32n) + 7n).toString();
export const AHORA_S = 1_800_000_000;
