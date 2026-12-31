import type { EnElToque } from "./en-el-toque";
import { alAzar, aparece, BilleteraPropia } from "./base";
import { cerrarLaVentana, enLaVentana, enSuVentana, laVentanaSigue } from "./ventana";
import { network } from "../config";

/**
 * xBull. Con su extensión se le habla directo. Sin ella, su página en una ventana: se la saluda hasta que contesta por un canal propio, y por ahí
 * van el pedido y la respuesta. Esa página firma para la red que la persona tiene elegida ahí, que de entrada es la principal, así que en Prueba
 * se ofrece solo con la extensión.
 */
const CASA = "https://wallet.xbull.io";
const SALUDAR_MS = 200;

interface Extension {
  getAddress(): Promise<{ address?: string; error?: unknown }>;
  signTransaction(p: { xdr: string; opts: { networkPassphrase: string; address: string } }): Promise<{ signedTxXdr?: string; error?: unknown }>;
}
const extension = (): Extension | undefined => (window as { xBullSDK?: Extension }).xBullSDK;
const sinError = <T extends { error?: unknown }>(r: T): T => {
  if (r?.error) throw r.error;
  return r;
};

export class XBull extends BilleteraPropia {
  constructor() {
    super("xBull");
  }
  override get enElToque(): EnElToque | undefined {
    return extension() ? undefined : enSuVentana;
  }
  esta(): Promise<boolean> {
    return network.name === "mainnet" ? Promise.resolve(true) : aparece(extension);
  }
  override dejarDePedir(): void {
    super.dejarDePedir();
    cerrarLaVentana();
  }
  override sigueAbierta(): boolean {
    return laVentanaSigue();
  }

  #pedir(method: string, params: object): Promise<Record<string, unknown>> {
    return enLaVentana({ direccion: `${CASA}/wch`, ...this.ficha }, (w, { listo, no }) => {
      const id = alAzar(), canales: MessagePort[] = [];
      let hablando = false;
      const saludar = (): void => {
        if (hablando) return;
        // Un canal se entrega una sola vez: cada saludo lleva el suyo, y queda el primero que contesta.
        const { port1, port2 } = new MessageChannel();
        canales.push(port1);
        port1.onmessage = ({ data }: MessageEvent) => {
          if (!hablando && data?.type === "xbullv2:ready") {
            hablando = true;
            port1.postMessage({ jsonrpc: "2.0", id, method, params });
          } else if (data?.id === id) {
            if (data.error || !data.result) no(data.error ?? "sin respuesta");
            else listo(data.result);
          }
        };
        w.postMessage({ type: "xbullv2:hello", v: 1 }, CASA, [port2]);
      };
      const reloj = setInterval(saludar, SALUDAR_MS);
      return () => {
        clearInterval(reloj);
        canales.forEach((c) => c.close());
      };
    });
  }

  protected async pedirCuenta(): Promise<unknown> {
    const x = extension();
    return (x ? sinError(await x.getAddress()) : await this.#pedir("getAddress", {})).address;
  }
  protected async pedirFirma(xdr: string, networkPassphrase: string, address: string, justoAntesDeAbrir?: () => void): Promise<unknown> {
    const x = extension(), opts = { networkPassphrase, address };
    justoAntesDeAbrir?.();
    return (x ? sinError(await x.signTransaction({ xdr, opts })) : await this.#pedir("signTransaction", { xdr, opts })).signedTxXdr;
  }
}
