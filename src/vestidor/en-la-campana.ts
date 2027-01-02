/**
 * El vestidor en `participar.html`: en la espera de quien ya está en la lista. Baja aparte, después de pintar (`src/campana/cara/cara.ts`), y si no
 * llega la página anda igual, sin el botón.
 *
 * Se elige mientras la lista está abierta. Desde que se cierra la sala no toma ninguno más, y así el celular no muestra uno que en la pantalla
 * grande no va a estar: el botón se va, y en esta página la persona va con el que la sala tiene. Si acaba de elegir otro, se le dice. Con la
 * lista ya sellada cambia sin decir nada, y desde la cuenta regresiva no cambia más. Eso vale solo en esta campaña: el que eligió en Tu cuenta
 * no se toca.
 *
 * Al llegar se le pregunta una vez a la sala qué tiene de esta persona. Quien entró antes desde otro celular recupera su personaje, y una sala
 * que no sabe guardarlos contesta que no: ahí el botón no está, porque lo elegido no se vería en la pantalla grande.
 *
 * El nombre lo sabe la página mientras está abierta. A quien recarga una campaña de personas se lo devuelve la sala, cifrado como lo mandó, y
 * se lee con la clave de su enlace.
 */
import { leerMemoria } from "../campana/memoria";
import { hayLlaveDelCelular, llaveDelCelular } from "../equipos/celular";
import { descifrarNombre } from "../sala/cifra";
import { servicioDeSala } from "../sala/cliente";
import { mandarPersonaje, miPersonaje, type Llego, type MiInscripcion } from "../sala/personaje";
import { enEstaSala, ropero } from "./en-el-celular";
import type { DepsDelCelular } from "../campana/celular";
import { texto } from "../idioma";
import type { Cuenta, Ropero } from "./puesto";
import { codigoDeLaCuenta, elDeLaCuenta, elPuesto, guardarEl, olvidarEl, poner, volvioAlSuyo } from "./registro";
import { dice } from "./textos";

/** Lo que sabe la página de este celular (`src/campana/cara/estado.ts`): se lo pasa ella. */
export interface LoDeLaPagina {
  readonly deps: DepsDelCelular | null;
  nombre: string | null;
}
let estado: LoDeLaPagina = { deps: null, nombre: null };

/** Su inscripción y la clave de su enlace, que lee su nombre. */
interface MiPersonajeEn extends MiInscripcion {
  readonly clave: string;
}
/**
 * Con qué manda este celular su personaje, con lo que la página ya guarda: su llave, y la cuenta si es una campaña de cuentas. Nunca arma una
 * llave nueva. `null` en la demostración y donde el navegador no deja guardar.
 */
function mio(): MiPersonajeEn | null {
  const { deps } = estado, clave = location.hash.slice(1);
  if (!deps?.memoria || !clave || !hayLlaveDelCelular(deps.sala, deps.memoria)) return null;
  const cuenta = deps.persona ? null : leerMemoria(deps.memoria, deps.sala, deps.ahora())?.cuenta ?? null;
  return deps.persona || cuenta ? { servicio: servicioDeSala(), sala: deps.sala, llave: llaveDelCelular(deps.sala, deps.memoria), clave, cuenta } : null;
}

/** De quién es este celular ahora, o `null` si no hay con qué saberlo. */
function yo(): Cuenta | null {
  const m = mio(), name = estado.nombre?.trim();
  return m && name ? { address: m.cuenta ?? enEstaSala(m.sala, m.llave), name } : null;
}

/** Con qué se guarda lo de esta persona en esta campaña. En una de cuentas va aparte de lo de su cuenta, y un celular puede haber anotado a más de una. */
const deAca = (m: MiPersonajeEn): string => enEstaSala(m.sala, m.llave + (m.cuenta ?? ""));
/** Con la lista cerrada, el que tiene la sala, que ya no cambia. También queda guardado, para quien recarga. */
let fijo: { readonly de: string; readonly p: string } | null = null;
/** Con qué personaje va en esta campaña: el que quedó al cerrarse la lista o, si no, el que eligió. */
function elSuyo(m: MiPersonajeEn, c: Cuenta): string {
  const de = deAca(m);
  if (fijo?.de === de) return fijo.p;
  return codigoDeLaCuenta(de) || (volvioAlSuyo(de) ? "" : elDeLaCuenta(c));
}
/** La lista cerró: desde acá va con el que tiene la sala. Devuelve si se lo dibujó de nuevo. */
function fijar(m: MiPersonajeEn, p: string): boolean {
  const de = deAca(m), quien = yo(), tenia = quien ? elSuyo(m, quien) : "";
  fijo = { de, p };
  if (p || tenia) guardarEl(de, p, true);
  // Con la cuenta regresiva a la vista nadie cambia de cara.
  if (!quien || p === tenia || !ultima?.[1]) return false;
  poner(quien, p);
  ultima[4](p);
  return true;
}
/** La lista está abierta otra vez: vuelve a valer lo que eligió. Devuelve si había quedado con otro. */
function soltar(m: MiPersonajeEn): boolean {
  const de = deAca(m), habia = fijo?.de === de;
  if (habia) fijo = null;
  return (m.cuenta != null && olvidarEl(de)) || habia;
}

/** Pone lo que eligió, si eligió, y dice qué quedó puesto. Se llama antes de dibujarlo: así no se lo ve cambiar de ropa. */
export function ponerse(pagina: LoDeLaPagina): string {
  estado = pagina;
  const m = mio(), c = yo();
  if (m && c) poner(c, elSuyo(m, c));
  return elPuesto();
}

/** `deAlguien`: de quién se está preguntando o ya se preguntó. `sabeDe`: de quién la sala ya contestó, y entonces puede elegir. */
let suyo: Ropero | null = null, deAlguien = "", sabeDe = "";
/** El que la sala dijo que tiene de esa persona, o el último que tomó. */
let enLaSala = "";
/** Si la sala dijo que la lista ya cerró, hasta que la página también lo sepa. */
let yaCerro = false;
/** Quien recarga con la señal floja también recupera su botón: cuánto se espera antes de cada pregunta. */
const PREGUNTAS_MS: readonly number[] = [0, 5_000, 20_000];

/** Lo que la página pasó la última vez: con eso se prueba de nuevo cuando vuelve la señal. */
let ultima: Parameters<typeof seguir> | null = null;
const otraVez = (): void => {
  if (document.hidden || deAlguien || !ultima) return;
  seguir(...ultima);
};

/** Dibuja de nuevo a la persona, con lo que tiene puesto. */
type OtraCara = (codigo: string) => void;
/** Si la lista ya cerró, o ya se selló. La página lo dice con ese texto, y no hace falta que le cuente nada más. */
const dicePaso = (cartel: HTMLElement, clave: "cpYaCerro" | "cpSellada"): boolean => cartel.closest("#cmp-adentro")?.querySelector("#cmp-fase")?.textContent === texto(clave);
const cerro = (cartel: HTMLElement): boolean => dicePaso(cartel, "cpYaCerro"), seSello = (cartel: HTMLElement): boolean => dicePaso(cartel, "cpSellada");
const yaNoSeElige = (cartel: HTMLElement): boolean => cerro(cartel) || seSello(cartel);

/**
 * Con cada pantalla que se pinta. `enLaEspera`: ya está en la lista, y todavía no empezó la cuenta regresiva. Ahí va el botón mientras la lista
 * está abierta. En cualquier otro momento, si el vestidor estaba abierto se cierra sin guardar: la sala ya no lo toma. `dibujado`: con qué
 * código está dibujado, o `null` donde nadie cambia de cara. Si no es el suyo, porque se lo dibujó antes de saber quién era o lo cambió en otra
 * pestaña, se lo dibuja de nuevo. Con la lista sellada, solo si la sala tiene otro.
 */
export function seguir(pagina: LoDeLaPagina, enLaEspera: boolean, cartel: HTMLElement | null, dibujado: string | null, otraCara: OtraCara): void {
  estado = pagina;
  ultima = [pagina, enLaEspera, cartel, null, otraCara];
  const este = mio(), m = enLaEspera && cartel ? este : null, sellada = cartel !== null && seSello(cartel);
  // La volvieron a abrir: lo que eligió se manda de nuevo.
  if (m && cartel && !yaCerro && !yaNoSeElige(cartel) && soltar(m)) deAlguien = "";
  const c = dibujado === null || sellada ? null : yo(), codigo = este && c && elSuyo(este, c);
  if (c && codigo !== null && codigo !== dibujado) {
    poner(c, codigo);
    // Con eso la página se vuelve a pintar, y pasa de nuevo por acá.
    return otraCara(codigo);
  }
  if (!m || !cartel || sellada) suyo?.cerrar();
  if (!m || !cartel) return;
  suyo ??= ropero({ quien: yo, mandar: (p) => mandar(mio() ?? m, p), alCambiar: (codigo) => ultima?.[4](codigo) });
  suyo.decir();
  if (cerro(cartel)) {
    yaCerro = false;
    // Lo tenía abierto: se cierra, y se le dice por qué.
    if (suyo.cerrar()) decirQueCerro(cartel, true);
    suyo.boton.remove();
  }
  const quien = deAca(m);
  if (quien !== deAlguien) {
    if (deAlguien) yaCerro = false;
    deAlguien = quien;
    sabeDe = "";
    void ponerseAlDia(m, () => quien === deAlguien, otraCara).then((supo) => {
      // Sin respuesta, se pregunta de nuevo con la próxima pantalla que se pinte, o apenas vuelva la señal.
      if (!supo && quien === deAlguien) deAlguien = "";
      colgar(cartel);
    });
  } else if (sabeDe === quien && fijo?.de !== quien && yaNoSeElige(cartel)) void comoQuedo(m);
  colgar(cartel);
}
addEventListener("online", otraVez);
document.addEventListener("visibilitychange", otraVez);

/** Lo manda. Si la lista ya había cerrado, en esta página va con el que la sala tiene, que es el que se ve en la pantalla grande. */
async function mandar(m: MiPersonajeEn, p: string): Promise<Llego> {
  const llego = await mandarPersonaje(m, p), esEsta = (): boolean => deAca(m) === deAlguien;
  if (llego === "listo" && esEsta()) enLaSala = p;
  if (llego !== "cerrada") return llego;
  const sabe = await miPersonaje(m);
  // Sin saber cuál tiene no se puede poner ese: se prueba de nuevo.
  if (!sabe) return "otra-vez";
  if (sabe === "no" || !esEsta()) return llego;
  enLaSala = sabe.p;
  // Con la lista sellada, o la cuenta regresiva a la vista, no aparece ningún aviso.
  const avisa = !!ultima?.[1] && !!ultima[2] && !seSello(ultima[2]), conElFoco = document.activeElement === suyo?.boton;
  if (avisa) yaCerro = true;
  if (fijar(m, sabe.p) && avisa && ultima?.[2]) decirQueCerro(ultima[2], conElFoco);
  suyo?.boton.remove();
  return llego;
}

let preguntando = false;
/** La lista cerró con la página abierta. Si lo último que eligió no había llegado, se le pregunta a la sala con cuál quedó. */
async function comoQuedo(m: MiPersonajeEn): Promise<void> {
  const quien = yo();
  if (!quien || preguntando) return;
  if (elSuyo(m, quien) === enLaSala) return void fijar(m, enLaSala);
  preguntando = true;
  const sabe = await miPersonaje(m);
  preguntando = false;
  // Sin respuesta, se pregunta de nuevo con la próxima pantalla que se pinte.
  if (!sabe || sabe === "no" || deAca(m) !== deAlguien) return;
  enLaSala = sabe.p;
  fijar(m, sabe.p);
}

/** Debajo de cuántos hay en la lista: es el lugar del botón, y el de lo que se dice cuando se va. */
function colocar(cartel: HTMLElement, que: HTMLElement): void {
  const contador = cartel.querySelector(".cmp-contador");
  if (contador) contador.after(que);
  else cartel.append(que);
}
/** En el lugar del botón, por qué ya no se puede elegir. */
function decirQueCerro(cartel: HTMLElement, conElFoco: boolean): void {
  const nota = document.createElement("p");
  nota.className = "vst-cerro";
  nota.setAttribute("role", "status");
  cartel.querySelector(".vst-cerro")?.remove();
  colocar(cartel, nota);
  nota.textContent = dice("yaCerro");
  if (!conElFoco) return;
  nota.tabIndex = -1;
  nota.focus({ preventScroll: true });
}

/** El nombre con que se anotó, como lo cifra su alta (`src/equipos/datos.ts`, que traería de más a esta página). */
async function nombreDe(clave: string, d: string): Promise<string | null> {
  try {
    const { n } = JSON.parse((await descifrarNombre(clave, d)) ?? "{}") as { n?: unknown };
    return (typeof n === "string" && n.trim()) || null;
  } catch {
    return null;
  }
}

/** El botón va mientras la lista está abierta, cuando ya se sabe de quién es y la sala dijo que lo sabe guardar. */
function colgar(cartel: HTMLElement): void {
  if (!suyo || yaCerro || !sabeDe || sabeDe !== deAlguien || !yo() || !cartel.isConnected || yaNoSeElige(cartel) || cartel.contains(suyo.boton)) return;
  colocar(cartel, suyo.boton);
}

/**
 * Una vez por persona: quien recargó recupera su nombre, quien entró desde otro celular recupera su personaje, y lo que eligió sin señal llega a
 * la sala. Con la lista ya cerrada no se manda nada, y va con el que la sala tiene. Devuelve si ya no hace falta preguntar más.
 */
async function ponerseAlDia(m: MiPersonajeEn, sigue: () => boolean, otraCara: OtraCara): Promise<boolean> {
  let sabe: Awaited<ReturnType<typeof miPersonaje>> = null;
  for (const ms of PREGUNTAS_MS) {
    if (ms) await new Promise((listo) => setTimeout(listo, ms));
    if (!sigue()) return true;
    if ((sabe = await miPersonaje(m))) break;
  }
  if (!sabe) return false;
  if (!sigue() || sabe === "no") return true;
  // Entró después en otro celular: acá se la dibuja con lo que eligió en ese, y el botón no va.
  if (!sabe.mira) sabeDe = deAlguien;
  enLaSala = sabe.p;
  estado.nombre ??= await nombreDe(m.clave, sabe.d);
  const quien = yo();
  if (!quien) return true;
  if (!ultima?.[1] || !ultima[2] || yaNoSeElige(ultima[2])) {
    fijar(m, sabe.p);
    return true;
  }
  if (sabe.mira) {
    if (elSuyo(m, quien) === sabe.p) return true;
    guardarEl(quien.address, sabe.p, true);
    poner(quien, sabe.p);
    otraCara(sabe.p);
    return true;
  }
  const elegido = codigoDeLaCuenta(quien.address);
  const suyoEs = elegido || volvioAlSuyo(quien.address);
  if (suyoEs && elegido !== sabe.p) suyo?.mandar(elegido);
  if (suyoEs || !sabe.p) return true;
  guardarEl(quien.address, sabe.p);
  poner(quien, sabe.p);
  otraCara(sabe.p);
  return true;
}
