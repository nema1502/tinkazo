/**
 * La prueba: crear una huella con la extensión `prf`, usarla con el mismo pedido y comparar los dos secretos.
 *
 * - Hay guardadores que ya dan el secreto al crear la huella y otros que recién lo dan al usarla. Con los primeros alcanzan dos
 *   toques. Con los segundos hace falta uno más: con un solo secreto no hay con qué comparar, y decir que anda sería mentir.
 * - El secreto vive solo en la memoria de esta prueba. Nunca se guarda, se manda ni se escribe en ningún lado, y se pisa con
 *   ceros apenas se comparó, si algo falla sin vuelta y al irse de la página (`borrar`).
 * - Lo que sale de acá es la respuesta, dónde quedó la huella y seis letras que salen del SHA-256 del secreto: sirven para
 *   comparar dos celulares a ojo y no para volver al secreto.
 */
import { LUGAR } from "./lugar";
import { type Donde, dondeQuedo, leerMarcas, type Marcas } from "./marcas";

/** `prestada`: "Ya la hice en otro celular" mostró las letras. `no-es-copia`: la huella que se usó no está copiada, así que no llegó de otro. */
export type Respuesta = "anda" | "no-da" | "distintas" | "prestada" | "no-es-copia";

export interface Final {
  respuesta: Respuesta;
  donde: Donde;
  letras: string | null;
}

/**
 * `falta`: hace falta otro toque. `ultimo` dice que es el tercero, porque la huella no dio el secreto al crearse. `donde` es lo
 * que se sabe hasta ahí, por si no se llega a terminar.
 */
export type Paso = { paso: "falta"; ultimo: boolean; donde: Donde } | { paso: "final"; final: Final };

/**
 * `sin-terminar`: se cerró la ventana, venció el tiempo o el sistema no dejó (el navegador no dice cuál). `no-deja`: este
 * navegador no sabe usar huellas. `otro-aparato`: la persona usó la huella de otro celular por el aire, y eso no prueba nada
 * de este.
 */
export type CodigoDeFallo = "sin-terminar" | "no-deja" | "otro-aparato";

export class FalloDeLaPrueba extends Error {
  readonly codigo: CodigoDeFallo;
  constructor(codigo: CodigoDeFallo) {
    super(codigo);
    this.name = "FalloDeLaPrueba";
    this.codigo = codigo;
  }
}

/** Lo que se pide a la huella, siempre lo mismo: con otro pedido daría otro secreto. */
const PEDIDO = "Tinkazo, prueba de la huella, 1";
/** El id de la persona, fijo: probar de nuevo reemplaza la huella de prueba anterior en vez de juntar varias iguales. */
const PERSONA = "tinkazo-prueba";
const LARGO_DEL_SECRETO = 32;
const TIEMPO_MS = 120_000;
/** El tope duro: hay navegadores que no respetan el tiempo pedido y ventanas que se cierran sin avisar. */
const TOPE_MS = TIEMPO_MS + 10_000;
/** Dieciséis letras que no se confunden entre sí ni arman palabras. */
const ALFABETO = "BCDFGHJKMNPRSTWX";

type Credenciales = Pick<CredentialsContainer, "create" | "get">;

export interface Navegador {
  /** `navigator.credentials`, o null si el navegador no tiene huellas. */
  credenciales: Credenciales | null;
  cripto: Pick<Crypto, "getRandomValues"> & { subtle: Pick<SubtleCrypto, "digest"> };
}

const enBytes = (texto: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(texto));

/** La memoria misma, sin copiarla: lo que se pisa con ceros es lo que entregó el navegador. */
function vista(x: unknown): Uint8Array | null {
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  return ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : null;
}

/** El secreto de una huella recién usada, o null si no lo dio. */
function secretoDe(c: PublicKeyCredential): Uint8Array | null {
  const dado = c.getClientExtensionResults?.() as { prf?: { results?: { first?: unknown } } } | undefined;
  const secreto = vista(dado?.prf?.results?.first);
  if (!secreto || secreto.length !== LARGO_DEL_SECRETO || secreto.every((n) => n === 0)) {
    secreto?.fill(0);
    return null;
  }
  return secreto;
}

/** Lo que lanza el navegador, por su nombre. Cancelar y que el sistema no deje dan el mismo error. */
function falloDe(e: unknown): FalloDeLaPrueba {
  if (e instanceof FalloDeLaPrueba) return e;
  const nombre = typeof e === "object" && e !== null && "name" in e ? String(e.name) : "";
  return new FalloDeLaPrueba(nombre === "NotSupportedError" || nombre === "SecurityError" ? "no-deja" : "sin-terminar");
}

export interface Prueba {
  /** El primer toque: crea la huella. */
  empezar(): Promise<Paso>;
  /** El segundo toque, y el tercero si hace falta: usa la huella recién creada. */
  seguir(): Promise<Paso>;
  /** En el otro celular: usa la huella que llegó copiada, con un solo toque. */
  enOtroCelular(): Promise<Paso>;
  /** Pisa con ceros lo que haya quedado y vuelve al principio. */
  borrar(): void;
}

export function nuevaPrueba(n: Navegador, nombreDeLaHuella: () => string): Prueba {
  let primero: Uint8Array | null = null;
  let credencial: Uint8Array<ArrayBuffer> | null = null;
  let modelo: string | null = null;

  const borrar = (): void => {
    primero?.fill(0);
    primero = null;
    credencial = null;
    modelo = null;
  };

  const resumen = async (datos: Uint8Array<ArrayBuffer>): Promise<Uint8Array> => new Uint8Array(await n.cripto.subtle.digest("SHA-256", datos));

  const marcasDe = async (datos: unknown): Promise<Marcas | null> => leerMarcas(vista(datos), await resumen(enBytes(LUGAR)));

  /** Seis letras que salen del secreto. Pisa con ceros la copia que hizo para sacarlas. */
  const letrasDe = async (secreto: Uint8Array): Promise<string> => {
    const marca = enBytes("letras de la prueba:");
    const junto = new Uint8Array(marca.length + secreto.length);
    junto.set(marca);
    junto.set(secreto, marca.length);
    try {
      return Array.from((await resumen(junto)).subarray(0, 6), (x) => ALFABETO.charAt(x & 15)).join("");
    } finally {
      junto.fill(0);
    }
  };

  /**
   * Llama al navegador en el momento, sin ninguna espera antes (Safari lo exige), y con tope duro. Lo que llegue después del
   * tope no lo usa nadie: si trae un secreto, se pisa.
   */
  const pedir = async (llamar: (c: Credenciales, corte: AbortSignal) => Promise<Credential | null>): Promise<PublicKeyCredential> => {
    if (!n.credenciales) throw new FalloDeLaPrueba("no-deja");
    const corte = new AbortController();
    let reloj: ReturnType<typeof setTimeout> | undefined;
    try {
      const pedido = llamar(n.credenciales, corte.signal);
      const tope = new Promise<never>((_, rechazar) => {
        reloj = setTimeout(() => {
          rechazar(new FalloDeLaPrueba("sin-terminar"));
          corte.abort();
          pedido.then((tarde) => tarde && secretoDe(tarde as PublicKeyCredential)?.fill(0), () => undefined);
        }, TOPE_MS);
      });
      const c = await Promise.race([pedido, tope]);
      if (!c) throw new FalloDeLaPrueba("sin-terminar");
      return c as PublicKeyCredential;
    } catch (e) {
      throw falloDe(e);
    } finally {
      clearTimeout(reloj);
    }
  };

  // `prf` y `hints` todavía no están en los tipos de todos los navegadores: el que no los conoce, no los mira.
  const extensiones = (): AuthenticationExtensionsClientInputs => ({ prf: { eval: { first: enBytes(PEDIDO) } } }) as AuthenticationExtensionsClientInputs;
  const desafio = (): Uint8Array<ArrayBuffer> => n.cripto.getRandomValues(new Uint8Array(32));

  const usar = async (permitida: Uint8Array<ArrayBuffer> | null): Promise<PublicKeyCredential> => {
    const publicKey: PublicKeyCredentialRequestOptions & { hints: string[] } = {
      challenge: desafio(),
      rpId: LUGAR,
      // Sin una huella permitida, el celular ofrece las que tiene guardadas: así aparece la que llegó copiada.
      ...(permitida ? { allowCredentials: [{ type: "public-key", id: permitida, transports: ["internal"] }] } : {}),
      userVerification: "required",
      hints: ["client-device"],
      extensions: extensiones(),
      timeout: TIEMPO_MS,
    };
    const c = await pedir((cs, signal) => cs.get({ publicKey, signal }));
    if (c.authenticatorAttachment === "cross-platform") {
      secretoDe(c)?.fill(0);
      throw new FalloDeLaPrueba("otro-aparato");
    }
    return c;
  };

  const datosDeUso = (c: PublicKeyCredential): unknown => (c.response as AuthenticatorAssertionResponse).authenticatorData;

  return {
    borrar,

    async empezar() {
      borrar();
      const nombre = nombreDeLaHuella();
      const publicKey: PublicKeyCredentialCreationOptions & { hints: string[] } = {
        challenge: desafio(),
        rp: { id: LUGAR, name: "Tinkazo" },
        user: { id: enBytes(PERSONA), name: nombre, displayName: nombre },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" },
        attestation: "none",
        hints: ["client-device"],
        extensions: extensiones(),
        timeout: TIEMPO_MS,
      };
      const c = await pedir((cs, signal) => cs.create({ publicKey, signal }));
      primero = secretoDe(c);
      credencial = new Uint8Array(vista(c.rawId) ?? new Uint8Array());
      const r = c.response as AuthenticatorAttestationResponse;
      const marcas = await marcasDe(typeof r.getAuthenticatorData === "function" ? r.getAuthenticatorData() : null);
      modelo = marcas?.modelo ?? null;
      return { paso: "falta", ultimo: false, donde: dondeQuedo(marcas, modelo) };
    },

    async seguir() {
      const usada = credencial;
      if (!usada) throw new FalloDeLaPrueba("sin-terminar");
      const c = await usar(usada);
      const este = secretoDe(c);
      try {
        const marcas = await marcasDe(datosDeUso(c));
        // Si en el medio se borró todo (la persona se fue de la página), ya no hay con qué comparar.
        if (credencial !== usada) throw new FalloDeLaPrueba("sin-terminar");
        const donde = dondeQuedo(marcas, modelo);
        const terminar = (respuesta: Respuesta, letras: string | null): Paso => {
          borrar();
          return { paso: "final", final: { respuesta, donde, letras } };
        };
        if (!este) return terminar("no-da", null);
        const antes = primero;
        if (!antes) {
          primero = este.slice();
          return { paso: "falta", ultimo: true, donde };
        }
        if (!este.every((x, i) => x === antes[i])) return terminar("distintas", null);
        return terminar("anda", await letrasDe(este));
      } finally {
        este?.fill(0);
      }
    },

    async enOtroCelular() {
      borrar();
      const c = await usar(null);
      const este = secretoDe(c);
      try {
        const marcas = await marcasDe(datosDeUso(c));
        // Si el navegador no dice de qué aparato salió, no se afirma dónde está guardada.
        const donde = c.authenticatorAttachment === "platform" ? dondeQuedo(marcas, null) : "no-se-sabe";
        const final = (respuesta: Respuesta, letras: string | null): Paso => ({ paso: "final", final: { respuesta, donde, letras } });
        // Mandan las marcas, también si no se sabe de qué aparato salió: una huella sin copiar no puede haber llegado de otro.
        if (marcas && !marcas.copiada) return final("no-es-copia", null);
        return este ? final("prestada", await letrasDe(este)) : final("no-da", null);
      } finally {
        este?.fill(0);
      }
    },
  };
}
