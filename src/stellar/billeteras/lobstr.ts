import { BilleteraPropia } from "./base";

/**
 * LOBSTR: su extensión manda la firma a su app del celular. Se le habla con mensajes en la propia página, cada uno con su número. Está escrito de
 * cero a partir de cómo se hablan: su paquete tiene una licencia que no va con la de este proyecto. No se le puede decir en qué red firmar.
 */
const CLAVE = "LOBSTR_CONNECTION_KEY";
/** Lo que se espera para saber si está: si está, contesta en el acto. */
const ESTA_MS = 350;
let ultimo = 0;

type Respuesta = { isConnected?: boolean; publicKey?: string; connectionKey?: string; signedData?: string; error?: unknown };

function pedir(type: string, datos: object = {}, topeMs?: number): Promise<Respuesta> {
  // Un número que no se repite, tampoco con dos pedidos en el mismo instante.
  const messageId = (ultimo = Math.max(Date.now(), ultimo + 1));
  return new Promise((listo, no) => {
    const fin = (f: () => void): void => {
      clearTimeout(reloj);
      removeEventListener("message", oir);
      f();
    };
    const reloj = topeMs === undefined ? undefined : setTimeout(() => fin(() => listo({})), topeMs);
    const oir = (e: MessageEvent): void => {
      // La extensión devuelve el número con ese nombre, con una letra de más.
      if (e.source !== window || e.data?.source !== "LOBSTR_EXTERNAL_MSG_RESPONSE" || e.data.messagedId !== messageId) return;
      const r = e.data as Respuesta;
      fin(() => (r.error ? no(r.error) : listo(r)));
    };
    addEventListener("message", oir);
    window.postMessage({ source: "LOBSTR_EXTERNAL_MSG_REQUEST", messageId, type, version: 1, ...datos }, location.origin);
  });
}

/** El permiso que da al conectarse, que pide de vuelta en cada firma. Vive en la pestaña. */
function permiso(poner?: string): string {
  try {
    if (poner !== undefined) sessionStorage.setItem(CLAVE, poner);
    return sessionStorage.getItem(CLAVE) ?? "";
  } catch {
    return poner ?? "";
  }
}

export class Lobstr extends BilleteraPropia {
  constructor() {
    super("LOBSTR");
  }
  async esta(): Promise<boolean> {
    return (window as { lobstrSignerExtension?: boolean }).lobstrSignerExtension === true || (await pedir("REQUEST_CONNECTION_STATUS", {}, ESTA_MS)).isConnected === true;
  }
  protected async pedirCuenta(): Promise<unknown> {
    const r = await pedir("REQUEST_ACCESS");
    permiso(r.connectionKey ?? "");
    return r.publicKey;
  }
  protected async pedirFirma(xdr: string, _passphrase: string, _cuenta: string, justoAntesDeAbrir?: () => void): Promise<unknown> {
    justoAntesDeAbrir?.();
    // En una pestaña nueva la cuenta vuelve sin el permiso: se pide otra vez, y eso también abre algo. Después se vuelve a mirar.
    if (!permiso()) {
      await this.pedirCuenta();
      justoAntesDeAbrir?.();
    }
    return (await pedir("SIGN", { dataToSign: xdr, connectionKey: permiso(), signType: "transaction" })).signedData;
  }
}
