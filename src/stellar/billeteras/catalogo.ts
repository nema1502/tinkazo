import type { NetworkName } from "../config";

/**
 * Las billeteras que se ofrecen al entrar, y dónde anda cada una. Son datos: no baja ninguna. Los logos están en
 * `public/terceros/billeteras/`.
 */
export type Aparato = "compu" | "tactil" | "android" | "iphone" | "otro";
type Donde = Partial<Record<Aparato, readonly NetworkName[]>>;

export interface FichaDeBilletera {
  nombre: string;
  logo: string;
  /** Dónde se baja, si hace falta instalarla. */
  instalar: string;
  /** Dónde puede andar, según su propio código: el aparato y el modo. */
  va: Donde;
  /**
   * Dónde pasó la prueba entera: entrar, sellar de verdad, decir que no una vez y ver que el aviso se entienda. **Lo que no la pasó no se
   * muestra.** Para probar una se abre el sitio con `?billeteras=probar`, que muestra también las que faltan. Cómo se hace: `docs/operacion.md`.
   */
  probada: Donde;
}

const LAS_DOS = ["testnet", "mainnet"] as const, PRUEBA = ["testnet"] as const, OFICIAL = ["mainnet"] as const;
const logo = (n: string): string => `/terceros/billeteras/${n}.webp`;

export const BILLETERAS = {
  // La que ya se usaba, también en una compu o una tableta que se toca. En el celular no firma, ni adentro de su app: ahí pide WalletConnect.
  Varial: { nombre: "Varial", logo: logo("varial"), instalar: "https://varialwallet.com/", va: { compu: LAS_DOS, tactil: LAS_DOS }, probada: { compu: LAS_DOS, tactil: LAS_DOS } },
  // Su página, en una ventana. Nada que instalar. Probada en la compu y en Prueba el 24 de diciembre de 2026, con un sello y un no. Faltan un sello
  // oficial y el celular.
  Albedo: { nombre: "Albedo", logo: logo("albedo"), instalar: "", va: { compu: LAS_DOS, android: LAS_DOS, iphone: LAS_DOS }, probada: { compu: PRUEBA } },
  // Con su extensión anda en los dos modos. Su página en una ventana firma siempre para la red que la persona tiene elegida ahí, que de entrada es la principal.
  xBull: { nombre: "xBull", logo: logo("xbull"), instalar: "https://xbull.app/", va: { compu: LAS_DOS, android: OFICIAL, iphone: OFICIAL }, probada: {} },
  // Su extensión manda la firma al celular, y no deja decirle la red.
  LOBSTR: { nombre: "LOBSTR", logo: logo("lobstr"), instalar: "https://lobstr.co/signer-extension/", va: { compu: OFICIAL }, probada: {} },
  Rabet: { nombre: "Rabet", logo: logo("rabet"), instalar: "https://rabet.io/", va: { compu: LAS_DOS }, probada: {} },
  OneKey: { nombre: "OneKey", logo: logo("onekey"), instalar: "https://onekey.so/download/", va: { compu: LAS_DOS }, probada: {} },
} as const satisfies Record<string, FichaDeBilletera>;

export type NombreDeBilletera = keyof typeof BILLETERAS;
export const esBilletera = (n: string): n is NombreDeBilletera => Object.prototype.hasOwnProperty.call(BILLETERAS, n);

/**
 * El lugar de WalletConnect, que conecta la app del celular (Varial, LOBSTR y otras). Está apagado: hace falta el número de proyecto en
 * `VITE_WALLETCONNECT`, su adaptador en esta carpeta, su ficha arriba y sus direcciones en la política de `vercel.json`. Mientras falte algo no
 * se muestra nada, tampoco con la variable puesta.
 */
export const proyectoDeWalletConnect = (): string => String(import.meta.env.VITE_WALLETCONNECT ?? "").trim();

/** El lado corto de la pantalla de un celular, como mucho, en puntos. */
const LADO_DE_CELULAR = 600;

/**
 * Qué aparato es. `tactil`: un navegador de escritorio en una compu o una tableta que se toca (una notebook dada vuelta, un Linux con pantalla
 * táctil). Ahí ya andaba la extensión, y quien entraba con ella no pierde su puerta por tocar con el dedo. Un Windows siempre es una compu, por
 * chica que sea su pantalla. Un Linux puede ser un celular o una tableta Android que pidió la página de escritorio, y ahí no hay extensiones: lo
 * delata su procesador, que Chrome y Firefox siguen diciendo, o su pantalla de celular (`otro`, que no ofrece ninguna).
 */
export function aparatoDeAca(ua = navigator.userAgent, tocaConElDedo = navigator.maxTouchPoints > 1, procesador = navigator.platform): Aparato {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && tocaConElDedo)) return "iphone";
  if (typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches) return "compu";
  if (/windows/i.test(ua)) return "tactil";
  if (/^linux (arm|aarch)/i.test(procesador)) return "android";
  return Math.min(screen.width, screen.height) >= LADO_DE_CELULAR ? "tactil" : "otro";
}

/** `?billeteras=probar`: muestra también las que todavía no pasaron su prueba, para poder hacérsela. */
export const seEstanProbando = (busca = location.search): boolean => new URLSearchParams(busca).get("billeteras") === "probar";

export function seOfrecen(aparato: Aparato, red: NetworkName, probando = seEstanProbando()): FichaDeBilletera[] {
  const esta = (d: Donde): boolean => d[aparato]?.includes(red) === true;
  return Object.values<FichaDeBilletera>(BILLETERAS).filter((f) => esta(f.va) && (probando || esta(f.probada)));
}
