/**
 * Avisame de novedades, en Tu cuenta (issue 861): la misma frase de la ventana de entrar, para prenderla y apagarla cuando la persona
 * quiera. Se ve solo si su nombre y su correo están guardados: sin eso no hay a dónde escribirle. La usan las dos cuentas: la de Tinkazo
 * (`cuenta.ts`) y el panel de quien entró con la del proveedor (`src/ui/account.ts`).
 *
 * Con un servicio de antes, que no conoce la pregunta, no se ve nada.
 *
 * Su lugar se guarda desde que se abre solo si la última vez, en este navegador, iba: así lo de abajo no se corre cuando llega, ni salta
 * para quien no la tiene. Lo recuerda un 1, sin decir de quién, y se borra al salir (`ui/lo-escrito.ts`).
 */
import "./ingreso.css";
import { cargarLlave } from "../llave/carga";
import { LO_QUE_SE_LEE, RENGLON_DE_HOY, type CambioDeNovedades, type Novedades } from "../contrato-contacto";

export const TEXTOS_DE_NOVEDADES = {
  es: { si: "Listo. Te escribimos a tu correo.", no: "Listo. Ya no te escribimos novedades.", fallo: "No se guardó. Probá de nuevo." },
  en: { si: "Done. We will write to your email.", no: "Done. We will not send you news.", fallo: "It was not saved. Try again." },
} as const;

export const CLAVE_DE_NOVEDADES = "tinkazo.novedades";
function iba(): boolean {
  try {
    return localStorage.getItem(CLAVE_DE_NOVEDADES) === "1";
  } catch {
    return false;
  }
}
function recordar(va: boolean): void {
  try {
    if (va) localStorage.setItem(CLAVE_DE_NOVEDADES, "1");
    else localStorage.removeItem(CLAVE_DE_NOVEDADES);
  } catch {
    /* sin almacén, la próxima vez aparece cuando se sabe */
  }
}
/** Dónde va: escondido si no se sabe que vaya a hacer falta. */
export function lugarDeNovedades(): HTMLElement {
  const e = document.createElement("div");
  e.className = "in-novedades";
  e.hidden = !iba();
  return e;
}

export type Preguntar = (cambio?: CambioDeNovedades) => Promise<Novedades | null>;

/** Le pregunta al servicio con la sesión de la persona. null si no se pudo. */
const alServicio =
  (persona: string): Preguntar =>
  async (cambio) => {
    const m = await cargarLlave();
    const s = m.sesionGuardada("mainnet", Date.now(), undefined, undefined, persona);
    return s ? ((await m.contextoDelArmado()?.cliente.novedades(s.sesion, cambio)) ?? null) : null;
  };

/** Pone la casilla en `lugar` si su nombre y su correo están guardados. Dice si se supo: sin respuesta se puede pedir otra vez, y no cambia nada. */
export async function ponerNovedades(lugar: HTMLElement, persona: string, idioma: "es" | "en", preguntar: Preguntar = alServicio(persona)): Promise<boolean> {
  const hoy = await preguntar().catch(() => null);
  if (hoy === null) return false;
  recordar(hoy.guardado);
  lugar.hidden = !hoy.guardado;
  if (!hoy.guardado || lugar.childElementCount > 0) return true;
  const tx = TEXTOS_DE_NOVEDADES[idioma], etiqueta = document.createElement("label"), casilla = document.createElement("input"), dice = document.createElement("span"), linea = document.createElement("p");
  casilla.type = "checkbox";
  casilla.checked = hoy.novedades;
  dice.textContent = LO_QUE_SE_LEE[RENGLON_DE_HOY].novedades[idioma];
  linea.setAttribute("role", "status");
  etiqueta.append(casilla, dice);
  lugar.append(etiqueta, linea);
  let ocupada = false;
  casilla.addEventListener("click", (e) => {
    // Mientras se guarda, otro toque no cambia nada. Apagada de verdad perdería el foco.
    if (ocupada) return e.preventDefault();
    ocupada = true;
    linea.textContent = "";
    const novedades = casilla.checked;
    void preguntar({ novedades, frase: RENGLON_DE_HOY })
      .catch(() => null)
      .then((r) => {
        ocupada = false;
        casilla.checked = r?.guardado ? r.novedades : !novedades;
        linea.textContent = r?.guardado && r.novedades === novedades ? tx[novedades ? "si" : "no"] : tx.fallo;
      });
  });
  return true;
}
