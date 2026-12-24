/**
 * El vestidor en `participar.html`: en la espera de quien ya está en la lista. Baja aparte, después de pintar (`src/campana/cara/cara.ts`), y si no
 * llega la página anda igual, sin el botón.
 *
 * Se elige mientras la lista está abierta. Desde que se cierra la sala no toma ninguno más, y así el celular no muestra uno que en la pantalla
 * grande no va a estar: el botón se va, y lo que llegó tarde vuelve a ser lo que la sala tiene, y se dice.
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
import { codigoDeLaCuenta, guardarEl, poner, volvioAlSuyo } from "./registro";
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

/** Pone lo que eligió, si eligió. Se llama antes de dibujarlo: así no se lo ve cambiar de ropa. */
export function ponerse(pagina: LoDeLaPagina): void {
  estado = pagina;
  const c = yo();
  if (c) poner(c);
}

let suyo: Ropero | null = null, deAlguien = "";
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

/** Si la lista ya cerró. La página lo dice con ese texto, y no hace falta que le cuente nada más. */
const cerro = (cartel: HTMLElement): boolean => cartel.closest("#cmp-adentro")?.querySelector("#cmp-fase")?.textContent === texto("cpYaCerro");

/**
 * Con cada pantalla que se pinta. En la espera va el botón mientras la lista está abierta. En cualquier otro momento, si el vestidor estaba
 * abierto se cierra sin guardar: la sala ya no lo toma. `otraCara`: su personaje cambió y hay que dibujarlo de nuevo.
 */
export function seguir(pagina: LoDeLaPagina, enLaEspera: boolean, cartel: HTMLElement | null, otraCara: () => void): void {
  estado = pagina;
  ultima = [pagina, enLaEspera, cartel, otraCara];
  const m = enLaEspera && cartel ? mio() : null;
  if (!m || !cartel) return suyo?.cerrar(false);
  suyo ??= ropero({ quien: yo, mandar: (p) => mandar(mio() ?? m, p, otraCara), alCambiar: otraCara });
  suyo.decir();
  if (cerro(cartel)) {
    yaCerro = false;
    suyo.cerrar(false);
    suyo.boton.remove();
  }
  const quien = enEstaSala(m.sala, m.llave);
  if (quien !== deAlguien) {
    if (deAlguien) yaCerro = false;
    deAlguien = quien;
    void ponerseAlDia(m, () => quien === deAlguien, otraCara).then((supo) => {
      // Sin respuesta, se pregunta de nuevo con la próxima pantalla que se pinte, o apenas vuelva la señal.
      if (!supo && quien === deAlguien) deAlguien = "";
      colgar(cartel);
    });
  }
  colgar(cartel);
}
addEventListener("online", otraVez);
document.addEventListener("visibilitychange", otraVez);

/** Lo manda. Si la lista ya había cerrado, su personaje vuelve a ser el que la sala tiene, que es el que se ve en la pantalla grande. */
async function mandar(m: MiPersonajeEn, p: string, otraCara: () => void): Promise<Llego> {
  const llego = await mandarPersonaje(m, p);
  if (llego !== "cerrada") return llego;
  const sabe = await miPersonaje(m), quien = yo();
  // La página ya pasó a otra cosa: con el sorteo en marcha nadie cambia de cara.
  if (!sabe || !quien || !ultima?.[1]) return llego;
  yaCerro = true;
  if (sabe.p === p) {
    suyo?.boton.remove();
    return llego;
  }
  guardarEl(quien.address, sabe.p);
  poner(quien);
  otraCara();
  const conElFoco = document.activeElement === suyo?.boton, nota = document.createElement("p");
  nota.className = "vst-cerro";
  nota.setAttribute("role", "status");
  suyo?.boton.replaceWith(nota);
  nota.textContent = dice("yaCerro");
  if (conElFoco) {
    nota.tabIndex = -1;
    nota.focus({ preventScroll: true });
  }
  return llego;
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

/** El botón va mientras la lista está abierta, cuando ya se sabe de quién es, debajo de cuántos hay en la lista. */
function colgar(cartel: HTMLElement): void {
  if (!suyo || yaCerro || !yo() || !cartel.isConnected || cerro(cartel) || cartel.contains(suyo.boton)) return;
  const contador = cartel.querySelector(".cmp-contador");
  if (contador) contador.after(suyo.boton);
  else cartel.append(suyo.boton);
}

/**
 * Una vez por persona, y solo si hace falta: quien recargó recupera su nombre, y lo que eligió sin señal llega a la sala. Quien recién se anota
 * y no eligió nada no pregunta. Devuelve si ya no hace falta preguntar más.
 */
async function ponerseAlDia(m: MiPersonajeEn, sigue: () => boolean, otraCara: () => void): Promise<boolean> {
  const c = yo();
  if (c && !codigoDeLaCuenta(c.address) && !volvioAlSuyo(c.address)) return true;
  let sabe: Awaited<ReturnType<typeof miPersonaje>> = null;
  for (const ms of PREGUNTAS_MS) {
    if (ms) await new Promise((listo) => setTimeout(listo, ms));
    if (!sigue()) return true;
    if ((sabe = await miPersonaje(m))) break;
  }
  if (!sabe) return false;
  if (!sigue()) return true;
  estado.nombre ??= await nombreDe(m.clave, sabe.d);
  const quien = yo();
  if (!quien) return true;
  const elegido = codigoDeLaCuenta(quien.address);
  const suyoEs = elegido || volvioAlSuyo(quien.address);
  if (suyoEs && elegido !== sabe.p) suyo?.mandar(elegido);
  if (suyoEs || !sabe.p) return true;
  guardarEl(quien.address, sabe.p);
  poner(quien);
  otraCara();
  return true;
}
