import type { ClaveDelMundo } from "./textos";

/**
 * Qué dice la tecla después de sellar (#773), y qué botón de la página toca. Pura: lee cómo está el sorteo y contesta. No hay un
 * solo camino nuevo: cada cosa la hace el botón de siempre, que sigue en la página con su id.
 */

/** Cómo está el sorteo con la lista cerrada. */
export interface Lectura {
  /** El resultado ya se vio. */
  revelado: boolean;
  /** Qué clase de sorteo es: con lo que sigue después de cada uno. Lo del stand lo dice él (`stand.ts`). */
  clase: "sorteo" | "turnos" | "amigo" | "ensayo" | "demo" | "stand";
  /** El botón de lanzar: lo que dice, si está apagado, y si dice lo de siempre o algo que hay que leer (Reintentar, Guardar). */
  lanzar: { texto: string; apagado: boolean; deSiempre: boolean };
  /** El show corre aparte: la persona volvió a la página con Atrás (`../show-aparte.ts`). */
  aparte?: boolean;
  /** El número todavía no nació. */
  falta: boolean;
  /** Se recargó la página y se está mirando si ya había salido. */
  reponiendo: boolean;
  /** La cuenta guardada todavía está volviendo: lo que se sortee se guarda con ella. */
  volviendo: boolean;
  /** El premio del show que viene, si queda alguno. Vacío si no tiene nombre. */
  sigue: string | null;
  /** Falta guardar el sorteo, y lo tiene que tocar la persona. */
  faltaGuardar: boolean;
  /** No se pudo guardar por la red: se guarda solo en cuanto se pueda, y se puede probar ya. */
  guardaSolo: boolean;
  /** Salió más de una persona, contando las de antes. */
  varios: boolean;
  /** Lo grabado no coincide con lo que se ve: hasta revisarlo no se muestra en grande ni se manda. */
  enDuda: boolean;
  /** A alguien le tocó un premio en dinero que todavía no se le pagó. */
  faltaPagar: boolean;
  /** La página pone Compartir primero, y Otro sorteo al lado: queda algo por hacer con este, o es el de una campaña (`vaPrimeroCompartir`, draw.ts). */
  compartirPrimero: boolean;
  /** Hay premios en dinero para mirar cómo va su pago: ya pagado, sin confirmar, o que no se pudo mirar. */
  conPagos: boolean;
  /** Quedan dos personas o más para otro sorteo. */
  alcanza: boolean;
  /** Ya hay un enlace para comprobar el resultado (`comprobanteDeAhora`, draw.ts). */
  conRecibo: boolean;
}

/** Los botones de la página que toca la tecla, por su id. `todos` abre la lista de quienes salieron, y `pagos`, los premios en dinero. */
export type Hace = "btn-volver-show" | "btn-espera" | "btn-draw" | "btn-again-sin" | "btn-again-nueva" | "ens-otro" | "ens-mio" | "stand-otra" | "btn-proof" | "demo" | "todos" | "pagos" | null;

export interface Toca {
  /** Una clave de los textos, o el texto tal cual si lo puso la página. */
  dice: { clave: ClaveDelMundo | (string & {}); premio?: string } | { texto: string };
  hace: Hace;
  /** Lo mismo que abre la tecla dicho entero, para el lector. */
  tambien?: ClaveDelMundo;
}

const di = (clave: ClaveDelMundo | (string & {}), hace: Hace, mas: { premio?: string; tambien?: ClaveDelMundo } = {}): Toca => ({
  dice: { clave, ...(mas.premio ? { premio: mas.premio } : {}) },
  hace,
  ...(mas.tambien ? { tambien: mas.tambien } : {}),
});

export function queToca(l: Lectura): Toca {
  if (l.reponiendo) return di("espMomento", null);
  if (l.aparte) return di("showVolver", "btn-volver-show");
  if (!l.revelado) {
    if (l.falta) return di("espMomento", "btn-espera", { tambien: "alViaje" });
    if (l.volviendo) return di("gateRetomando", null);
    if (l.lanzar.apagado) return { dice: { texto: l.lanzar.texto }, hace: null };
    // En un Amigo secreto no hay juego: se abre la lista con el enlace de cada quien.
    return l.lanzar.deSiempre ? di(l.clase === "amigo" ? "amigoHistEnlaces" : "verElJuego", "btn-draw") : { dice: { texto: l.lanzar.texto }, hace: "btn-draw" };
  }
  if (l.sigue !== null) return l.sigue ? di("elQueSigue", "btn-again-sin", { premio: l.sigue }) : di("otroMasSale", "btn-again-sin");
  if (l.clase === "demo") return di("ctaHero", "demo");
  if (l.clase === "ensayo") return di("ensFinCta", "ens-mio");
  if (l.clase === "amigo" && !l.enDuda) return di("mandarACada", "todos");
  if (l.faltaGuardar) return { dice: { texto: l.lanzar.texto }, hace: "btn-draw" };
  // Otro sorteo suelta este: con algo pendiente lo primero es eso, y con el de una campaña, Compartir.
  if (l.faltaPagar && !l.enDuda) return di("plBoton", "pagos");
  if (l.compartirPrimero && !l.enDuda) return di("shareProof", "btn-proof");
  return di("againSin", l.alcanza ? "btn-again-sin" : "btn-again-nueva");
}

/** Lo que va al lado de la tecla, siempre secundario: nunca repite lo que ella ya hace. */
export type AlLado = "pagar" | "verPagos" | "guardar" | "todos" | "mandar" | "comprobar" | "otro" | "otroJuego" | "salir" | "deNuevo";
export function queVaAlLado(l: Lectura): AlLado[] {
  if (!l.revelado || l.aparte) return [];
  // Del ejemplo se sale también después de verlo con otro juego: ahí ya no está la pantalla grande, que es la que ofrecía salir.
  if (l.clase === "demo" || l.clase === "ensayo") return ["otroJuego", ...(l.varios && l.sigue === null ? ["todos" as const] : []), ...(l.clase === "ensayo" ? ["salir" as const] : [])];
  const guardar: AlLado[] = l.faltaGuardar || l.guardaSolo ? ["guardar"] : [];
  if (l.clase === "amigo") return l.enDuda ? [] : ["otro", ...guardar];
  if (l.sigue !== null) return guardar;
  if (l.enDuda) return [];
  const { hace } = queToca(l), otro = hace === "btn-again-sin" || hace === "btn-again-nueva";
  return [
    ...(l.faltaPagar ? (hace === "pagos" ? [] : (["pagar"] as const)) : l.conPagos ? (["verPagos"] as const) : []),
    "todos",
    ...(hace === "btn-proof" ? [] : (["mandar"] as const)),
    ...(l.conRecibo ? (["comprobar"] as const) : []),
    ...(otro ? [] : (["otro"] as const)),
    ...(l.faltaGuardar ? [] : guardar),
    ...(l.clase === "turnos" ? (["deNuevo"] as const) : []),
  ];
}
