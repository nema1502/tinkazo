/**
 * Lo que se suma al comprobante de un sorteo (#849): el sello Firmado con Tinkazo si dio bien, y quién lo organizó si verificó su cuenta y eligió
 * mostrarse. Lo llama `src/verify.ts` cada vez que cuenta el veredicto, con lo que ya comprobó. No comprueba nada por su cuenta y no lo cambia.
 *
 * El sello es el mismo cartel del veredicto en verde, que pasa a decirlo en una línea. Quien abre el comprobante viene a ver quién ganó, y en un
 * celular eso va justo debajo: por eso en el veredicto no entra nada más. Mandar el sello y quién lo organizó van debajo de quien ganó y de sus
 * acciones, y el cartel va último porque llega tarde: no corre nada que se esté por tocar. Lo que decía el veredicto (dónde quedó guardado, el
 * código del sello) va arriba de lo que se comprobó, y lo que hay que saber de entrada queda en una línea.
 */
import { cartel } from "./cartel";
import { quienOrganiza, type QuienOrganiza, type Red } from "./quien";
import { botonDeMandar, llama, type Sellado } from "./sello";
import { ta } from "./textos";

export interface Comprobado extends Omit<Sellado, "quien" | "prueba"> {
  estado: "ok" | "partial" | "bad" | "working";
  /** Lo que trae el enlace es lo que quedó en la red: recién ahí la cuenta es la de quien hizo este sorteo. */
  cierra: boolean;
  red: Red | null;
  /** La cuenta que selló, leída de la red. Nunca la del enlace, que no la trae. */
  cuenta: string | null;
  /** Se terminaron de mirar los otros sorteos y la página no avisa de ninguno. Sin eso no hay sello: el veredicto queda como siempre. */
  mirados: boolean;
  /** Se comprobó con el historial, porque el contrato ya no lo guarda. */
  historial: boolean;
}
/** El cartel del veredicto, la lista de lo que se comprobó y las acciones que van después de quien ganó. */
export interface Lugares {
  titulo: HTMLElement;
  detalle: HTMLElement;
  comprobaciones: HTMLElement;
  /** Donde termina quién ganó, con sus acciones: lo de acá va después. */
  acciones: HTMLElement;
}
const conSello = (): boolean => import.meta.env.VITE_FIRMADO === "1", conNombre = (): boolean => import.meta.env.VITE_IDENTIDAD === "1";
const LO_QUE_DECIA = "firmado-decia", DESPUES = "firmado-despues";

/** Pone el sello en el cartel, una vez por cada vez que `verify.ts` lo escribe. */
function firmar({ titulo, detalle, comprobaciones }: Lugares, prueba: boolean, historial: boolean): void {
  if (titulo.querySelector(".firmado-llama")) return;
  const decia = document.createElement("p");
  decia.id = LO_QUE_DECIA;
  decia.className = "note";
  decia.textContent = `${titulo.textContent}. ${detalle.textContent}`;
  document.getElementById(LO_QUE_DECIA)?.remove();
  comprobaciones.before(decia);
  titulo.replaceChildren(llama(), ta("firmado"));
  detalle.textContent = [ta("queEs"), historial ? ta("historial") : "", prueba ? ta("esPrueba") : ""].filter(Boolean).join(" ");
}

function pintar(d: Comprobado, l: Lugares, quien: QuienOrganiza | null): void {
  const firmado = conSello() && d.cierra && d.mirados && d.estado === "ok" && d.red !== null, prueba = d.red === "testnet";
  l.titulo.parentElement?.classList.toggle("firmado", firmado);
  if (firmado) firmar(l, prueba, d.historial);
  else document.getElementById(LO_QUE_DECIA)?.remove();
  const antes = document.getElementById(DESPUES), puesto = antes?.querySelector("button") ?? null;
  const mandar = firmado && d.seManda ? botonDeMandar({ ...d, prueba, quien }, puesto) : null, de = quien && (d.estado === "ok" || d.estado === "partial") ? cartel(quien) : null;
  if (!mandar && !de) return antes?.remove();
  const caja = antes ?? document.createElement("div");
  caja.id = DESPUES;
  // El botón que ya está no se mueve: quien lo estaba por tocar, o tenía el foco ahí, no lo pierde cuando llega el nombre.
  for (const x of [...caja.children]) if (x !== mandar) x.remove();
  if (mandar && !puesto) caja.prepend(mandar);
  if (de) caja.append(de);
  // Con Ver el video y el enlace sin nombres ya puestos debajo de la escena (`ui/ofrecer-repeticion.ts`), va después: no los corre.
  if (!antes) (document.getElementById("v-demas") ?? l.acciones).after(caja);
}

let vez = 0;
export async function ponerEnElComprobante(d: Comprobado, l: Lugares): Promise<void> {
  const esta = ++vez;
  if (!conNombre() || !d.cierra || !d.red) return pintar(d, l, null);
  // El nombre se pide apenas se sabe de quién es la cuenta: mientras se mira si hay otro sorteo con la misma lista, ya va llegando.
  const pedido = quienOrganiza(d.red, d.cuenta);
  // El sello no espera al servicio. Si el nombre ya está, entra con él.
  const ya = await Promise.race([pedido, Promise.resolve(null).then((x) => x)]);
  if (esta !== vez) return;
  pintar(d, l, ya);
  const quien = ya ?? (await pedido);
  if (quien && !ya && esta === vez) pintar(d, l, quien);
}
