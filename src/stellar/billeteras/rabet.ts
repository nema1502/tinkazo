import { network } from "../config";
import { aparece, BilleteraPropia } from "./base";

/** Rabet: una extensión que deja su objeto en la página. Firma con la cuenta que tenga abierta: por eso importa la comparación. */
interface Extension {
  connect(): Promise<{ publicKey?: string; error?: unknown }>;
  sign(xdr: string, red: "mainnet" | "testnet"): Promise<{ xdr?: string; error?: unknown }>;
}
const extension = (): Extension | undefined => (window as { rabet?: Extension }).rabet;

export class Rabet extends BilleteraPropia {
  constructor() {
    super("Rabet");
  }
  esta(): Promise<boolean> {
    return aparece(extension);
  }
  protected async pedirCuenta(): Promise<unknown> {
    const r = await extension()?.connect();
    if (r?.error) throw r.error;
    return r?.publicKey;
  }
  protected async pedirFirma(xdr: string, _passphrase: string, _cuenta: string, justoAntesDeAbrir?: () => void): Promise<unknown> {
    justoAntesDeAbrir?.();
    const r = await extension()?.sign(xdr, network.name === "mainnet" ? "mainnet" : "testnet");
    if (r?.error) throw r.error;
    return r?.xdr;
  }
}
