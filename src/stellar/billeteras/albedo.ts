import { network } from "../config";
import { alAzar, BilleteraPropia } from "./base";
import { cerrarLaVentana, enLaVentana, enSuVentana, laVentanaSigue } from "./ventana";

/**
 * Albedo: su página en una ventana, sin instalar nada. Habla con mensajes entre ventanas. La suya avisa que está lista, recibe un pedido con un
 * número y contesta con ese mismo número. Se le escribe y se le escucha solo a su dirección.
 */
const CASA = "https://albedo.link";
const VERSION = 3;

type Respuesta = Record<string, unknown>;

export class Albedo extends BilleteraPropia {
  constructor() {
    super("Albedo");
  }
  override get enElToque() {
    return enSuVentana;
  }
  esta(): Promise<boolean> {
    return Promise.resolve(true);
  }
  override dejarDePedir(): void {
    super.dejarDePedir();
    cerrarLaVentana();
  }
  override sigueAbierta(): boolean {
    return laVentanaSigue();
  }

  #pedir(pedido: Respuesta): Promise<Respuesta> {
    const numero = alAzar();
    return enLaVentana<Respuesta>({ direccion: `${CASA}/confirm`, ...this.ficha }, (w, { listo, no }) => {
      const oir = (e: MessageEvent): void => {
        if (e.source !== w || e.origin !== CASA || typeof e.data !== "object" || e.data === null) return;
        const { albedo, albedoIntentResult: r } = e.data as { albedo?: unknown; albedoIntentResult?: Respuesta };
        if (albedo) return w.postMessage({ __reqid: numero, __albedo_intent_version: VERSION, ...pedido }, CASA);
        if (!r || r.__reqid !== numero) return;
        if (r.error) no(r.error);
        else listo(r);
      };
      addEventListener("message", oir);
      return () => removeEventListener("message", oir);
    });
  }

  protected async pedirCuenta(): Promise<unknown> {
    return (await this.#pedir({ intent: "public_key", token: alAzar() })).pubkey;
  }
  protected async pedirFirma(xdr: string, passphrase: string, cuenta: string, justoAntesDeAbrir?: () => void): Promise<unknown> {
    const red = passphrase === network.networkPassphrase ? (network.name === "mainnet" ? "public" : "testnet") : passphrase;
    justoAntesDeAbrir?.();
    return (await this.#pedir({ intent: "tx", xdr, network: red, pubkey: cuenta })).signed_envelope_xdr;
  }
}
