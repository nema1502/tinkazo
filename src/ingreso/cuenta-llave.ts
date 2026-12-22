/**
 * La fila de la llave de acceso en Tu cuenta, con el piloto de entrar y Tu cuenta (#662): Llave de acceso lista si este aparato la
 * tiene, y si no, Llave de acceso, Falta en este celular (o en esta compu) y Crear llave de acceso, que cierra Tu cuenta y
 * abre la pantalla de la llave (lo mismo que la tecla, salvo que ahí Ahora no solo cierra). Si Crear se puede ofrecer lo dice Tu cuenta
 * (`prepararAManoPara` de `vuelta-de-la-llave.ts`, la misma regla con y sin el piloto): si no, sin la llave en este aparato no hay fila.
 * Las demás filas de Tu cuenta llegan después.
 */
import { hayCuentaGuardada } from "../llave/sin-resolver";
import { tipoDelAparato } from "./tecla";
import { textoDeLaCuenta } from "./textos-cuenta";

/** El ícono de la llave de acceso: el de passkey de Material Symbols, relleno (licencia Apache 2.0). Decorativo. */
const ICONO =
  '<svg class="cu-fila-icono" viewBox="0 -960 960 960" aria-hidden="true" focusable="false"><path fill="currentColor" d="M120-160v-112q0-34 17.5-62.5T184-378q62-31 126-46.5T440-440q20 0 40 1.5t40 4.5q-4 58 21 109.5t73 84.5v80H120ZM760-40l-60-60v-186q-44-13-72-49.5T600-420q0-58 41-99t99-41q58 0 99 41t41 99q0 45-25.5 80T790-290l50 50-60 60 60 60-80 80ZM440-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47Zm300 80q17 0 28.5-11.5T780-440q0-17-11.5-28.5T740-480q-17 0-28.5 11.5T700-440q0 17 11.5 28.5T740-400Z"/></svg>';

/** Una moneda con el signo de dólar, decorativa, del mismo trazo que los íconos de la herramienta. */
const DOLARES =
  '<svg class="cu-fila-icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.7"/><path d="M14.8 9.2c-.5-1-1.6-1.5-2.8-1.5-1.6 0-2.8.8-2.8 2.1 0 2.9 5.6 1.5 5.6 4.4 0 1.3-1.2 2.1-2.8 2.1-1.3 0-2.4-.6-2.9-1.6M12 6v1.7M12 16.3V18"/></svg>';

export interface DatosDeLaFila {
  red?: string | undefined;
  persona?: string | undefined;
  /** Si este aparato tiene la llave de quien está adentro. Sin esto, lo que dice el navegador. */
  llave?: boolean;
  /** Si ahora se puede ofrecer crearla en este aparato (`prepararAManoPara`). */
  sePuedeCrear: boolean;
  idioma: "es" | "en";
  /** El toque de Crear llave de acceso, con su fila: Tu cuenta se cierra y abre la pantalla de la llave. */
  alCrear: (fila: HTMLElement) => void;
}

function hayLlaveAca(d: DatosDeLaFila): boolean {
  if (d.llave !== undefined) return d.llave;
  if (!d.red || !d.persona) return false;
  try {
    return hayCuentaGuardada(d.red, localStorage, d.persona);
  } catch {
    return false;
  }
}

/** La fila de la llave, o null si este aparato no la tiene y ahora no se puede ofrecer crearla. */
export function filaDeLaLlave(d: DatosDeLaFila): HTMLElement | null {
  const lista = hayLlaveAca(d);
  if (!lista && !d.sePuedeCrear) return null;
  const fila = document.createElement("section");
  fila.className = "acct-sec cu-fila cu-fila-llave";
  fila.insertAdjacentHTML("afterbegin", ICONO);
  const textos = document.createElement("div");
  textos.className = "cu-fila-textos";
  const titulo = document.createElement("strong");
  titulo.className = "cu-fila-titulo";
  textos.append(titulo);
  fila.append(textos);
  if (lista) {
    titulo.textContent = textoDeLaCuenta("cuLlaveLista", d.idioma);
    return fila;
  }
  titulo.textContent = textoDeLaCuenta("cuLlave", d.idioma);
  const linea = document.createElement("span");
  linea.className = "cu-fila-linea";
  linea.textContent = textoDeLaCuenta(tipoDelAparato() === "compu" ? "cuLlaveFaltaCompu" : "cuLlaveFaltaCelular", d.idioma);
  const crear = document.createElement("button");
  crear.type = "button";
  crear.className = "mini ghost cu-crear";
  crear.textContent = textoDeLaCuenta("cuTeclaCrear", d.idioma);
  crear.addEventListener("click", () => d.alCrear(fila));
  textos.append(linea, crear);
  return fila;
}

/**
 * Con el piloto, la fila de Tus dólares digitales en Tu cuenta: el título, la línea que dice dónde están y Abrir mis dólares con
 * Google, que hace lo mismo que el botón de siempre (cierra Tu cuenta y abre la cuenta que tiene la plata). Lo demás de los dólares
 * llega en un paso siguiente.
 */
export function filaDeLosDolares(idioma: "es" | "en", alAbrir: () => void): HTMLElement {
  const fila = document.createElement("section");
  fila.id = "in-dolares";
  fila.className = "acct-sec cu-fila cu-fila-dolares";
  fila.insertAdjacentHTML("afterbegin", DOLARES);
  const textos = document.createElement("div");
  textos.className = "cu-fila-textos";
  const titulo = document.createElement("strong");
  titulo.className = "cu-fila-titulo";
  titulo.textContent = textoDeLaCuenta("cuDolares", idioma);
  const abrir = document.createElement("button");
  abrir.type = "button";
  abrir.className = "mini ghost cu-abrir-dolares";
  abrir.textContent = textoDeLaCuenta("cuAbrirDolares", idioma);
  abrir.addEventListener("click", alAbrir);
  // Los abre la cuenta del proveedor, en su ventana de Google: se dice antes del toque, con su nombre y en pocas palabras (#694).
  const conElProveedor = document.createElement("span");
  conElProveedor.className = "cu-fila-linea";
  conElProveedor.textContent = textoDeLaCuenta("cuDolaresDonde", idioma);
  textos.append(titulo, conElProveedor, abrir);
  fila.append(textos);
  return fila;
}
