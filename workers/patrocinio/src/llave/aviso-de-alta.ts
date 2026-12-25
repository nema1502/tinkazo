/**
 * El correo al equipo cuando entra alguien nuevo (issue 861, interruptor `AVISO_DE_ALTA`): su nombre, su correo, la hora de Bolivia, si fue
 * un celular o una compu y cuántas personas van. Sale por el mismo camino que los demás correos del portero, a la misma dirección de donde
 * salen (`CORREO_DE`).
 *
 * Nunca hace esperar ni fallar al ingreso: anota cuántos van y manda sin esperar. Con más de `AVISOS_POR_HORA` en una hora deja de escribir
 * uno por uno y, cuando la hora termina, manda uno solo con cuántas personas más entraron. Lo pide a la alarma del objeto (`vuelta`). Los
 * conteos viven en los ajustes: son cifras, y sobreviven a un reinicio. El registro lleva solo cómo salió.
 *
 * La cuota diaria de correo es una sola, con los códigos para entrar y los avisos a quien gana, que van antes que esto: con
 * `AVISOS_POR_DIA` en el día (UTC, como la cuota), o apenas el envío contesta que se acabó, no sale otro hasta el día siguiente, y ese lleva
 * cuántas personas entraron mientras tanto.
 */
import { type ContenidoDelCorreo, type Mensajero, PARRAFO, carta, escaparHtml, limpiarTexto, paginaHtml } from "../correo-bienvenida";
import { CUOTA_AGOTADA } from "../correo-envios";
import type { AltaNueva } from "./contactos";

export const AVISOS_POR_HORA = 10;
export const AVISOS_POR_DIA = 30;
const HORA_MS = 3_600_000, DIA_MS = 24 * HORA_MS;
const AJUSTE = "aviso_de_alta_hora";

/** Lo de la hora en curso: desde cuándo, cuántos avisos salieron, cuántas personas entraron sin su aviso, y cuántos correos van en el día. */
interface Hora {
  desde: number;
  van: number;
  mas: number;
  dia: number;
  hoy: number;
}

const diaDe = (ms: number): number => Math.floor(ms / DIA_MS);
/** Cuándo sale el resumen: al terminar la hora o, con el día completo, cuando empieza el siguiente. */
const cierre = (h: Hora): number => (h.hoy < AVISOS_POR_DIA ? h.desde + HORA_MS : Math.max(h.desde + HORA_MS, (h.dia + 1) * DIA_MS));
/** Un reloj que volvió atrás no deja la hora abierta para siempre. */
const enCurso = (h: Hora, ahora: number): boolean => ahora >= h.desde && ahora < cierre(h);
/** Una hora que empieza, con lo que ya salió en su día. */
const horaNueva = (antes: Hora | null, ahora: number): Hora => ({ desde: ahora, van: 0, mas: 0, dia: diaDe(ahora), hoy: antes?.dia === diaDe(ahora) ? antes.hoy : 0 });

export interface DependenciasDelAviso {
  cupos: { ajuste(clave: string): string | undefined; fijarAjuste(clave: string, valor: string, ahora: number): void };
  mensajero: Mensajero;
  /** La dirección del equipo. */
  para: string;
  /** Pide la alarma para esa hora (ms), sin atrasar una que ya esté antes. */
  pedirAlarma: (ms: number) => void;
  registrar?: ((evento: string, datos?: Record<string, string | number>) => void) | undefined;
}

/** La hora como la lee el equipo, en Bolivia: 25 de diciembre de 2026, 14:05. */
function horaDeBolivia(ms: number, idioma: "es" | "en"): string {
  return new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/La_Paz" }).format(new Date(ms));
}

function armar(asuntos: readonly [es: string, en: string], es: readonly string[], en: readonly string[]): ContenidoDelCorreo {
  const asunto = asuntos.join(" / ");
  const parrafos = (lineas: readonly string[]): string[] => lineas.map((l) => `<p style="${PARRAFO}">${escaparHtml(l)}</p>`);
  return { asunto, texto: [...es, "", "------", "", ...en].join("\n"), html: paginaHtml("es", asunto, [carta("es", parrafos(es)), carta("en", parrafos(en), true)]) };
}

/** El asunto no lleva a la persona: se lee en la pantalla bloqueada de un teléfono. */
export function correoDeAlta(a: AltaNueva, cuando: number): ContenidoDelCorreo {
  const nombre = limpiarTexto(a.nombre, 120), correo = limpiarTexto(a.correo, 254);
  return armar(
    ["Entró alguien nuevo a Tinkazo", "Someone new joined Tinkazo"],
    [`Nombre: ${nombre || "no lo sabemos"}`, `Correo: ${correo}`, `Cuándo: ${horaDeBolivia(cuando, "es")}, hora de Bolivia`, `Desde: ${a.aparato === "celular" ? "un celular" : "una compu"}`, `Personas en la lista, con esta: ${a.van}`],
    [`Name: ${nombre || "we don't know it"}`, `Email: ${correo}`, `When: ${horaDeBolivia(cuando, "en")}, Bolivia time`, `From: ${a.aparato === "celular" ? "a phone" : "a computer"}`, `People on the list, including this one: ${a.van}`],
  );
}

export function correoDeMuchas(mas: number, desde: number): ContenidoDelCorreo {
  return armar(
    ["Entraron muchas personas nuevas a Tinkazo", "Many new people joined Tinkazo"],
    [`Personas nuevas que entraron además de las que ya te avisamos: ${mas}.`, `Entraron desde el ${horaDeBolivia(desde, "es")}, hora de Bolivia.`, "Están todas en la lista de contactos."],
    [`New people on top of the ones we already told you about: ${mas}.`, `They joined since ${horaDeBolivia(desde, "en")}, Bolivia time.`, "They are all in the contact list."],
  );
}

export class AvisoDeAlta {
  constructor(private readonly d: DependenciasDelAviso) {}

  private leer(): Hora | null {
    try {
      const o = JSON.parse(this.d.cupos.ajuste(AJUSTE) ?? "null") as Partial<Hora> | null;
      return o && [o.desde, o.van, o.mas, o.dia, o.hoy].every((n) => Number.isSafeInteger(n)) ? (o as Hora) : null;
    } catch {
      return null;
    }
  }

  private guardar(h: Hora, ahora: number): void {
    this.d.cupos.fijarAjuste(AJUSTE, JSON.stringify(h), ahora);
  }

  /** Nunca lanza. `cuantas`: a cuántas personas cuenta ese correo, que si se acabó la cuota pasan al resumen de mañana. */
  private async mandar(contenido: ContenidoDelCorreo, que: "una" | "muchas", cuantas: number, ahora: number): Promise<void> {
    const e = await Promise.resolve().then(() => this.d.mensajero.mandar(this.d.para, contenido)).catch(() => ({ ok: false as const, codigo: "error" }));
    this.d.registrar?.("aviso-de-alta", { que, resultado: e.ok ? "enviado" : e.codigo });
    if (e.ok || e.codigo !== CUOTA_AGOTADA) return;
    try {
      const h = this.leer() ?? horaNueva(null, ahora);
      const llena = { ...h, mas: h.mas + cuantas, dia: diaDe(ahora), hoy: AVISOS_POR_DIA };
      this.guardar(llena, ahora);
      this.d.pedirAlarma(cierre(llena));
    } catch (x) {
      this.fallo(x);
    }
  }

  private fallo(e: unknown): void {
    this.d.registrar?.("error-interno", { donde: "aviso-de-alta", error: e instanceof Error ? e.name : "desconocido" });
  }

  /** Entró alguien nuevo. Síncrono y nunca lanza. */
  entro(a: AltaNueva, ahora: number): void {
    try {
      const antes = this.leer();
      if (antes && !enCurso(antes, ahora)) void this.vuelta(ahora);
      const ya = this.leer(), h = ya && enCurso(ya, ahora) ? ya : horaNueva(ya, ahora);
      if (h.van < AVISOS_POR_HORA && h.hoy < AVISOS_POR_DIA) {
        this.guardar({ ...h, van: h.van + 1, hoy: h.hoy + 1 }, ahora);
        return void this.mandar(correoDeAlta(a, ahora), "una", 1, ahora);
      }
      this.guardar({ ...h, mas: h.mas + 1 }, ahora);
      if (h.mas === 0) this.d.pedirAlarma(cierre(h));
    } catch (e) {
      this.fallo(e);
    }
  }

  /**
   * La parte de la alarma: si la hora terminó, el aviso de las que faltaron, si hubo. Si no terminó y hay algo que contar, vuelve a pedir su
   * hora: la alarma pudo sonar por otra cosa. Lo contado se borra antes de mandar y sin esperar nada, así nunca sale dos veces.
   */
  vuelta(ahora: number): Promise<void> {
    const h = this.leer(), nada = Promise.resolve();
    if (!h || h.mas === 0) return nada;
    if (enCurso(h, ahora)) {
      this.d.pedirAlarma(cierre(h));
      return nada;
    }
    const nueva = horaNueva(h, ahora);
    this.guardar({ ...nueva, hoy: nueva.hoy + 1 }, ahora);
    return this.mandar(correoDeMuchas(h.mas, h.desde), "muchas", h.mas, ahora);
  }
}
