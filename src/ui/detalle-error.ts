import { getLang, t } from "../i18n";
import { network } from "../stellar/config";
import { anchorErrorText, cuentaPatrocinada, type PasoDelError } from "./anchor";
import { sumarElNavegador } from "./mandar-desde-el-navegador";

/**
 * El mensaje de un error, y el detalle para la próxima vez.
 *
 * El mensaje es para la sala: qué pasó y qué hacer, sin tecnicismos. El detalle
 * es para quien tenga que averiguar qué pasó: una línea con la hora, el paso, la
 * red, el tipo de cuenta, la categoría y el código técnico (`codigoTecnico`, sin
 * nombres, sin la lista y con las cuentas tapadas). Queda plegado debajo del
 * mensaje ("Ver detalle"), con un botón para copiarlo, y se guarda en este
 * navegador: los últimos cinco, por si quien sorteó lo cuenta después.
 *
 * Hasta el 21 de octubre de 2026 el error de verdad iba solo a la consola, que en
 * un celular nadie ve: "la red rechazó tu transacción" no dejaba rastro.
 */

/** Dónde quedan los últimos errores en este navegador. */
export const CLAVE_ERRORES = "tinkazo.errores";
const CUANTOS = 5;

/** Qué tipo de cuenta firmaba, sin decir cuál: Pollar, Varial (`freighter`), otra billetera por su nombre, o la de prueba. */
async function tipoDeCuenta(): Promise<string> {
  try {
    const [{ activeWallet }, { submitsItself }] = await Promise.all([import("../stellar/wallet-lite"), import("../stellar/wallet-pollar")]);
    const w = activeWallet();
    if (!w) return "sin-cuenta";
    return submitsItself(w) ? "pollar" : w.kind === "guest" ? "prueba" : w.label === "Varial" ? "freighter" : w.label.toLowerCase();
  } catch {
    return "?";
  }
}

/** La línea del detalle de un error. Además de los pasos del sorteo, el de Rearmar un comprobante (`rebuild.ts`). */
export async function lineaDelError(e: unknown, paso: PasoDelError | "rearmar"): Promise<string> {
  const { errorKey, codigoTecnico } = await import("../stellar/errores");
  const cuando = new Date().toISOString().slice(0, 19) + "Z";
  return [cuando, paso, network.name, await tipoDeCuenta(), errorKey(e, { patrocinada: await cuentaPatrocinada() }), codigoTecnico(e)].join(" / ");
}

/** Guarda la línea entre los últimos errores de este navegador. Sin almacenamiento, no pasa nada. */
export function guardarError(linea: string): void {
  try {
    const previos = JSON.parse(localStorage.getItem(CLAVE_ERRORES) ?? "[]") as unknown;
    const lista = Array.isArray(previos) ? previos.filter((x): x is string => typeof x === "string") : [];
    localStorage.setItem(CLAVE_ERRORES, JSON.stringify([linea, ...lista].slice(0, CUANTOS)));
  } catch {
    /* ventana privada o almacenamiento lleno: el detalle igual se ve en la pantalla */
  }
}

/**
 * Escribe el mensaje del error en `status` y, debajo, el detalle plegado. El
 * detalle va al lado del mensaje y no adentro: el mensaje es lo que se lee (y lo
 * que miran los auditores), el detalle es para copiar.
 */
export async function mostrarError(status: HTMLElement, e: unknown, paso: PasoDelError, ganadores?: number): Promise<void> {
  const [mensaje, linea] = await Promise.all([anchorErrorText(e, paso, ganadores), lineaDelError(e, paso)]);
  status.textContent = mensaje;
  guardarError(linea);
  ponerDetalle(status, linea);
}

/**
 * Tope del cuerpo del correo, ya codificado, para que el enlace no pase del largo que cortan los clientes de escritorio.
 * Lo que no entra en el correo queda igual en el detalle y en Copiar.
 */
const MAX_CUERPO_CORREO = 1400;

/** El cuerpo del correo: si es largo, conserva las líneas enteras más nuevas que entren; si la primera no entra, la corta. */
function cuerpoDelCorreo(linea: string): string {
  if (encodeURIComponent(linea).length <= MAX_CUERPO_CORREO) return linea;
  const aviso = getLang() === "en" ? "\n(more in Copy)" : "\n(sigue en Copiar)";
  const disponible = MAX_CUERPO_CORREO - encodeURIComponent(aviso).length;
  const lineas = linea.split("\n");
  const elegidas: string[] = [];
  for (const l of lineas) {
    const prueba = [...elegidas, l].join("\n");
    if (encodeURIComponent(prueba).length > disponible) break;
    elegidas.push(l);
  }
  if (elegidas.length > 0) return elegidas.join("\n") + aviso;
  let corte = "";
  for (const letra of Array.from(lineas[0] ?? "")) {
    if (encodeURIComponent(corte + letra).length > disponible) break;
    corte += letra;
  }
  return corte + aviso;
}

/**
 * El enlace de correo para mandar el detalle del error: el asunto y el detalle ya escritos, cada parte codificada para
 * que el correo los reciba enteros.
 */
export function enlaceDeError(linea: string): string {
  return `mailto:hola@tinkazo.app?subject=${encodeURIComponent(t("errAsunto"))}&body=${encodeURIComponent(cuerpoDelCorreo(linea))}`;
}

/** El detalle plegado, justo después del mensaje. Uno por mensaje: el de antes se reemplaza. */
export function ponerDetalle(status: HTMLElement, linea: string): void {
  const id = `${status.id}-detalle`;
  document.getElementById(id)?.remove();
  const caja = document.createElement("details");
  caja.id = id;
  caja.className = "txdetalle";
  const resumen = document.createElement("summary");
  resumen.dataset.i = "errDetalle";
  resumen.textContent = t("errDetalle");
  const codigo = document.createElement("code");
  codigo.className = "mono";
  codigo.textContent = linea;
  const copiar = document.createElement("button");
  copiar.type = "button";
  copiar.className = "ghost mini";
  copiar.dataset.i = "errCopiar";
  copiar.textContent = t("errCopiar");
  copiar.addEventListener("click", () => {
    const escrito = navigator.clipboard?.writeText(linea) ?? Promise.reject(new Error("sin portapapeles"));
    void escrito
      .then(() => {
        copiar.textContent = t("errCopiado");
        setTimeout(() => (copiar.textContent = t("errCopiar")), 1600);
      })
      .catch(() => {
        // Sin permiso para el portapapeles: queda seleccionado, para copiarlo a mano.
        const rango = document.createRange();
        rango.selectNodeContents(codigo);
        const sel = getSelection();
        sel?.removeAllRanges();
        sel?.addRange(rango);
      });
  });
  // Junto a Copiar, para mandar el detalle sin tener que armar el correo a mano. El texto va a la vista junto al ícono.
  const mandar = document.createElement("a");
  mandar.className = "ghost mini";
  mandar.dataset.ico = "correo";
  mandar.dataset.i = "errMandar";
  mandar.dataset.iAria = "errMandar";
  mandar.dataset.iTitle = "errMandar";
  mandar.textContent = t("errMandar");
  mandar.setAttribute("aria-label", t("errMandar"));
  mandar.title = t("errMandar");
  // El asunto depende del idioma: se recalcula al enfocar o tocar el enlace para que no quede en el idioma viejo.
  const actualizarEnlace = (): void => {
    mandar.setAttribute("href", enlaceDeError(linea));
  };
  actualizarEnlace();
  mandar.addEventListener("focus", actualizarEnlace);
  // El enlace no avisa si se abrió el correo. Si a los dos segundos la página nunca se ocultó, se le ofrece otra salida. Perder el foco no
  // es haberse ido: también pasa con el cartel del sistema que pregunta con qué abrirlo, y al cerrarlo la ayuda ya está.
  const ayuda = document.createElement("p");
  ayuda.className = "note txdetalle-ayuda";
  ayuda.setAttribute("role", "status");
  let cancelarEspera: (() => void) | undefined;
  mandar.addEventListener("click", () => {
    actualizarEnlace();
    cancelarEspera?.();
    delete ayuda.dataset.i;
    ayuda.textContent = "";
    const alOcultar = (): void => {
      if (document.hidden) cancelar();
    };
    const cancelar = (): void => {
      clearTimeout(plazo);
      document.removeEventListener("visibilitychange", alOcultar);
      cancelarEspera = undefined;
    };
    const plazo = setTimeout(() => {
      cancelar();
      if (!ayuda.isConnected || document.hidden) return;
      ayuda.dataset.i = "errMandarAyuda";
      ayuda.textContent = t("errMandarAyuda");
    }, 2000);
    cancelarEspera = cancelar;
    document.addEventListener("visibilitychange", alOcultar);
  });
  const acciones = document.createElement("div");
  acciones.className = "txdetalle-acciones";
  acciones.append(copiar, mandar);
  caja.append(resumen, codigo, acciones, ayuda);
  sumarElNavegador(ayuda, linea, () => enlaceDeError(linea));
  status.insertAdjacentElement("afterend", caja);
}
