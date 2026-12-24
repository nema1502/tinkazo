/**
 * El vestidor en `participar.html`: en la espera de quien ya está en la lista. Baja aparte, después de pintar (`src/campana/cara/cara.ts`), y si no
 * llega la página anda igual, sin el botón.
 *
 * El nombre lo sabe la página mientras está abierta. A quien recarga una campaña de personas se lo devuelve la sala, cifrado como lo mandó, y
 * se lee con la clave de su enlace.
 */
import { leerMemoria } from "../campana/memoria";
import { hayLlaveDelCelular, llaveDelCelular } from "../equipos/celular";
import { descifrarNombre } from "../sala/cifra";
import { servicioDeSala } from "../sala/cliente";
import { mandarPersonaje, miPersonaje, type MiInscripcion } from "../sala/personaje";
import { enEstaSala, ropero } from "./en-el-celular";
import type { DepsDelCelular } from "../campana/celular";
import type { Cuenta, Ropero } from "./puesto";
import { codigoDeLaCuenta, guardarEl, poner, volvioAlSuyo } from "./registro";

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
/** Quien recarga con la señal floja también recupera su botón: cuánto se espera antes de cada pregunta. */
const PREGUNTAS_MS: readonly number[] = [0, 5_000, 20_000];

/**
 * Con cada pantalla que se pinta. En la espera va el botón, y en cualquier otra, si el vestidor estaba abierto, se guarda y se cierra. `otraCara`:
 * su personaje cambió y hay que dibujarlo de nuevo.
 */
export function seguir(pagina: LoDeLaPagina, enLaEspera: boolean, cartel: HTMLElement | null, otraCara: () => void): void {
  estado = pagina;
  const m = enLaEspera && cartel ? mio() : null;
  if (!m) return suyo?.cerrar();
  suyo ??= ropero({ quien: yo, mandar: (p) => mandarPersonaje(mio() ?? m, p), alCambiar: otraCara });
  suyo.decir();
  const quien = enEstaSala(m.sala, m.llave);
  if (quien !== deAlguien) {
    deAlguien = quien;
    void ponerseAlDia(m, () => quien === deAlguien, otraCara).then(() => cartel && colgar(cartel));
  }
  if (cartel) colgar(cartel);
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

/** El botón va cuando ya se sabe de quién es, debajo de cuántos hay en la lista. */
function colgar(cartel: HTMLElement): void {
  if (!suyo || !yo() || !cartel.isConnected || cartel.contains(suyo.boton)) return;
  const contador = cartel.querySelector(".cmp-contador");
  if (contador) contador.after(suyo.boton);
  else cartel.append(suyo.boton);
}

/**
 * Una vez por persona, y solo si hace falta: quien recargó recupera su nombre, y lo que eligió sin señal llega a la sala. Quien recién se anota
 * y no eligió nada no pregunta.
 */
async function ponerseAlDia(m: MiPersonajeEn, sigue: () => boolean, otraCara: () => void): Promise<void> {
  const c = yo();
  if (c && !codigoDeLaCuenta(c.address) && !volvioAlSuyo(c.address)) return;
  let sabe: Awaited<ReturnType<typeof miPersonaje>> = null;
  for (const ms of PREGUNTAS_MS) {
    if (ms) await new Promise((listo) => setTimeout(listo, ms));
    if (!sigue()) return;
    if ((sabe = await miPersonaje(m))) break;
  }
  if (!sabe || !sigue()) return;
  estado.nombre ??= await nombreDe(m.clave, sabe.d);
  const quien = yo();
  if (!quien) return;
  const elegido = codigoDeLaCuenta(quien.address);
  const suyoEs = elegido || volvioAlSuyo(quien.address);
  if (suyoEs && elegido !== sabe.p) suyo?.mandar(elegido);
  if (suyoEs || !sabe.p) return;
  guardarEl(quien.address, sabe.p);
  poner(quien);
  otraCara();
}
