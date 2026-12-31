import { network } from "../config";
import { esDireccionG } from "../direccion-g";
import { WALLET_ERRORS, type SignedTx, type WalletAdapter } from "../wallet-lite";
import type { EnElToque } from "./en-el-toque";
import { BILLETERAS, type FichaDeBilletera, type NombreDeBilletera } from "./catalogo";
import { exigirLoPedido } from "./comparar";
import { dijoQueNo } from "./ventana";

/** Lo que dice un error, venga como `Error`, como objeto suelto o como texto: cada billetera lo hace a su manera. */
function loQueDice(e: unknown): string {
  if (typeof e === "string") return e;
  const x = (e ?? {}) as { message?: unknown; error?: unknown; code?: unknown };
  return [x.message, typeof x.error === "object" ? loQueDice(x.error) : x.error, x.code].filter((v) => typeof v === "string" || typeof v === "number").join(" ");
}

/**
 * El error de una billetera con la forma que ya entiende la página. Que la persona dijo que no es solo cuando la billetera lo dice: lo demás
 * (un error suyo, una respuesta sin cuenta, una extensión que ya no está) es una falla, y se cuenta como falla.
 */
export function comoError(e: unknown): Error {
  if (e instanceof Error && Object.values<string>(WALLET_ERRORS).includes(e.message)) return e;
  const dice = loQueDice(e);
  return /reject|declin|denied|deny|cancel|closed|(^|\s)-4$/i.test(dice) ? dijoQueNo() : new Error(WALLET_ERRORS.fallo, { cause: new Error(`billetera: ${dice.slice(0, 120)}`) });
}

/**
 * Una billetera propia de la persona. Cada una dice cómo pide la cuenta y cómo firma, y lo demás es igual para todas: lo firmado se compara
 * con lo pedido (`comparar.ts`) antes de que nadie lo use.
 */
export abstract class BilleteraPropia implements WalletAdapter {
  readonly kind = "external" as const;
  readonly label: NombreDeBilletera;
  readonly ficha: FichaDeBilletera;
  address: string | null = null;
  #cortar: (() => void) | null = null;

  constructor(nombre: NombreDeBilletera) {
    this.label = nombre;
    this.ficha = BILLETERAS[nombre];
  }

  /** Está lista en este navegador. Mira sin abrir nada ni pedir permiso. */
  abstract esta(): Promise<boolean>;
  protected abstract pedirCuenta(): Promise<unknown>;
  protected abstract pedirFirma(xdr: string, passphrase: string, cuenta: string, justoAntesDeAbrir?: () => void): Promise<unknown>;

  /** La ventana que hay que apartar en el toque, si esta billetera usa una. */
  get enElToque(): EnElToque | undefined {
    return undefined;
  }

  /** Le pide la cuenta. Lo primero que hace es abrirla: hay que llamarla en el toque. */
  connect(): Promise<string> {
    this.dejarDePedir();
    const corte = new Promise<never>((_, no) => (this.#cortar = () => no(dijoQueNo())));
    let pedida: Promise<unknown>;
    try {
      pedida = this.pedirCuenta();
    } catch (e) {
      pedida = Promise.reject(e);
    }
    return Promise.race([pedida, corte]).then(
      (cuenta) => {
        if (!esDireccionG(cuenta)) throw comoError("sin cuenta");
        return (this.address = cuenta);
      },
      (e: unknown) => {
        throw comoError(e);
      },
    );
  }

  /** La persona tocó Cancelar: lo que la billetera conteste después ya no entra a nadie. */
  dejarDePedir(): void {
    this.#cortar?.();
    this.#cortar = null;
  }

  /** Le falta contestar y se ve por qué: su ventana sigue abierta. */
  sigueAbierta(): boolean {
    return false;
  }

  /** Vuelve la cuenta que ya había entrado, sin abrir ni preguntar nada: si la billetera tiene abierta otra, lo dice la comparación al firmar. */
  retomar(cuenta: string): string {
    return (this.address = cuenta);
  }

  disconnect(): Promise<void> {
    this.address = null;
    return Promise.resolve();
  }

  /** Ninguna de estas dice en qué red está sin preguntar: se le dice la red al firmar, y la comparación mira que la haya usado. */
  networkPassphrase(): Promise<string | null> {
    return Promise.resolve(null);
  }

  async signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; justoAntesDeAbrir?: () => void },
  ): Promise<SignedTx> {
    const red = opts?.networkPassphrase ?? network.networkPassphrase, cuenta = opts?.address ?? this.address ?? "";
    let firmada: unknown;
    let frenoActivo = false;
    let freno: unknown;
    const hook = opts?.justoAntesDeAbrir;
    const justo = hook
      ? () => {
          try {
            hook();
          } catch (e) {
            frenoActivo = true;
            freno = e;
            throw e;
          }
        }
      : undefined;
    try {
      firmada = await this.pedirFirma(xdr, red, cuenta, justo);
    } catch (e) {
      if (frenoActivo) throw freno;
      throw comoError(e);
    }
    if (typeof firmada !== "string" || firmada === "") throw comoError("sin firma");
    await exigirLoPedido(xdr, firmada, red, cuenta);
    return { signedTxXdr: firmada, signerAddress: cuenta };
  }
}

/** Un número de pedido que no se repite. */
export const alAzar = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Espera a que una extensión aparezca en la página: algunas tardan un poco en ponerse. */
export async function aparece(f: () => unknown, hastaMs = 300): Promise<boolean> {
  for (let quedan = hastaMs; ; quedan -= 50) {
    if (f()) return true;
    if (quedan <= 0) return false;
    await new Promise((r) => setTimeout(r, 50));
  }
}
