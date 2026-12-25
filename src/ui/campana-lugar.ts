/**
 * El lugar de un evento en su día, en el panel de quien organiza y antes de cobrar. Se baja recién con un evento por pagar y solo con
 * `VITE_PRECIO_EMPRESA`: sin ella el panel no lo pide.
 *
 * - Antes de mostrar el botón de pagar (y el de cargar) se aparta el lugar por unos minutos. Si ese día está lleno se dice ahí, con
 *   otros días para elegir de un toque. Al tocar Pagar, si lo apartado está por vencer, se vuelve a pedir antes de mandar nada.
 * - Cambiar el día no cambia el evento: el pago va atado al evento (`notaDeLaComision`), así que lo que ya entró sigue valiendo.
 * - Con la hora de cierre pasada y el evento sin abrir, lo mismo: se sigue un rato más o se elige otro día. Nunca se paga dos veces. Antes la
 *   sala dice que ese evento no se usó en otro aparato: mientras no conteste, no se ofrece nada. El que ya se activó abre a una sola hora:
 *   ese sigue solo ese mismo rato.
 *
 * No toca la página: dice qué mostrar (`PasoDeLugar`) y el panel lo dibuja.
 */
import { DIAS_PARA_CERRAR } from "../campana/reglas-de-activar";
import { MAXIMO_HASTA_EL_SORTEO_MS, fechaYHoraDe, instanteDe, sumarDias } from "../campana/crear/horas";
import { notaDeLaComision } from "../campana/comision";
import { fechaTexto, horaTexto } from "../campana/formato";
import type { MotivoSinLugar, ResultadoDeApartar } from "../sala/lugar";
import { type DepsDeComision, MARGEN_DE_LA_BUSQUEDA_S, claveDeLaMarca, claveDeLoPagado } from "./campana-comision";

const DIA_MS = 86_400_000;
/** Al tocar Pagar se vuelve a pedir el lugar si le queda menos que esto: lo que tarda en firmarse un pago. */
const MARGEN_AL_PAGAR_MS = 3 * 60_000;
/** Cuántos caminos se ofrecen: el primero, principal, y dos más. */
const DIAS_A_LA_VISTA = 3;
/** Con el cierre pasado, cuánto más se deja abierta la inscripción, al próximo múltiplo de cinco minutos. Cerca del límite, lo que quede. */
const UN_RATO_MAS_MS = 3_600_000;
/** Con menos que esto por delante ya no alcanza para abrir, que la gente se anote y cerrar. */
const LO_MENOS_PARA_ANOTARSE_MS = 10 * 60_000;
const CINCO_MINUTOS_MS = 5 * 60_000;

const TEXTOS = {
  es: {
    llenoT: "Ese día ya no queda lugar",
    llenoL: "Elegí otro día, a la misma hora. Hasta que lo elijas no se cobra nada.",
    sinDiasL: "Por ahora no queda ningún día. Probá de nuevo más tarde o escribinos a hola@tinkazo.app.",
    pasadoT: "Ese día ya pasó",
    pasadoL: "Elegí otro día y seguí con este evento. Si ya lo pagaste, no se paga de nuevo.",
    pasarlo: "Pasarlo al {dia}",
    horaT: "Esa hora ya pasó",
    horaL: "Seguí un rato más o elegí otro día. Si ya lo pagaste, no se paga de nuevo.",
    horaActivadoL: "Seguí un rato más con este evento. No se paga de nuevo.",
    seguir: "Seguir hasta las {hora}",
    activadoL: "Este evento ya se activó para ese día. Tu pago está a salvo. Escribinos a hola@tinkazo.app con el código {nota}.",
    sinVerL: "No pudimos ver si queda lugar. Por ahora no se cobra nada.",
    sesionL: "Tu sesión venció. Entrá y seguís donde estabas.",
    otraL: "Entrá con la cuenta con que empezaste este evento.",
    porAbrir: "Evento del {dia}, sin abrir. Si ya lo pagaste, no se paga de nuevo.",
    pagado: "Evento del {dia}, sin abrir. Ya está pagado.",
    usado: "Este evento ya se usó. Está en Tus campañas. Si nunca llegó a abrir, escribinos a hola@tinkazo.app.",
    otraHora: "Este evento ya se activó con otro horario. Está en Tus campañas.",
  },
  en: {
    llenoT: "That day is full",
    llenoL: "Pick another day, at the same time. Nothing is charged until you do.",
    sinDiasL: "There are no days left for now. Try again later or write to hola@tinkazo.app.",
    pasadoT: "That day has passed",
    pasadoL: "Pick another day and keep going with this event. If you already paid for it, you do not pay again.",
    pasarlo: "Move it to {dia}",
    horaT: "That time has passed",
    horaL: "Keep going a bit longer or pick another day. If you already paid for it, you do not pay again.",
    horaActivadoL: "Keep going a bit longer with this event. You do not pay again.",
    seguir: "Keep going until {hora}",
    activadoL: "This event was already activated for that day. Your payment is safe. Write to hola@tinkazo.app with the code {nota}.",
    sinVerL: "We could not check if there is room. Nothing is charged for now.",
    sesionL: "Your session expired. Sign in and pick up where you left off.",
    otraL: "Sign in with the account you started this event with.",
    porAbrir: "Event on {dia}, not open yet. If you already paid for it, you do not pay again.",
    pagado: "Event on {dia}, not open yet. Already paid for.",
    usado: "This event was already used. It is in Your campaigns. If it never opened, write to hola@tinkazo.app.",
    otraHora: "This event was already activated for another time. It is in Your campaigns.",
  },
} as const;
export const TEXTOS_DEL_LUGAR: Readonly<Record<"es" | "en", Readonly<Record<string, string>>>> = TEXTOS;

export interface HorasDelEvento {
  abreMs: number;
  cierraMs: number;
  zona: string;
}

/** Un instante, `dias` más adelante a la misma hora del reloj de esa zona (también si en el medio cambia el horario). */
function correr(ms: number, zona: string, dias: number): number {
  const { fecha, hora } = fechaYHoraDe(ms, zona);
  const aMano = instanteDe(sumarDias(fecha, dias), hora, zona);
  return aMano === null ? ms + dias * DIA_MS : aMano + (ms % 60_000);
}

/** El mismo evento, otro día: se corren sus horas y nada más. El `evento`, que identifica su pago, no cambia. */
export function correrElDia(borrador: Record<string, unknown>, zona: string, dias: number): Record<string, unknown> {
  const corrido = { ...borrador };
  for (const campo of ["abre_ms", "cierra_ms", "sorteo_ms", "recibir_hasta_ms"]) {
    const ms = corrido[campo];
    if (typeof ms === "number") corrido[campo] = correr(ms, zona, dias);
  }
  return corrido;
}

/**
 * El mismo evento, el mismo rato: el cierre pasa a dentro de una hora y el sorteo lo sigue. La hora de abrir no cambia, y ninguno de los dos
 * pasa de las doce horas después de abrir, que es lo que la sala deja correr sin que sea otro evento: en la última hora, el cierre es ese
 * límite. `null` si ni así entra.
 */
export function correrElCierre(borrador: Record<string, unknown>, ahora: number): Record<string, unknown> | null {
  const { abre_ms: abre, cierra_ms: cierra, sorteo_ms: sorteo, recibir_hasta_ms: recibir } = borrador;
  if (typeof abre !== "number" || typeof cierra !== "number" || typeof sorteo !== "number") return null;
  const tope = abre + MAXIMO_HASTA_EL_SORTEO_MS;
  const cerraria = Math.min(tope, Math.ceil((ahora + UN_RATO_MAS_MS) / CINCO_MINUTOS_MS) * CINCO_MINUTOS_MS);
  // Con el cierre todavía por delante, el que dice que pasó es el reloj de la sala: el de esta compu no sirve para contar una hora más.
  if (cierra > ahora || cerraria - ahora < LO_MENOS_PARA_ANOTARSE_MS) return null;
  const sortearia = Math.min(tope, cerraria + sorteo - cierra);
  return { ...borrador, cierra_ms: cerraria, sorteo_ms: sortearia, ...(typeof recibir === "number" ? { recibir_hasta_ms: recibir + sortearia - sorteo } : {}) };
}

/** Lo que dice en Tus campañas la fila de un evento que no llegó a abrir: qué día era y si ya está pagado. */
export function lineaSinAbrir(f: { abreMs: number; zona: string; pagado?: boolean }, idioma: "es" | "en"): string {
  return TEXTOS[idioma][f.pagado === true ? "pagado" : "porAbrir"].replace("{dia}", fechaTexto(f.abreMs, f.zona, idioma));
}

/** Los días a los que se puede pasar: con la apertura por delante y el cierre dentro de lo que la sala activa. */
export function diasQueSirven(c: HorasDelEvento, ahora: number, conLugar: readonly number[] | null = null): number[] {
  const dias: number[] = [];
  for (let n = 1; n <= 40 && dias.length < DIAS_A_LA_VISTA; n++) {
    if (conLugar !== null && !conLugar.includes(n)) continue;
    if (correr(c.abreMs, c.zona, n) > ahora && correr(c.cierraMs, c.zona, n) <= ahora + DIAS_PARA_CERRAR * DIA_MS) dias.push(n);
  }
  return dias;
}

/**
 * Si consta algún pago de este evento, aunque sea una parte: en lo que guarda esta compu (lo pagado, o un pago que salió) o en la red. `null`
 * si no se pudo ver. Lo mira el panel con un evento al que se le pasó el día: el que nadie pagó no se queda a la vista.
 */
export async function constaUnPago(
  deps: Pick<DepsDeComision, "comision" | "mirarRed">,
  de: { almacen: Pick<Storage, "getItem"> | null; cuenta: string | null; ahora: number },
  c: { evento: string; abreMs: number },
): Promise<boolean | null> {
  try {
    if (de.almacen?.getItem(claveDeLoPagado(c.evento)) || de.almacen?.getItem(claveDeLaMarca(c.evento))) return true;
  } catch {
    /* sin almacenamiento: se mira la red */
  }
  const cfg = deps.comision();
  if (cfg === null) return null;
  const desde = Math.floor(Math.min(c.abreMs, de.ahora) / 1000) - MARGEN_DE_LA_BUSQUEDA_S;
  const r = await deps.mirarRed({ cuenta: cfg.cuenta, nota: notaDeLaComision(c.evento), desde, origen: de.cuenta }, 1n);
  return r.tipo === "sin-consulta" ? null : r.suma > 0n;
}

export interface BotonDelLugar {
  texto: string;
  tocar: () => void;
}

/** Lo que el panel muestra en lugar del pago: un título, una línea, un botón principal y, si hay más días, los otros. */
export interface PasoDeLugar {
  titulo: string;
  linea: string;
  principal: BotonDelLugar & { apagado: boolean; entrar?: true };
  otros: BotonDelLugar[];
  /** Solo habla de si queda lugar (o de que no se pudo ver), y de nada de este evento. */
  soloLugar?: true;
}

export interface DepsDeLugar {
  apartar: (pedido: { texto: string; sesion: string }) => Promise<ResultadoDeApartar>;
  /** Si a ese evento se le puede elegir otro día (`puedeCambiarDeDia`). */
  puedeCambiarDeDia: (pedido: { evento: string; sesion: string }) => Promise<ResultadoDeApartar>;
  sesion: () => Promise<string | null>;
  /** `true` solo si la sesión terminó. Sin token y sin esto, todavía se está verificando: se prueba de nuevo, no se entra otra vez. */
  sesionPerdida: () => boolean;
  cuenta: () => string | null;
  ahora: () => number;
  idioma: () => "es" | "en";
  /** Los textos que el panel ya tiene (Un momento, Probar de nuevo, Entrar con Google). */
  tx: (clave: string) => string;
  entrar: () => void;
  armar: () => void;
  /** Un correo a Tinkazo por este evento, con su código. */
  escribir: () => void;
  /** Sigue con el mismo evento a otra hora. */
  seguirCon: (borrador: Record<string, unknown>) => void;
  alCambiar: () => void;
  /** La sala dice que este evento ya está pagado: el cobro no se ofrece. */
  yaPagado: () => void;
  /**
   * La sala dice que este evento ya se selló o tuvo su sala, o que se activó con otra hora de abrir (`conOtraHora`): el borrador es viejo y
   * se suelta. El que vale está en Tus campañas.
   */
  yaUsado: (conOtraHora: boolean) => void;
  /** Antes de cobrar, la sala dice que este evento ya se activó con otra hora de abrir: está pagado, y el panel tiene su pantalla. */
  otraHora: () => void;
}

export interface ControlDeLugar {
  /** Qué mostrar antes del pago de este evento, o `null` si su lugar ya está apartado. La primera vez, lo pide. */
  antesDelPago: (borrador: Record<string, unknown>, horas: HorasDelEvento) => PasoDeLugar | null;
  /** Al tocar Pagar, antes de mandar nada: `true` si el lugar es suyo y falta pagarlo. Si no, la pantalla pasa a decir por qué. */
  confirmar: (borrador: Record<string, unknown>) => Promise<boolean>;
  /** Con el cierre pasado: seguir un rato más o elegir otro día, cuando la sala dijo que se puede. La primera vez, se lo pregunta. */
  otroDia: (borrador: Record<string, unknown>, horas: HorasDelEvento) => PasoDeLugar;
  /** Entró, salió o terminó de volver una cuenta: el no de antes ya no vale, y el próximo dibujo pregunta de nuevo. */
  olvidar: () => void;
  /** Cambia cuando cambia lo que se muestra. */
  firma: () => string;
}

/** `suyo`: la sala dejó seguir, a pagar o a elegir otro día según lo que se le preguntó. */
type Estado = { tipo: "pidiendo" } | { tipo: "suyo"; hastaMs: number; pagado: boolean; activado: boolean } | { tipo: "no"; r: SinLugar };
/** Por qué no hay lugar, sin lo que se dice en otra pantalla: el evento ya usado y el activado con otra hora. */
type SinLugar = { motivo: Exclude<MotivoSinLugar, "evento-usado" | "otra-hora">; dias: number[] };

export function crearControlDeLugar(d: DepsDeLugar): ControlDeLugar {
  let de = "";
  let estado: Estado = { tipo: "pidiendo" };
  let enCurso: Promise<void> | null = null;

  const claveDe = (b: Record<string, unknown>): string => `${d.cuenta() ?? ""}|${JSON.stringify(b)}`;
  const poner = (e: Estado): void => {
    estado = e;
    d.alCambiar();
  };

  /** Le pregunta a la sala una vez por evento y cuenta. Lo que contesta tarde, con otro evento o con otra cuenta a la vista, no vale. */
  function preguntar(b: Record<string, unknown>, pregunta: (sesion: string, cuenta: string) => Promise<ResultadoDeApartar>): Promise<void> {
    const clave = claveDe(b);
    if (enCurso !== null && de === clave) return enCurso;
    de = clave;
    estado = { tipo: "pidiendo" };
    const pedido = (async (): Promise<void> => {
      // Se pide desde el dibujo del panel: nada de lo que sigue puede volver a dibujar antes de que ese termine.
      await Promise.resolve();
      const cuenta = d.cuenta();
      const sesion = cuenta === null ? null : await d.sesion().catch(() => null);
      const r: ResultadoDeApartar =
        cuenta === null || sesion === null || sesion === ""
          ? { ok: false, motivo: cuenta === null || d.sesionPerdida() ? "sesion" : "red", dias: [] }
          : await pregunta(sesion, cuenta).catch((): ResultadoDeApartar => ({ ok: false, motivo: "red", dias: [] }));
      if (de !== clave) return;
      enCurso = null;
      const conOtraHora = r.ok && r.activado !== undefined && r.activado !== b.abre;
      if (conOtraHora || (!r.ok && r.motivo === "evento-usado")) {
        de = "";
        return d.yaUsado(conOtraHora);
      }
      if (!r.ok && r.motivo === "otra-hora") {
        de = "";
        return d.otraHora();
      }
      const pagado = r.ok && r.pagado === true;
      if (pagado) d.yaPagado();
      poner(r.ok ? { tipo: "suyo", hastaMs: r.hastaMs, pagado, activado: r.activado !== undefined } : { tipo: "no", r: { motivo: r.motivo as SinLugar["motivo"], dias: r.dias } });
    })();
    enCurso = pedido;
    return pedido;
  }

  const pedir = (b: Record<string, unknown>): Promise<void> => preguntar(b, (sesion, organizadora) => d.apartar({ texto: JSON.stringify({ ...b, organizadora }), sesion }));
  const elDelPasado = (b: Record<string, unknown>): Record<string, unknown> => ({ usado: String(b.evento), abre: b.abre_ms });
  const preguntarPorElPasado = (b: Record<string, unknown>): Promise<void> => preguntar(elDelPasado(b), (sesion) => d.puedeCambiarDeDia({ evento: String(b.evento), sesion }));
  const esperando = (): PasoDeLugar => ({ titulo: d.tx("cpoCargando"), linea: "", principal: { texto: d.tx("cpoCargando"), tocar: () => undefined, apagado: true }, otros: [] });

  const textos = (): (typeof TEXTOS)["es" | "en"] => TEXTOS[d.idioma()];

  function botonesDeDias(b: Record<string, unknown>, horas: HorasDelEvento, dias: readonly number[]): BotonDelLugar[] {
    const idioma = d.idioma();
    return dias.map((n) => {
      const ms = correr(horas.abreMs, horas.zona, n);
      const semana = new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", { timeZone: horas.zona, weekday: "long" }).format(ms);
      const dia = `${semana}${idioma === "es" ? " " : ", "}${fechaTexto(ms, horas.zona, idioma)}`;
      return { texto: textos().pasarlo.replace("{dia}", dia), tocar: () => d.seguirCon(correrElDia(b, horas.zona, n)) };
    });
  }

  function elegirDia(titulo: string, linea: string, botones: BotonDelLugar[], siNoHay: BotonDelLugar): PasoDeLugar {
    const [primero, ...otros] = botones;
    return primero === undefined
      ? { titulo, linea: textos().sinDiasL, principal: { ...siNoHay, apagado: false }, otros: [] }
      : { titulo, linea, principal: { ...primero, apagado: false }, otros };
  }

  /** El que ya se activó no cambia de hora solo: se escribe, con el código que identifica su pago. */
  const aEscribir = (titulo: string, linea: string, b: Record<string, unknown>): PasoDeLugar => ({
    titulo,
    linea: linea.replace("{nota}", notaDeLaComision(String(b.evento))),
    principal: { texto: d.tx("cpoAcEscribir"), tocar: () => d.escribir(), apagado: false },
    otros: [],
  });

  function porQueNo(otraVez: () => Promise<void>, b: Record<string, unknown>, horas: HorasDelEvento, r: SinLugar): PasoDeLugar {
    const tx = d.tx;
    const deNuevo: BotonDelLugar = { texto: tx("cpoReintentar"), tocar: () => (void otraVez(), d.alCambiar()) };
    const entrar = { texto: tx("cpoCmEntrar"), tocar: () => d.entrar(), apagado: false, entrar: true as const };
    const armar = { texto: tx("cpoAcArmar"), tocar: () => d.armar(), apagado: false };
    switch (r.motivo) {
      case "sin-lugar": {
        // Un lugar apartado sin pagar se suelta en minutos: quien tiene el evento hoy no puede moverlo, y alcanza con probar de nuevo.
        const p = elegirDia(textos().llenoT, textos().llenoL, botonesDeDias(b, horas, diasQueSirven(horas, d.ahora(), r.dias)), deNuevo);
        return { ...p, soloLugar: true, otros: p.principal.texto === deNuevo.texto ? [] : [...p.otros, deNuevo] };
      }
      case "sesion":
        return { titulo: tx("cpoAcSesionT"), linea: textos().sesionL, principal: entrar, otros: [] };
      case "no-google":
        return { titulo: tx("cpoAcGoogleT"), linea: tx("cpoAcGoogleL"), principal: entrar, otros: [] };
      case "otra-cuenta":
        return { titulo: tx("cpoAcSesionT"), linea: textos().otraL, principal: entrar, otros: [] };
      case "evento-devuelto":
        return { titulo: tx("cpoAcDevueltoT"), linea: tx("cpoEventoDevueltoL"), principal: armar, otros: [] };
      case "forma":
        return { titulo: tx("cpoAcFormaT"), linea: tx("cpoAcFormaL"), principal: armar, otros: [] };
      case "limite":
        return { titulo: tx("cpoAcLimiteT"), linea: tx("cpoAcAntesL"), principal: { ...deNuevo, apagado: false }, otros: [], soloLugar: true };
      case "red":
        return { titulo: tx("cpoSinConexionT"), linea: textos().sinVerL, principal: { ...deNuevo, apagado: false }, otros: [], soloLugar: true };
    }
  }

  return {
    antesDelPago(b, horas) {
      if (de !== claveDe(b)) void pedir(b);
      if (estado.tipo === "no") return porQueNo(() => pedir(b), b, horas, estado.r);
      if (estado.tipo === "suyo" && !estado.pagado) return null;
      // La sala ya lo vio pagado y el cobro volvió a empezar de cero: se le dice otra vez, cuando termine este dibujo.
      if (estado.tipo === "suyo") void Promise.resolve().then(() => d.yaPagado());
      return esperando();
    },
    async confirmar(b) {
      if (de === claveDe(b) && estado.tipo === "suyo" && !estado.pagado && estado.hastaMs - d.ahora() > MARGEN_AL_PAGAR_MS) return true;
      await pedir(b);
      return de === claveDe(b) && estado.tipo === "suyo" && !estado.pagado;
    },
    otroDia(b, horas) {
      if (de !== claveDe(elDelPasado(b))) void preguntarPorElPasado(b);
      if (estado.tipo === "no") return porQueNo(() => preguntarPorElPasado(b), b, horas, estado.r);
      if (estado.tipo !== "suyo") return esperando();
      const t = textos();
      const tarde = correrElCierre(b, d.ahora());
      const seguir = tarde === null ? [] : [{ texto: t.seguir.replace("{hora}", horaTexto(Number(tarde.cierra_ms), horas.zona, d.idioma())), tocar: () => d.seguirCon(tarde) }];
      if (estado.activado && tarde === null) return aEscribir(t.pasadoT, t.activadoL, b);
      const dias = estado.activado ? [] : botonesDeDias(b, horas, diasQueSirven(horas, d.ahora())).slice(0, DIAS_A_LA_VISTA - seguir.length);
      const [titulo, linea] = tarde === null ? [t.pasadoT, t.pasadoL] : [t.horaT, estado.activado ? t.horaActivadoL : t.horaL];
      return elegirDia(titulo, linea, [...seguir, ...dias], { texto: d.tx("cpoAcArmar"), tocar: () => d.armar() });
    },
    olvidar() {
      if (estado.tipo === "no") de = "";
    },
    firma: () => `${de.length}|${JSON.stringify(estado)}`,
  };
}
