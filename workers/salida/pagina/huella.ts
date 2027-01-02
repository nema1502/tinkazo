/**
 * Pedirle la huella al aparato, con WebAuthn.
 *
 * La primera vez se pide sin decir cuál, y el aparato ofrece las que tiene guardadas para este lugar: así se encuentra la cuenta de alguien sin
 * preguntarle nada a Tinkazo. Después se pide esa misma.
 *
 * Cada pedido sale de su propio toque. Un Android al que se le piden dos seguidas con uno solo queda colgado, sin error y sin ventana.
 */

/** Lo que entrega la huella cada vez que firma. */
export interface Toque {
  /** El identificador de la llave. */
  credencial: Uint8Array;
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  /** La firma, como la da el navegador. */
  der: Uint8Array;
  /** Lo que la llave trae guardado desde que nació. */
  usuario: Uint8Array | null;
}

/**
 * `cerrada`: se cerró la ventana, venció el tiempo, no había ninguna guardada o el sistema no dejó. El navegador no dice cuál, a propósito.
 * `no-deja`: este navegador no sabe usar huellas, o acá no puede.
 */
export type RazonDeHuella = "cerrada" | "no-deja";

export class ErrorDeHuella extends Error {
  readonly razon: RazonDeHuella;
  constructor(razon: RazonDeHuella) {
    super(`huella-${razon}`);
    this.name = "ErrorDeHuella";
    this.razon = razon;
  }
}

export interface PedidoDeHuella {
  rpId: string;
  /** Lo que se firma: 32 bytes. */
  desafio: Uint8Array;
  /** Cuál se pide. Sin decirla, la elige la persona. */
  credencial?: Uint8Array | null;
  /** Para dejar de esperarla. */
  senal: AbortSignal;
}

export const TIEMPO_DE_LA_HUELLA_MS = 120_000;
const PROPIA = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b);

const bytesDe = (x: unknown): Uint8Array | null =>
  x instanceof ArrayBuffer ? new Uint8Array(x.slice(0)) : ArrayBuffer.isView(x) ? new Uint8Array(x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) as ArrayBuffer) : null;

function leer(c: Credential | null): Toque {
  const r = (c as PublicKeyCredential | null)?.response as Partial<AuthenticatorAssertionResponse> | undefined;
  const credencial = bytesDe((c as PublicKeyCredential | null)?.rawId), authenticatorData = bytesDe(r?.authenticatorData), clientDataJSON = bytesDe(r?.clientDataJSON), der = bytesDe(r?.signature);
  if (!credencial || !authenticatorData || !clientDataJSON || !der) throw new ErrorDeHuella("cerrada");
  const usuario = bytesDe(r?.userHandle);
  return { credencial, authenticatorData, clientDataJSON, der, usuario: usuario?.length ? usuario : null };
}

function deError(e: unknown): ErrorDeHuella {
  if (e instanceof ErrorDeHuella) return e;
  const nombre = typeof e === "object" && e !== null && "name" in e ? String(e.name) : "";
  return new ErrorDeHuella(nombre === "SecurityError" || nombre === "NotSupportedError" || nombre === "TypeError" ? "no-deja" : "cerrada");
}

/** Pide la huella. No es una función asíncrona a propósito: le habla al aparato en el momento, adentro del toque. */
export function pedirHuella(credenciales: Pick<CredentialsContainer, "get"> | null, p: PedidoDeHuella): Promise<Toque> {
  if (!credenciales) return Promise.reject(new ErrorDeHuella("no-deja"));
  try {
    const cual = p.credencial ? [{ type: "public-key" as const, id: PROPIA(p.credencial) }] : [];
    const pedido = credenciales.get({
      publicKey: { challenge: PROPIA(p.desafio), rpId: p.rpId, allowCredentials: cual, userVerification: "required", timeout: TIEMPO_DE_LA_HUELLA_MS },
      signal: p.senal,
    });
    return pedido.then(leer).catch((e: unknown) => {
      throw deError(e);
    });
  } catch (e) {
    return Promise.reject(deError(e));
  }
}
