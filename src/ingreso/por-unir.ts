/**
 * Las cuentas de antes que todavía no se unieron (#557). El estado del servicio dice `antes.porUnir` cuando su libro tiene otra cuenta
 * del proveedor del mismo correo de la persona sin unir. Lo de esa cuenta (sus filas de Mis sorteos, su llave de este aparato, sus
 * sellos pendientes) no se ve con la sesión propia: es de una dirección que el estado todavía no lista como suya. Se ve entrando con
 * esa cuenta, que es la del proveedor, y unirla es del paso siguiente.
 *
 * Mientras tanto nada queda callado: Mis sorteos y Tu cuenta lo dicen en una línea, con un botón que abre esa cuenta con todas sus
 * formas, Google o el correo (`abrir-de-siempre`). Nunca al sellar ni en el momento del sorteo: son pantallas que la persona abre con calma.
 *
 * Se anota por persona en este navegador (con su marca, `dueno.ts`), para decirlo también al retomar, antes de que el estado conteste.
 * Cada respuesta del estado lo reemplaza: cuando ya no hay nada por unir, la línea se va.
 */
import { esDe, esMarca, marcaPara } from "../llave/dueno";
import { esClavePropia } from "./sesion-propia";
import { hacerDeLaTecla } from "./tecla";
import { reescribirAlBajar, textoConPiloto } from "./piloto-bajado";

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
 * La línea de lo que está por unir, con su botón: en Mis sorteos antes de `antesDe`, en Tu cuenta al final de `dentroDe`. Una por lugar.
 * Sin nada por unir, la saca. `alAbrir` corre antes de abrir la cuenta (Tu cuenta se cierra).
 */
export function pintarPorUnir(o: { red: string; persona: string | null; idioma: "es" | "en"; antesDe?: Element | null; dentroDe?: Element | null; alAbrir?: () => void; almacen?: Pick<Storage, "getItem"> | null }): void {
  const almacen = o.almacen === undefined ? almacenDelNavegador() : o.almacen;
  const id = o.antesDe ? "in-por-unir" : "in-por-unir-cuenta";
  document.getElementById(id)?.remove();
  const lugar = o.antesDe ?? o.dentroDe;
  if (!lugar || !hayPorUnir(o.red, o.persona, almacen)) return;
  const linea = document.createElement("p");
  linea.id = id;
  linea.className = o.antesDe?.classList.contains("con-sesion") ? "note hist-otro-modo con-sesion" : "note hist-otro-modo";
  linea.textContent = `${textoConPiloto("inPorUnir", o.idioma)} `;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "mini ghost";
  boton.dataset.porUnir = "1";
  boton.textContent = textoConPiloto("inAbrirLaDeAntes", o.idioma);
  boton.addEventListener("click", () => {
    o.alAbrir?.();
    // Esa cuenta pudo ser de Google o de correo: la ventana de siempre, con todas sus formas.
    hacerDeLaTecla("abrir-de-siempre");
  });
  linea.append(boton);
  if (o.antesDe) o.antesDe.before(linea);
  else lugar.append(linea);
  // Con la marca del piloto y lo suyo todavía bajando, dice lo de siempre y se vuelve a pintar al llegar, si sigue a la vista.
  reescribirAlBajar(() => {
    if (linea.isConnected) pintarPorUnir(o);
  });
}

function almacenDelNavegador(): Pick<Storage, "getItem"> | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
