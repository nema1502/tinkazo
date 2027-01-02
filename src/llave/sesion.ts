/**
 * La sesión propia del portero en este aparato (decisión 5 del diseño): `tk1.{carga}.{mac}`, de 30 días, que dan entrar,
 * crear y marcar perdida. Vive solo en el almacén de la pestaña (`sessionStorage`), nunca en `localStorage`: otra pestaña o el
 * navegador cerrado no la tienen, y para lo que la pide se vuelve a entrar con Google (F7). Una por red, con su vencimiento y
 * el resumen de la cuenta de Google que la abrió (`sujetoDelToken`, nunca el `sub` en claro). Lleva también de quién es
 * (`dueno.ts`): si en esta pestaña cierra sesión una persona y entra otra, la de la primera no le sirve a la segunda.
 *
 * Qué pide cada acción: el estado y el regalo, la sesión. Crear y marcar perdida, un token de Google fresco con su desafío.
 * Sellar y preguntar por un sello, nada más que la firma de la passkey: el sello no lee nada de esto, así que una sesión
 * vencida, cortada o que no está nunca lo frena. `estadoConSesion` es la consulta del estado con la sesión guardada: una
 * sesión que el portero ya no acepta se olvida y pide entrar, sin tocar nada del sello.
 */
import type { SesionDelPortero } from "./aparato";
import { esInstante, esSesion, type RespuestaEstado } from "./contrato-portero";
import { esDe, esMarca, marcaPara } from "./dueno";
import { claveDe, pestanaEnUso, type AlmacenLocal } from "./estado";
import type { ClientePortero, RespuestaDelPortero } from "./portero-llave";
import { NOMBRES_DE_RED, type NombreDeRed } from "./red-base";

/** Una sesión guardada: la del portero, hasta cuándo vale (su reloj, en milisegundos) y de qué cuenta de Google es. */
export interface SesionGuardada {
  sesion: string;
  vence: number;
  /** El resumen de la cuenta de Google que la abrió (`sujetoDelToken`), o null si no se supo. */
  sujeto: string | null;
  /** Quién estaba adentro del sitio al pedirla (`marcaPara` de `dueno.ts`). */
  dueno?: string;
}

/**
 * Lo que tiene que quedarle a una sesión para empezar algo con ella: una que vence en menos de un minuto se toma por vencida
 * (pedir el estado con ella daría `sesion` a la mitad de lo que se muestra).
 */
export const MARGEN_DE_LA_SESION_MS = 60_000;

const esSujeto = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);

/** Cuántas veces se cerró la sesión del sitio en esta página (`olvidarSesiones`). */
let cierres = 0;

/**
 * El número de cierre de ahora. Lo que va a guardar una sesión del portero (entrar, crear, marcar perdida) lo toma antes de
 * pedirla y la guarda con él: si en el medio se cerró la sesión del sitio, lo que llega tarde no se guarda.
 */
export const cierreDeAhora = (): number => cierres;

function escribir(almacen: AlmacenLocal | null, clave: string, valor: string | null): boolean {
  try {
    if (!almacen) return false;
    if (valor === null) almacen.removeItem(clave);
    else almacen.setItem(clave, valor);
    return true;
  } catch {
    // El almacén bloqueado o lleno (Safari privado, una cuota llena): sin sesión guardada, lo que la pide vuelve a entrar.
    return false;
  }
}

/** La sesión escrita para `red`, si tiene la forma entera, sin mirar si venció. */
function escrita(red: NombreDeRed, almacen: AlmacenLocal | null): SesionGuardada | null {
  let texto: string | null;
  try {
    texto = almacen?.getItem(claveDe(red, "sesion")) ?? null;
  } catch {
    return null;
  }
  if (!texto) return null;
  let o: unknown;
  try {
    o = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof o !== "object" || o === null || Array.isArray(o)) return null;
  const { sesion, vence, sujeto, dueno } = o as Record<string, unknown>;
  if (!esSesion(sesion) || !esInstante(vence) || !(sujeto === null || esSujeto(sujeto))) return null;
  return { sesion, vence, sujeto, ...(esMarca(dueno) ? { dueno } : {}) };
}

/**
 * Guarda la sesión de `red` en el almacén de la pestaña (por defecto `sessionStorage`), con la cuenta de Google que la abrió.
 * Reemplaza a la que hubiera. `desde` es el número de cierre de cuando empezó el pedido que la trajo (`cierreDeAhora`): si la
 * sesión del sitio se cerró después, no se guarda. `persona` es quien estaba adentro al empezar ese pedido. Dice si se guardó:
 * tampoco una sesión sin su forma, sin vencimiento o con el almacén bloqueado.
 */
export function guardarSesion(red: NombreDeRed, s: { sesion: string; vence: number }, sujeto: string | null, desde: number, pestana?: AlmacenLocal | null, persona?: string | null): boolean {
  if (desde !== cierres) return false;
  if (!esSesion(s.sesion) || !esInstante(s.vence)) return false;
  if (!(sujeto === null || esSujeto(sujeto))) return false;
  return escribir(pestanaEnUso(pestana), claveDe(red, "sesion"), JSON.stringify({ sesion: s.sesion, vence: s.vence, sujeto, dueno: marcaPara(persona) }));
}

/**
 * Guarda la sesión que trajo una respuesta del portero (crear, marcar perdida), si trajo una con su vencimiento. Así la
 * primera creación sigue preguntando el estado sin otra entrada con Google. `desde` es `cierreDeAhora()` tomado antes de
 * mandar ese pedido. Dice si guardó.
 */
export function recordarSesion(red: NombreDeRed, s: SesionDelPortero | null | undefined, sujeto: string | null, desde: number, pestana?: AlmacenLocal | null, persona?: string | null): boolean {
  if (!s || typeof s.vence !== "number") return false;
  return guardarSesion(red, { sesion: s.sesion, vence: s.vence }, sujeto, desde, pestana, persona);
}

/**
 * La sesión de `red` que sirve ahora, o null. La que vence en menos de un minuto (`MARGEN_DE_LA_SESION_MS`), la que no tiene
 * la forma y, si se pasa `sujeto`, la de otra cuenta de Google (o la que no dice de cuál es) se borran: quien usa la página
 * vuelve a entrar con la suya. Lo mismo con `persona` (la que está adentro) y la sesión de otra persona.
 */
export function sesionGuardada(red: NombreDeRed, ahora: number, sujeto?: string | null, pestana?: AlmacenLocal | null, persona?: string | null): SesionGuardada | null {
  const almacen = pestanaEnUso(pestana);
  const s = escrita(red, almacen);
  const deOtraCuenta = s !== null && ((sujeto !== undefined && (sujeto === null || s.sujeto !== sujeto)) || (persona !== undefined && !esDe(s.dueno, persona)));
  if (s === null || s.vence - MARGEN_DE_LA_SESION_MS <= ahora || deOtraCuenta) {
    olvidarSesion(red, almacen);
    return null;
  }
  return s;
}

/** Olvida la sesión de `red` en esta pestaña. */
export function olvidarSesion(red: NombreDeRed, pestana?: AlmacenLocal | null): void {
  escribir(pestanaEnUso(pestana), claveDe(red, "sesion"), null);
}

/**
 * Olvida la sesión de las dos redes en esta pestaña: al cerrar la sesión del sitio. Sube el número de cierre, así lo que estaba
 * en camino (una entrada con Google, una creación) no la vuelve a guardar al llegar.
 */
export function olvidarSesiones(pestana?: AlmacenLocal | null): void {
  cierres++;
  for (const red of NOMBRES_DE_RED) olvidarSesion(red, pestana);
}

/**
 * Lo que dice el estado de la persona (ruta 3) con la sesión guardada:
 * - `estado`: la respuesta, con la sesión con que se pidió;
 * - `entrar`: no hay sesión que sirva, o el portero dijo que venció o se cortó (y se olvidó): hace falta entrar con Google
 *   (F7). Solo para lo que pide la sesión: un sello nunca pasa por acá. `cortada`: el portero dijo que
 *   no se venció, la cortaron, y cuándo vencía esa sesión. El permiso por horas que se dio con ella no vuelve a servir hasta que la
 *   persona confirme otra vez;
 * - `sin-respuesta`: el portero no contestó algo del contrato. La sesión queda como estaba.
 */
export type EstadoConSesion = { tipo: "estado"; estado: RespuestaEstado; sesion: SesionGuardada } | { tipo: "entrar"; cortada?: number } | { tipo: "sin-respuesta" };

/** El portero no tomó la sesión porque se cortó desde otro aparato. Si se venció, o si el pedido no llevaba una suya, nadie cortó nada. */
export const laCortaron = (r: RespuestaDelPortero<"estado" | "sellar">): boolean => r.tipo === "error" && r.motivo === "sesion" && r.cuerpo.razon === "cortada";

export async function estadoConSesion(cliente: Pick<ClientePortero, "estado">, red: NombreDeRed, ahora: number, sujeto?: string | null, pestana?: AlmacenLocal | null, persona?: string | null): Promise<EstadoConSesion> {
  const s = sesionGuardada(red, ahora, sujeto, pestana, persona);
  if (!s) return { tipo: "entrar" };
  const r = await cliente.estado(s.sesion);
  if (r.tipo === "ok") return { tipo: "estado", estado: r.cuerpo, sesion: s };
  if (r.tipo === "error" && r.motivo === "sesion") {
    // Solo si sigue siendo la misma: mientras se preguntaba, esta pestaña pudo guardar una nueva (otra entrada con Google).
    if (escrita(red, pestanaEnUso(pestana))?.sesion === s.sesion) olvidarSesion(red, pestana);
    return { tipo: "entrar", ...(laCortaron(r) ? { cortada: s.vence } : {}) };
  }
  return { tipo: "sin-respuesta" };
}
