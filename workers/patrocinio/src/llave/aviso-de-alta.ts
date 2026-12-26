/**
 * El correo al equipo cuando entra alguien nuevo (issue 861, interruptor `AVISO_DE_ALTA`): su nombre, su correo, la hora de Bolivia, si fue
 * un celular o una compu y cuántas personas van. Sale por el mismo camino que los demás correos del portero, a la misma dirección de donde
 * salen (`CORREO_DE`).
 *
 * Nunca hace esperar ni fallar al ingreso: anota cuántos van y manda sin esperar. La cuota diaria de correo es una sola, con los códigos para
 * entrar y los avisos a quien gana, que van antes que esto: por eso salen pocos, `AVISOS_POR_DIA` entre todos (UTC, como la cuota). Quien entra
 * después, o cuando el envío contesta que la cuota se acabó, va en uno solo al día siguiente, con cuántas fueron. Lo pide a la alarma del objeto
 * (`vuelta`). El conteo vive en los ajustes: son cifras, y sobrevive a un reinicio. El registro lleva solo cómo salió.
 */
import { type ContenidoDelCorreo, type Mensajero, PARRAFO, carta, escaparHtml, limpiarTexto, paginaHtml } from "../correo-bienvenida";
import { CUOTA_AGOTADA } from "../correo-envios";
import type { AltaNueva } from "./contactos";

/** Los correos de un día, con el resumen del anterior: lo más que esto le saca a la cuota que comparte. */
export const AVISOS_POR_DIA = 10;
const DIA_MS = 86_400_000, AJUSTE = "aviso_de_alta";

/** Lo de un día: cuántos avisos salieron, cuántas personas entraron sin el suyo, y desde cuándo. */
interface Dia {
  dia: number;
  van: number;
  mas: number;
  desde: number;
}

const diaDe = (ms: number): number => Math.floor(ms / DIA_MS);
/** Cuándo sale el resumen: cuando empieza el día siguiente. */
const cierre = (d: Dia): number => (d.dia + 1) * DIA_MS;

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

  private leer(): Dia | null {
    try {
      const o = JSON.parse(this.d.cupos.ajuste(AJUSTE) ?? "null") as Partial<Dia> | null;
      return o && [o.dia, o.van, o.mas, o.desde].every((n) => Number.isSafeInteger(n)) ? (o as Dia) : null;
    } catch {
      return null;
    }
  }

  /** Lo que va del día de `ahora`: uno que empieza, si lo anotado es de otro. */
  private deHoy(ahora: number): Dia {
    const d = this.leer();
    return d?.dia === diaDe(ahora) ? d : { dia: diaDe(ahora), van: 0, mas: 0, desde: ahora };
  }

  private guardar(d: Dia, ahora: number): void {
    this.d.cupos.fijarAjuste(AJUSTE, JSON.stringify(d), ahora);
  }

  /** Deja para el resumen a las que entraron desde `desde`, y pide su hora. */
  private paraDespues(h: Dia, cuantas: number, desde: number, ahora: number): void {
    const queda = { ...h, mas: h.mas + cuantas, desde: h.mas > 0 ? Math.min(h.desde, desde) : desde };
    this.guardar(queda, ahora);
    if (h.mas === 0) this.d.pedirAlarma(cierre(queda));
  }

  /** Nunca lanza. `cuantas` y `desde`: a quiénes cuenta ese correo, que si se acabó la cuota pasan al resumen de mañana. */
  private async mandar(contenido: ContenidoDelCorreo, que: "una" | "muchas", cuantas: number, desde: number, ahora: number): Promise<void> {
    const e = await Promise.resolve().then(() => this.d.mensajero.mandar(this.d.para, contenido)).catch(() => ({ ok: false as const, codigo: "error" }));
    this.d.registrar?.("aviso-de-alta", { que, resultado: e.ok ? "enviado" : e.codigo });
    if (e.ok || e.codigo !== CUOTA_AGOTADA) return;
    try {
      this.paraDespues({ ...this.deHoy(ahora), van: AVISOS_POR_DIA }, cuantas, desde, ahora);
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
      // Si la alarma no llegó, el resumen de antes sale ahora.
      if (this.leer()?.dia !== diaDe(ahora)) void this.vuelta(ahora);
      const h = this.deHoy(ahora);
      if (h.van >= AVISOS_POR_DIA) return this.paraDespues(h, 1, ahora, ahora);
      this.guardar({ ...h, van: h.van + 1 }, ahora);
      void this.mandar(correoDeAlta(a, ahora), "una", 1, ahora, ahora);
    } catch (e) {
      this.fallo(e);
    }
  }

  /**
   * La parte de la alarma: si el día terminó, el aviso de las que faltaron, si hubo. Si no terminó y hay algo que contar, vuelve a pedir su
   * hora: la alarma pudo sonar por otra cosa. Lo contado se borra antes de mandar y sin esperar nada, así nunca sale dos veces.
   */
  vuelta(ahora: number): Promise<void> {
    const h = this.leer(), nada = Promise.resolve();
    if (!h || h.mas === 0) return nada;
    if (h.dia === diaDe(ahora)) {
      this.d.pedirAlarma(cierre(h));
      return nada;
    }
    this.guardar({ dia: diaDe(ahora), van: 1, mas: 0, desde: ahora }, ahora);
    return this.mandar(correoDeMuchas(h.mas, h.desde), "muchas", h.mas, h.desde, ahora);
  }
}
