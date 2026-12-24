/**
 * Las cuentas de antes que todavía no se unieron (#557). El estado del servicio dice `antes.porUnir` cuando su libro tiene otra cuenta
 * del proveedor del mismo correo de la persona sin unir. Lo de esa cuenta (sus filas de Mis sorteos, su llave de este aparato, sus
 * sellos pendientes) no se ve con la sesión propia: es de una dirección que el estado todavía no lista como suya. Se ve entrando con
 * esa cuenta, que es la del proveedor, y unirla es del paso siguiente.
 *
 * Mientras tanto nada queda callado: Mis sorteos, que es donde faltan, lo dice en una línea con un botón que abre esa cuenta con todas sus
 * formas, Google o el correo (`abrir-de-siempre`). La puerta Mis sorteos de Tu cuenta lo marca con Faltan algunos (#854). Nunca al sellar ni en el momento del sorteo.
 *
 * Se anota por persona en este navegador (con su marca, `dueno.ts`), para decirlo también al retomar, antes de que el estado conteste.
 * Cada respuesta del estado lo reemplaza: cuando ya no hay nada por unir, la línea se va.
 */
import { esDe, esMarca, marcaPara } from "../llave/dueno";
import { esClavePropia } from "./sesion-propia";
import { hacerDeLaTecla } from "./tecla";
import { textoDelIngreso } from "./textos";

/** Dónde se anota, por red, quién tiene cuentas de antes por unir. */
export const claveDePorUnir = (red: string): string => `tinkazo.ingreso.por-unir.${red}`;
/** Cuántas personas se recuerdan como mucho. */
const MAX_PERSONAS = 12;

type Almacen = Pick<Storage, "getItem" | "setItem">;

function marcas(almacen: Pick<Storage, "getItem"> | null, red: string): string[] {
  try {
    const lista: unknown = JSON.parse(almacen?.getItem(claveDePorUnir(red)) ?? "[]");
    return Array.isArray(lista) ? lista.filter(esMarca) : [];
  } catch {
    return [];
  }
}

/** Si `persona` tiene cuentas de antes por unir, según lo último que dijo el estado en este navegador. */
export function hayPorUnir(red: string, persona: string | null | undefined, almacen: Pick<Storage, "getItem"> | null): boolean {
  return !!persona && esClavePropia(persona) && marcas(almacen, red).some((m) => esDe(m, persona));
}

/** Anota lo que dijo el estado (`antes.porUnir`). Devuelve si cambió. Nunca lanza. */
export function anotarPorUnir(red: string, persona: string, porUnir: boolean, almacen: Almacen | null): boolean {
  const ya = hayPorUnir(red, persona, almacen);
  if (ya === porUnir || !almacen) return false;
  const otras = marcas(almacen, red).filter((m) => !esDe(m, persona));
  const nueva = porUnir ? marcaPara(persona) : undefined;
  try {
    almacen.setItem(claveDePorUnir(red), JSON.stringify([...otras, ...(nueva ? [nueva] : [])].slice(-MAX_PERSONAS)));
    return true;
  } catch {
    return false;
  }
}

/**
 * La línea de lo que está por unir, con su botón, en Mis sorteos antes de `antesDe`. Una sola. Sin nada por unir, la saca.
 */
export function pintarPorUnir(o: { red: string; persona: string | null; idioma: "es" | "en"; antesDe: Element | null; almacen?: Pick<Storage, "getItem"> | null }): void {
  const almacen = o.almacen === undefined ? almacenDelNavegador() : o.almacen;
  document.getElementById("in-por-unir")?.remove();
  if (!o.antesDe || !hayPorUnir(o.red, o.persona, almacen)) return;
  const linea = document.createElement("p");
  linea.id = "in-por-unir";
  linea.className = o.antesDe.classList.contains("con-sesion") ? "note hist-otro-modo con-sesion" : "note hist-otro-modo";
  linea.textContent = `${textoDelIngreso("inPorUnir", o.idioma)} `;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "mini ghost";
  boton.dataset.porUnir = "1";
  boton.textContent = textoDelIngreso("inAbrirLaDeAntes", o.idioma);
  boton.addEventListener("click", () => {
    // Esa cuenta pudo ser de Google o de correo: la ventana de siempre, con todas sus formas.
    hacerDeLaTecla("abrir-de-siempre");
  });
  linea.append(boton);
  o.antesDe.before(linea);
}

function almacenDelNavegador(): Pick<Storage, "getItem"> | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
