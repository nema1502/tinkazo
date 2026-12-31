import { type PorJuntar, comasPorJuntar } from "../comas";
import { canonicalList } from "../protocol/canonical";
import { traeVarias } from "./cuidado-lista";
import { esperaLaVentana } from "./importer-estado";
import { nombreDePilaSeguro } from "./nombres-de-pila";

/**
 * La pregunta por la coma: ¿lo que va después es parte del nombre?
 *
 * «Mamani Quispe, Juan» y «Ana Quispe, Entregado» se escriben igual, y equivocarse sale caro para los dos lados: sin juntar,
 * alguien queda afuera; juntando, se publica un dato que no es el nombre y una persona pasa a ser dos. Lo sabe quien trajo
 * la lista, así que se le pregunta una vez, debajo del cuadro y con un nombre de ejemplo. Nada cambia hasta que responde.
 *
 * Con varias personas en un renglón («Ana, Beto, Carla») se pregunta lo mismo: si son varias, o si entra solo la primera.
 *
 * Solo frena si hay alguien que quedaría afuera (`faltaResponderLasComas`): al sellar, y antes de repartir participaciones.
 */

/**
 * Los renglones por los que ya se dijo que no, en esta pestaña. Uno nuevo se vuelve a preguntar. Se guardan como el
 * borrador del cuadro (`participants.ts`): con una recarga vuelve la lista, y la respuesta tiene que volver con ella.
 */
const CLAVE = "tinkazo.comas-no";
const dejados = new Set<string>(leerDejados());

function leerDejados(): string[] {
  try {
    const guardado: unknown = JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(guardado) ? guardado.filter((r): r is string => typeof r === "string") : [];
  } catch {
    return [];
  }
}

const yaDijoQueNo = (renglon: string): boolean => dejados.has(renglon.trim());

const RENGLON = /\r?\n/;

/** Lo que hay que preguntar de ese texto, o null si no trae nada así o ya se respondió por todos esos renglones. */
export function preguntaDeComas(texto: string): PorJuntar | null {
  const p = comasPorJuntar(texto, yaDijoQueNo);
  return p.renglones.length ? p : null;
}

/** «No»: lo de después de la coma no es el nombre. Esos renglones, por los que se preguntó, quedan como están. */
export function dejarLasComas(renglones: readonly string[]): void {
  for (const r of renglones) dejados.add(r.trim());
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify([...dejados]));
  } catch {
    /* sin almacenamiento, vale hasta recargar */
  }
}

/** El texto sin los renglones por los que ya se dijo que no: de esos no hace falta avisar que entra solo lo de antes. */
export const sinLosDejados = (texto: string): string => texto.split(RENGLON).filter((r) => !yaDijoQueNo(r)).join("\n");

/** Los renglones que traen a varias personas («Ana, Beto, Carla») y dejarían a alguna afuera, si todavía no se respondió por ellos. */
export function variasPorResponder(texto: string): string[] {
  if (!texto.includes(",")) return [];
  const estan = new Set(canonicalList(texto)), afuera = (p: string): boolean => p.trim().length > 1 && !estan.has(p.trim());
  return texto.split(RENGLON).filter((r) => !yaDijoQueNo(r) && traeVarias(r) && r.split(",").slice(1).some(afuera));
}

/** «Eva Luna, Fito Mamani»: los dos lados son un nombre con su apellido. Entra Eva, y Fito quedaría afuera callado. */
const sonDosPersonas = (renglon: string): boolean => renglon.split(",").every((p) => p.trim().includes(" ") && nombreDePilaSeguro(p));

/** El aviso que recibe el cuadro para mostrar la pregunta (participants.ts). */
export const PREGUNTAR_POR_LAS_COMAS = "tinkazo:comas";

/**
 * ¿Alguien se queda sin participar si no se junta? Se mira quién es cada renglón y no cuántos entran: con «Mamani Juan»,
 * «Mamani, Juan» y «Mamani, Rosa» entran dos de las dos formas, y sin juntar Rosa no es ninguna.
 */
function alguienQuedaAfuera(texto: string, junto: string): boolean {
  const [hoy, juntos] = [texto.split(RENGLON), junto.split(RENGLON)];
  /** Cada nombre como entra hoy, y quién es si se junta. */
  const por = new Map<string, string>();
  return hoy.some((renglon, i) => {
    const [quien] = canonicalList(juntos[i] ?? "");
    if (!quien) return false;
    const [entra] = canonicalList(renglon);
    if (!entra) return true;
    const otro = por.get(entra);
    por.set(entra, quien);
    return otro !== undefined && otro !== quien;
  });
}

const elCuadro = (): HTMLTextAreaElement | null => (typeof document === "undefined" ? null : (document.getElementById("ta") as HTMLTextAreaElement | null));

/** Lo último que se miró, con cuántos renglones ya tenían su «No»: se pregunta en cada pintada, y con la misma lista la respuesta es la misma. */
let mirado: { texto: string; dejados: number; falta: boolean } | null = null;

/** ¿Hay que responder antes de seguir? Solo se mira: ni avisa ni mueve el foco. Es sí solo si alguien quedaría afuera. */
export function hayComasPorResponder(): boolean {
  const texto = elCuadro()?.value ?? "";
  if (!texto.includes(",")) return false;
  if (mirado?.texto !== texto || mirado.dejados !== dejados.size) {
    const p = preguntaDeComas(texto);
    mirado = { texto, dejados: dejados.size, falta: (p !== null && (p.renglones.some(sonDosPersonas) || alguienQuedaAfuera(texto, p.texto))) || variasPorResponder(texto).length > 0 };
  }
  return mirado.falta;
}

/** Lo mismo, antes de sellar, que no se deshace: si falta, la pregunta queda a la vista con el foco. Lo recién pegado que todavía se está abriendo también frena. */
export function faltaResponderLasComas(): boolean {
  if (!esperaLaVentana() && !hayComasPorResponder()) return false;
  elCuadro()?.dispatchEvent(new Event(PREGUNTAR_POR_LAS_COMAS));
  return true;
}
