/**
 * Lo que esta carpeta necesita de la página que la usa (#849): quién está adentro, guardar la lista antes de irse, volver a entrar y
 * abrir los juegos. Lo pone `main.ts` al arrancar, así nada de acá importa la herramienta. En otra página, lo que falta no se ofrece.
 */
import { clavePersona, sesionPropia } from "../ingreso/sesion-propia";
import { ETIQUETA_PROPIA } from "../ingreso/tecla";
import type { Quien } from "./servicio";

export interface Sesion {
  address: string;
  label: string;
  name?: string;
}

export interface Pagina {
  sesion: () => Sesion | null;
  /** La cuenta guardada todavía está volviendo. */
  retomando: () => boolean;
  red: "mainnet" | "testnet";
  /** Guarda la lista a medio armar, como al ir a Google. Con un resultado a la vista, la de quienes quedan. */
  guardar: () => void;
  entrar: () => void;
  /** Sale de esta cuenta y abre la ventana de entrar, para seguir con otra. */
  cambiarDeCuenta: () => void;
  /** Abre la ventana de los juegos. */
  elegirJuego: () => void;
}

let pagina: Pagina | null = null;
export function ponerLaPagina(p: Pagina | null): void {
  pagina = p;
}
export const laPagina = (): Pagina | null => pagina;

/** La persona de la sesión propia de Tinkazo, o null si no hay o es de otra. */
export function deLaSesionPropia(red: Quien["red"], persona?: string): Quien | null {
  const s = sesionPropia(red, Date.now(), undefined, false), suya = s && clavePersona(s);
  if (!s || !suya || (persona !== undefined && persona !== suya)) return null;
  // Se lee en cada pedido: pudo renovarse, o entrar otra persona.
  const token = async (): Promise<string | null> => {
    const ahora = sesionPropia(red, Date.now(), undefined, false);
    return ahora && clavePersona(ahora) === suya ? ahora.sesion : null;
  };
  return { persona: suya, red, nombre: s.nombre, token };
}

/** Quien entró con Google o con su correo por el proveedor de cuentas. Con una billetera sola no se sabe quién es, y no se le muestra nada. */
function delProveedor(s: Sesion, red: Quien["red"]): Quien | null {
  if (red !== "mainnet" || (s.label !== "Google" && s.label !== "Email")) return null;
  const token = async (): Promise<string | null> => (await import("../stellar/wallet-pollar")).pollarWallet.tokenDeSesion(4000);
  return { persona: s.address, red, nombre: s.name ?? "", token };
}

/** De quién es una sesión de la página, si el servicio la puede reconocer. */
export const quienEs = (s: Sesion | null, red: Quien["red"]): Quien | null => (!s ? null : s.label === ETIQUETA_PROPIA ? deLaSesionPropia(red, s.address) : delProveedor(s, red));

/** Quién está adentro ahora. */
export const quienEstaAdentro = (): Quien | null => (pagina ? quienEs(pagina.sesion(), pagina.red) : null);
