/**
 * Un navegador de mentira para las pruebas: un guardador de huellas que contesta como se le dice, con datos del autenticador
 * armados a mano. Anota lo que se le pidió y se queda con la memoria que entregó, para ver que se pisó con ceros.
 */
import { createHash } from "node:crypto";
import type { Navegador } from "./prueba";

export const AJENO = "tinkazo.app";
const MODELO_DE_GOOGLE = "ea9b8d664d011d213ce4b6b48cb575d4";

export interface Vez {
  /** El secreto que da, o null si no da ninguno. */
  secreto: Uint8Array | null;
  /** Las marcas: 0x05 persona presente y verificada, 0x08 puede copiarse, 0x10 copiada. */
  marcas?: number;
  modelo?: string;
  lugar?: string;
  de?: "platform" | "cross-platform" | null;
  /** El nombre del error que lanza en vez de contestar. */
  error?: string;
  /** No contesta nunca. */
  muda?: boolean;
}

export const secretoDe = (n: number): Uint8Array => Uint8Array.from({ length: 32 }, (_, i) => (n * 37 + i * 11 + 1) & 0xff);

export function datosDelAutenticador(v: Vez, alCrear: boolean): Uint8Array {
  const hash = createHash("sha256").update(v.lugar ?? "dinero.tinkazo.app").digest();
  const marcas = (v.marcas ?? 0x1d) | (alCrear ? 0x40 : 0);
  const cola = alCrear ? [...Buffer.from(v.modelo ?? MODELO_DE_GOOGLE, "hex"), 0, 2, 7, 7] : [];
  return Uint8Array.from([...hash, marcas, 0, 0, 0, 0, ...cola]);
}

export function navegadorFalso(veces: Vez[]): Navegador & { pedidos: PublicKeyCredentialCreationOptions[]; entregados: Uint8Array[]; resumidos: Uint8Array[] } {
  const pedidos: PublicKeyCredentialCreationOptions[] = [];
  const entregados: Uint8Array[] = [];
  const resumidos: Uint8Array[] = [];
  const cola = [...veces];
  const contestar = (publicKey: unknown, alCrear: boolean): Promise<Credential> => {
    pedidos.push(publicKey as PublicKeyCredentialCreationOptions);
    const v = cola.shift();
    if (!v) throw new Error("nadie esperaba este pedido");
    if (v.muda) return new Promise(() => undefined);
    if (v.error) return Promise.reject(new DOMException("no", v.error));
    const secreto = v.secreto ? Uint8Array.from(v.secreto) : null;
    if (secreto) entregados.push(secreto);
    const datos = datosDelAutenticador(v, alCrear);
    return Promise.resolve({
      rawId: Uint8Array.from([7, 7]).buffer,
      authenticatorAttachment: v.de === undefined ? "platform" : v.de,
      getClientExtensionResults: () => ({ prf: secreto ? { results: { first: secreto.buffer } } : { enabled: false } }),
      response: alCrear ? { getAuthenticatorData: () => datos.buffer } : { authenticatorData: datos.buffer },
    } as unknown as Credential);
  };
  return {
    pedidos,
    entregados,
    resumidos,
    credenciales: {
      create: (o?: CredentialCreationOptions) => contestar(o?.publicKey, true),
      get: (o?: CredentialRequestOptions) => contestar(o?.publicKey, false),
    },
    cripto: {
      getRandomValues: (a) => globalThis.crypto.getRandomValues(a),
      subtle: {
        digest: async (_cual, datos) => {
          const bytes = datos as Uint8Array;
          resumidos.push(bytes);
          return Uint8Array.from(createHash("sha256").update(bytes).digest()).buffer;
        },
      },
    },
  };
}
