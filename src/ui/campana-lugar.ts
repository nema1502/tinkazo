/**
 * El lugar de un evento en su día, en el panel de quien organiza y antes de cobrar. Se baja recién con un evento por pagar y solo con
 * `VITE_PRECIO_EMPRESA`: sin ella el panel no lo pide.
 *
 * - Antes de mostrar el botón de pagar (y el de cargar) se aparta el lugar por unos minutos. Si ese día está lleno se dice ahí, con
 *   otros días para elegir de un toque. Al tocar Pagar, si lo apartado está por vencer, se vuelve a pedir antes de mandar nada.
 * - Cambiar el día no cambia el evento: el pago va atado al evento (`notaDeLaComision`), así que lo que ya entró sigue valiendo.
 * - Con el día pasado y el evento sin abrir, lo mismo: se elige otro y se sigue. Nunca se paga dos veces. Antes la sala dice que ese evento
 *   no se usó en otro aparato: mientras no conteste, no se ofrece ningún día.
 *
 * No toca la página: dice qué mostrar (`PasoDeLugar`) y el panel lo dibuja.
 */
import { DIAS_PARA_CERRAR } from "../campana/reglas-de-activar";
import { fechaYHoraDe, instanteDe, sumarDias } from "../campana/crear/horas";
import { notaDeLaComision } from "../campana/comision";
import { fechaTexto } from "../campana/formato";
import type { MotivoSinLugar, ResultadoDeApartar } from "../sala/lugar";
import { type DepsDeComision, MARGEN_DE_LA_BUSQUEDA_S, claveDeLaMarca, claveDeLoPagado } from "./campana-comision";

const DIA_MS = 86_400_000;
/** Al tocar Pagar se vuelve a pedir el lugar si le queda menos que esto: lo que tarda en firmarse un pago. */
const MARGEN_AL_PAGAR_MS = 3 * 60_000;
/** Cuántos días se ofrecen: el primero, principal, y dos más. */
const DIAS_A_LA_VISTA = 3;

const TEXTOS = {
  es: {
    llenoT: "Ese día ya no queda lugar",
    llenoL: "Elegí otro día, a la misma hora. Hasta que lo elijas no se cobra nada.",
    sinDiasL: "Por ahora no queda ningún día. Probá de nuevo más tarde o escribinos a hola@tinkazo.app.",
    pasadoT: "Ese día ya pasó",
    pasadoL: "Elegí otro día y seguí con este evento. Si ya lo pagaste, no se paga de nuevo.",
    pasarlo: "Pasarlo al {dia}",
    sinVerL: "No pudimos ver si queda lugar. Por ahora no se cobra nada.",
    sesionL: "Tu sesión venció. Entrá y seguís donde estabas.",
    otraL: "Entrá con la cuenta con que empezaste este evento.",
    porAbrir: "Evento del {dia}, sin abrir. Si ya lo pagaste, no se paga de nuevo.",
    pagado: "Evento del {dia}, sin abrir. Ya está pagado.",
    usado: "Este evento ya se usó. Está en Tus campañas. Si nunca llegó a abrir, escribinos a hola@tinkazo.app.",
  },
  en: {
    llenoT: "That day is full",
    llenoL: "Pick another day, at the same time. Nothing is charged until you do.",
    sinDiasL: "There are no days left for now. Try again later or write to hola@tinkazo.app.",
    pasadoT: "That day has passed",
    pasadoL: "Pick another day and keep going with this event. If you already paid for it, you do not pay again.",
    pasarlo: "Move it to {dia}",
    sinVerL: "We could not check if there is room. Nothing is charged for now.",
    sesionL: "Your session expired. Sign in and pick up where you left off.",
    otraL: "Sign in with the account you started this event with.",
    porAbrir: "Event on {dia}, not open yet. If you already paid for it, you do not pay again.",
    pagado: "Event on {dia}, not open yet. Already paid for.",
    usado: "This event was already used. It is in Your campaigns. If it never opened, write to hola@tinkazo.app.",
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
  pasarDeDia: (dias: number) => void;
  alCambiar: () => void;
  /** La sala dice que este evento ya está pagado: el cobro no se ofrece. */
  yaPagado: () => void;
  /** La sala dice que este evento ya se selló o tuvo su sala: el borrador es viejo y se suelta. */
  yaUsado: () => void;
}

export interface ControlDeLugar {
  /** Qué mostrar antes del pago de este evento, o `null` si su lugar ya está apartado. La primera vez, lo pide. */
  antesDelPago: (borrador: Record<string, unknown>, horas: HorasDelEvento) => PasoDeLugar | null;
  /** Al tocar Pagar, antes de mandar nada: `true` si el lugar es suyo y falta pagarlo. Si no, la pantalla pasa a decir por qué. */
  confirmar: (borrador: Record<string, unknown>) => Promise<boolean>;
  /** Con el día pasado: elegir otro, cuando la sala dijo que se puede. La primera vez, se lo pregunta. */
  otroDia: (evento: string, horas: HorasDelEvento) => PasoDeLugar;
  /** Entró, salió o terminó de volver una cuenta: el no de antes ya no vale, y el próximo dibujo pregunta de nuevo. */
  olvidar: () => void;
  /** Cambia cuando cambia lo que se muestra. */
  firma: () => string;
}

/** `suyo`: la sala dejó seguir, a pagar o a elegir otro día según lo que se le preguntó. */
type Estado = { tipo: "pidiendo" } | { tipo: "suyo"; hastaMs: number; pagado: boolean } | { tipo: "no"; r: SinLugar };
/** Por qué no hay lugar, sin el evento ya usado, que no se muestra: suelta el borrador. */
type SinLugar = { motivo: Exclude<MotivoSinLugar, "evento-usado">; dias: number[] };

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
      if (!r.ok && r.motivo === "evento-usado") {
        de = "";
        return d.yaUsado();
      }
      const pagado = r.ok && r.pagado === true;
      if (pagado) d.yaPagado();
      poner(r.ok ? { tipo: "suyo", hastaMs: r.hastaMs, pagado } : { tipo: "no", r: { motivo: r.motivo as SinLugar["motivo"], dias: r.dias } });
    })();
    enCurso = pedido;
    return pedido;
  }

  const pedir = (b: Record<string, unknown>): Promise<void> => preguntar(b, (sesion, organizadora) => d.apartar({ texto: JSON.stringify({ ...b, organizadora }), sesion }));
  const elDelPasado = (evento: string): Record<string, unknown> => ({ usado: evento });
  const preguntarPorElPasado = (evento: string): Promise<void> => preguntar(elDelPasado(evento), (sesion) => d.puedeCambiarDeDia({ evento, sesion }));
  const esperando = (): PasoDeLugar => ({ titulo: d.tx("cpoCargando"), linea: "", principal: { texto: d.tx("cpoCargando"), tocar: () => undefined, apagado: true }, otros: [] });

  const textos = (): (typeof TEXTOS)["es" | "en"] => TEXTOS[d.idioma()];

  function botonesDeDias(horas: HorasDelEvento, dias: readonly number[]): BotonDelLugar[] {
    const idioma = d.idioma();
    return dias.map((n) => {
      const ms = correr(horas.abreMs, horas.zona, n);
      const semana = new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", { timeZone: horas.zona, weekday: "long" }).format(ms);
      const dia = `${semana}${idioma === "es" ? " " : ", "}${fechaTexto(ms, horas.zona, idioma)}`;
      return { texto: textos().pasarlo.replace("{dia}", dia), tocar: () => d.pasarDeDia(n) };
    });
  }

  function elegirDia(titulo: string, linea: string, botones: BotonDelLugar[], siNoHay: BotonDelLugar): PasoDeLugar {
    const [primero, ...otros] = botones;
    return primero === undefined
      ? { titulo, linea: textos().sinDiasL, principal: { ...siNoHay, apagado: false }, otros: [] }
      : { titulo, linea, principal: { ...primero, apagado: false }, otros };
  }

  function porQueNo(otraVez: () => Promise<void>, horas: HorasDelEvento, r: SinLugar): PasoDeLugar {
    const tx = d.tx;
    const deNuevo: BotonDelLugar = { texto: tx("cpoReintentar"), tocar: () => (void otraVez(), d.alCambiar()) };
    const entrar = { texto: tx("cpoCmEntrar"), tocar: () => d.entrar(), apagado: false, entrar: true as const };
    const armar = { texto: tx("cpoAcArmar"), tocar: () => d.armar(), apagado: false };
    switch (r.motivo) {
      case "sin-lugar": {
        // Un lugar apartado sin pagar se suelta en minutos: quien tiene el evento hoy no puede moverlo, y alcanza con probar de nuevo.
        const p = elegirDia(textos().llenoT, textos().llenoL, botonesDeDias(horas, diasQueSirven(horas, d.ahora(), r.dias)), deNuevo);
        return p.principal.texto === deNuevo.texto ? p : { ...p, otros: [...p.otros, deNuevo] };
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
        return { titulo: tx("cpoAcLimiteT"), linea: tx("cpoAcAntesL"), principal: { ...deNuevo, apagado: false }, otros: [] };
      case "red":
        return { titulo: tx("cpoSinConexionT"), linea: textos().sinVerL, principal: { ...deNuevo, apagado: false }, otros: [] };
    }
  }

  return {
    antesDelPago(b, horas) {
      if (de !== claveDe(b)) void pedir(b);
      if (estado.tipo === "no") return porQueNo(() => pedir(b), horas, estado.r);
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
    otroDia(evento, horas) {
      if (de !== claveDe(elDelPasado(evento))) void preguntarPorElPasado(evento);
      if (estado.tipo === "no") return porQueNo(() => preguntarPorElPasado(evento), horas, estado.r);
      if (estado.tipo !== "suyo") return esperando();
      return elegirDia(textos().pasadoT, textos().pasadoL, botonesDeDias(horas, diasQueSirven(horas, d.ahora())), { texto: d.tx("cpoAcArmar"), tocar: () => d.armar() });
    },
    olvidar() {
      if (estado.tipo === "no") de = "";
    },
    firma: () => `${de.length}|${JSON.stringify(estado)}`,
  };
}
