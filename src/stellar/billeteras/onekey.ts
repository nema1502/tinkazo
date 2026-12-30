import { aparece, BilleteraPropia } from "./base";

/** OneKey: una extensión que deja su objeto en la página. */
interface Extension {
  getPublicKey(): Promise<string>;
  signTransaction(xdr: string, opts: { networkPassphrase: string; address: string }): Promise<string | { signedTxXdr?: string }>;
}
const extension = (): Extension | undefined => (window as { $onekey?: { stellar?: Extension } }).$onekey?.stellar;

export class OneKey extends BilleteraPropia {
  constructor() {
    super("OneKey");
  }
  esta(): Promise<boolean> {
    return aparece(extension);
  }
  protected async pedirCuenta(): Promise<unknown> {
    return extension()?.getPublicKey();
  }
  protected async pedirFirma(xdr: string, networkPassphrase: string, address: string, justoAntesDeAbrir?: () => void): Promise<unknown> {
    justoAntesDeAbrir?.();
    const r = await extension()?.signTransaction(xdr, { networkPassphrase, address });
    return typeof r === "string" ? r : r?.signedTxXdr;
  }
}
