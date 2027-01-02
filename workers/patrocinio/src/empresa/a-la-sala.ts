/**
 * Lo que el portero le dice y le pregunta a la sala de las campañas, con el mismo secreto con que la sala le habla a él:
 *
 *   POST /v1/campana/como-quedo   {evento}          cómo está ese evento. Solo lectura
 *   POST /v1/campana/sello        {evento, sorteo}  el sello que entró en la red, para que la sala lo sepa aunque a quien organiza se
 *                                                   le haya cortado internet: el show sigue en su página al volver, o en otro aparato
 *                                                   suyo. `abierta`: esa lista se volvió a abrir y
 *                                                   puede cerrarse otra vez, se le vuelve a llevar
 *
 * Una respuesta que no se entiende vale lo mismo que ninguna: null. Nunca lanza.
 */
import { type ContenidoDelCorreo, PARRAFO, carta, escaparHtml, paginaHtml } from "../correo-bienvenida";
import type { Permisos } from "./permisos";

export interface ComoQuedo {
  /** `abierto`: una sala viva sin su sello, en cualquier fase. `no-sellado`: una que terminó sin sello. */
  quedo: "sellado" | "no-sellado" | "abierto" | "sin-sala";
  /** La huella de la lista que cerró la sala, solo con la lista cerrada. */
  lista?: string;
  premios?: number;
}
export type LoQueDijo = "sellada" | "ya" | "abierta" | "no-coincide" | "sin-sala";

/** Cuánto se espera a la sala antes de pagar un sello: el momento no espera a un servicio caído. */
export const ESPERA_PREGUNTA_MS = 2_000;
const ESPERA_SELLO_MS = 15_000;

interface Sala {
  sala: string;
  secreto: string;
  f: (url: string, init: RequestInit) => Promise<Response>;
}

async function pedir(s: Sala, ruta: string, cuerpo: Record<string, string>, tope: number): Promise<Record<string, unknown> | null> {
  try {
    const r = await s.f(`${s.sala}${ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-sala-secreto": s.secreto },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(tope),
    });
    if (r.status !== 200) return null;
    const x = (await r.json()) as unknown;
    return typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const QUEDO: readonly string[] = ["sellado", "no-sellado", "abierto", "sin-sala"];
const DIJO: readonly string[] = ["sellada", "ya", "abierta", "no-coincide", "sin-sala"];

export async function preguntarComoQuedo(s: Sala, evento: string): Promise<ComoQuedo | null> {
  const x = await pedir(s, "/v1/campana/como-quedo", { evento }, ESPERA_PREGUNTA_MS);
  if (!x || typeof x.quedo !== "string" || !QUEDO.includes(x.quedo)) return null;
  return {
    quedo: x.quedo as ComoQuedo["quedo"],
    ...(typeof x.lista === "string" ? { lista: x.lista } : {}),
    ...(typeof x.premios === "number" ? { premios: x.premios } : {}),
  };
}

export async function llevarElSello(s: Sala, evento: string, sorteo: string): Promise<LoQueDijo | null> {
  const x = await pedir(s, "/v1/campana/sello", { evento, sorteo }, ESPERA_SELLO_MS);
  return typeof x?.que === "string" && DIJO.includes(x.que) ? (x.que as LoQueDijo) : null;
}

/**
 * Lleva a la sala los sellos que entraron y todavía no sabe, todos a la vez: con la sala colgada esperan lo que uno solo. Devuelve cuándo hay que volver (ms), o null si no queda
 * ninguno. De uno que no coincide con lo que la sala cerró, o que entró sin que se sepa su número, se le avisa por correo a quien opera,
 * una sola vez.
 */
export async function llevarLosSellos(d: {
  permisos: Permisos;
  llevar: (evento: string, sorteo: string) => Promise<LoQueDijo | null>;
  reloj: () => number;
  avisar: ((evento: string, que: PorQueNoLoVe) => Promise<unknown>) | null;
  registrar: (evento: string, datos?: Record<string, string | number>) => void;
}): Promise<number | null> {
  for (const evento of d.permisos.anotarLosQueEntraron(d.reloj())) {
    d.registrar("empresa-sello", { resultado: "sin-numero" });
    await d.avisar?.(evento, "sin-numero").catch(() => undefined);
  }
  await Promise.all(
    d.permisos.porLlevar(d.reloj()).map(async (s) => {
      const dijo = await d.llevar(s.evento, s.numero);
      d.permisos.anotarLoQueDijo(s.evento, dijo, d.reloj());
      d.registrar("empresa-sello", { resultado: dijo ?? "sin-respuesta" });
      if (dijo === "no-coincide") await d.avisar?.(s.evento, "no-coincide").catch(() => undefined);
    }),
  );
  return d.permisos.proximo();
}

/** Por qué la gente de un evento ya sellado puede no ver el show. */
export type PorQueNoLoVe = "no-coincide" | "sin-numero";

/** El correo a quien opera: un evento de empresa quedó sellado, y su sala no lo sabe o no lo acepta. */
export function correoDeEmpresaSinShow(evento: string, que: PorQueNoLoVe): ContenidoDelCorreo {
  const conOtra = que === "no-coincide";
  const es = conOtra
    ? [`El sorteo de empresa ${evento} quedó sellado en la red con una lista que no es la que cerró su sala.`, "Su gente no va a ver el show. Hay que mirarlo y escribirle a quien organiza."]
    : [`El sorteo de empresa ${evento} quedó sellado en la red y no pudimos leer su número.`, "Si la página de quien organiza no le avisa a la sala, su gente no va a ver el show. Hay que mirarlo."];
  const en = conOtra
    ? [`The company draw ${evento} was sealed on the network with a list that does not match the one its room closed.`, "Its people will not see the show. Check it and write to the organizer."]
    : [`The company draw ${evento} was sealed on the network and we could not read its number.`, "If the organizer's page does not tell the room, its people will not see the show. Check it."];
  const asunto = conOtra ? "Un sorteo de empresa no coincide / A company draw does not match" : "Un sorteo de empresa sin su número / A company draw without its number";
  const parrafos = (lineas: string[]) => lineas.map((l) => `<p style="${PARRAFO}">${escaparHtml(l)}</p>`);
  return {
    asunto,
    texto: [...es, "", "------", "", ...en].join("\n"),
    html: paginaHtml("es", asunto, [carta("es", parrafos(es), false), carta("en", parrafos(en), true)]),
  };
}
