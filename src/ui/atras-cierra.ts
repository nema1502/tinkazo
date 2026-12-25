/**
 * El Atrás del teléfono cierra lo que está encima, en vez de irse de la página con lo que se estaba armando adentro. Al abrir se suma un
 * paso al historial, con lo mismo que ya decía el de abajo, y al cerrar de otra forma ese paso se gasta.
 *
 * Después de un Atrás que deja algo abierto, el paso que se gastó sigue adelante en el historial: se vuelve a él en vez de sumar otro.
 * Un paso sumado sin que la persona toque nada, Chrome lo saltea con su próximo Atrás, y se iría de la página con algo abierto.
 *
 * Puede haber más de uno en la misma página: el editor del logo se abre encima de otra ventana, que se cierra en ese mismo toque. Cada paso
 * lleva las marcas de los de abajo y la suya al final. Uno solo se gasta cuando es el de más arriba, y si quedó debajo de otro, al volver a él
 * con ese otro cerrado: mientras siga abierto, el suyo es el lugar desde donde el otro vuelve a su paso.
 */
export interface AtrasCierra {
  /** Se abrió: el próximo Atrás es suyo. */
  abrir(): void;
  /** Se cerró sin Atrás. */
  cerrar(): void;
  /** Con nada abierto: gasta el paso que quedó de antes de recargar la página. */
  limpiar(): void;
  /** Deja de mirar el historial. */
  soltar(): void;
}

/** Lo más que se espera a que el historial se mueva cuando se lo pide desde acá. Mientras se sella, un celular tarda más de un segundo. */
const VIAJE_MS = 4_000;

/** Los de esta página. El historial es uno: mientras uno espera su movimiento, los demás no lo tocan. */
interface Uno {
  marca: string;
  /** Sigue abierto y su paso quedó adelante: todavía va a volver a él. */
  delante(): boolean;
  /** Llegó el movimiento de otro: lo que quedó pendiente mientras tanto. */
  revisar(): void;
}
const todos = new Set<Uno>();
/** Cuál es el paso de ahora, donde el navegador lo dice. Cambiarle la dirección no lo cambia. */
const llaveDelPaso = (): string | null => (window as { navigation?: { currentEntry?: { key?: string } | null } }).navigation?.currentEntry?.key ?? null;
/** De quién es el movimiento que se espera, y el aviso del historial en el que lo pidió. */
let enViaje: { de: Uno; desde: Event | null } | null = null;
let avisoDeAhora: Event | null = null;

/**
 * `atras` cierra lo de más arriba y devuelve si todavía queda algo abierto: ahí el Atrás que sigue también es suyo.
 * `sinHuerfanos`: si se llega a un paso suyo con nada abierto (con Adelante, o volviendo de otra parte), ese paso no se queda.
 */
export function crearAtrasCierra(marca: string, atras: () => boolean, o: { sinHuerfanos?: boolean } = {}): AtrasCierra {
  let puesto = false, quiere = false;
  /** El movimiento que se pidió desde acá y todavía no llegó. */
  let viaje: "" | "gasta" | "vuelve" = "";
  /** El paso suyo quedó adelante de este, y desde entonces nadie tocó nada ni sumó otro. */
  let adelante: { estado: unknown; donde: string } | null = null;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  /**
   * La dirección del paso de abajo, y la de arriba por si cambió con esto abierto (el idioma). Vacía la de abajo: el paso es de antes de
   * recargar la página y no se sabe cuál era. Ahí Atrás se reconoce porque no suma ningún paso, y tocar un enlace sí.
   */
  let donde = "", aca = "";
  /** Las marcas de su paso y cómo reconocerlo, por si la página le cambia la dirección y se las lleva. */
  let marcas: Record<string, true> = {}, largo = 0, llave: string | null = null;
  /** El paso de ahora es suyo, o tiene el suyo debajo. */
  const suyo = (): boolean => typeof history.state === "object" && history.state !== null && marca in history.state;
  const yo: Uno = { marca, revisar, delante: () => puesto && quiere && !suyo() };
  const esElDeAbajo = (): boolean => (donde ? location.href === donde : history.length === largo);
  const anotar = (): void => {
    puesto = true;
    largo = history.length;
    llave = llaveDelPaso();
    marcas = Object.fromEntries(Object.keys(history.state as object).filter((k) => [...todos].some((u) => u.marca === k)).map((k) => [k, true] as const));
  };
  /** La página cambió la dirección sin sumar un paso (al entrar desde la portada pasa a la herramienta): sigue siendo el suyo, y se le devuelve la marca. */
  const reponer = (): void => {
    if (!puesto || enViaje || suyo()) return;
    // Puede ser el de abajo, con el aviso de su Atrás todavía en camino: a ese no se le pone nada.
    const ahora = llaveDelPaso();
    if (ahora === null ? !donde || history.length !== largo || location.href === donde : ahora !== llave) return;
    history.replaceState({ ...(typeof history.state === "object" ? history.state : null), ...marcas }, "");
  };
  /** Y es el de más arriba: ninguna marca de otro viene después. */
  const arriba = (): boolean => {
    if (!suyo()) return false;
    const claves = Object.keys(history.state as object), despues = claves.slice(claves.indexOf(marca) + 1);
    return ![...todos].some((u) => despues.includes(u.marca));
  };
  const losDemas = (): void => {
    for (const u of [...todos]) if (u !== yo) u.revisar();
  };
  const viajar = (cual: "gasta" | "vuelve"): void => {
    viaje = cual;
    enViaje = { de: yo, desde: avisoDeAhora };
    if (cual === "gasta") history.back();
    else history.forward();
    // Si no había a dónde ir, el aviso no llega nunca.
    reloj = setTimeout(llegar, VIAJE_MS, false);
  };
  /** El paso que está puesto es suyo, de antes de recargar. */
  const heredar = (): void => {
    donde = "";
    aca = location.href;
    anotar();
  };
  const poner = (): void => {
    if (puesto || enViaje) return;
    // El suyo ya está: la página se recargó con esto abierto, o se volvió con Adelante. Otro encima dejaría un Atrás que no cierra nada.
    if (suyo()) return heredar();
    const sigueAhi = adelante !== null && adelante.estado === history.state && adelante.donde === location.href;
    adelante = null;
    if (sigueAhi) return viajar("vuelve");
    try {
      // Al volver al de abajo la página no salta a donde estaba cuando se abrió esto: pudo ir a otra parte a propósito.
      history.scrollRestoration = "manual";
      history.pushState({ ...(typeof history.state === "object" ? history.state : null), [marca]: true }, "");
      history.scrollRestoration = "auto";
      donde = aca = location.href;
      anotar();
    } catch {
      /* sin historial, Atrás hace lo de siempre */
    }
  };
  /** Se llegó al de abajo, que queda con la dirección que se ve ahora. */
  const bajar = (): void => {
    if (location.href !== aca && esElDeAbajo()) history.replaceState(history.state, "", aca);
    donde = aca = location.href;
    if (history.scrollRestoration === "manual") history.scrollRestoration = "auto";
    adelante = { estado: history.state, donde: location.href };
  };
  /** Llegó el movimiento que se pidió, o (`si` en falso) ya no va a llegar. */
  function llegar(si: boolean): void {
    const era = viaje;
    viaje = "";
    enViaje = null;
    clearTimeout(reloj);
    if (era === "vuelve") {
      puesto = suyo();
      if (puesto) anotar();
    } else if (si && !suyo()) bajar();
    if (quiere) poner();
    else if (si && (era === "vuelve" || o.sinHuerfanos)) gastar();
    losDemas();
  }
  function gastar(): void {
    // El de arriba acaba de recibir su Atrás y puede seguir abierto: vuelve a su paso desde acá. Si se cierra, avisa.
    if (suyo() && [...todos].some((u) => u !== yo && u.delante())) return void (puesto = true);
    // Debajo del de otro, o con otro moviendo el historial, queda para cuando se vuelva a él. Si arriba ya hay otra página, no es el nuestro.
    puesto = suyo() && (!arriba() || (enViaje !== null && enViaje.de !== yo));
    if (!puesto && suyo() && !enViaje) viajar("gasta");
  }
  function revisar(): void {
    if (enViaje) return;
    if (quiere) poner();
    else if (puesto && suyo()) gastar();
  }
  const escucha = new AbortController(), { signal } = escucha;
  // Los que se anotaron después no se enteran: para ellos no cambió nada. En Chrome los de antes corren primero, aunque este sea de captura.
  window.addEventListener(
    "popstate",
    (e) => {
      avisoDeAhora = e;
      // Con el mismo aviso, el de abajo pudo pedir el suyo: este todavía es el Atrás de la persona.
      if (enViaje && enViaje.desde !== e) {
        if (enViaje.de !== yo) return;
        e.stopImmediatePropagation();
        return llegar(true);
      }
      if (suyo()) {
        // Volvió a un paso suyo. Los demás se enteran: abajo dice lo mismo que la parada de donde salió.
        if (quiere) anotar();
        else if (puesto || o.sinHuerfanos) gastar();
        return;
      }
      // Otra dirección: no fue Atrás, se tocó algo que lleva a otra parte de la página.
      const fueAtras = puesto && quiere && esElDeAbajo();
      puesto = false;
      adelante = null;
      if (!fueAtras) return;
      e.stopImmediatePropagation();
      bajar();
      quiere = atras();
      if (quiere) poner();
      losDemas();
    },
    { capture: true, signal },
  );
  // Con un toque de por medio, un paso nuevo ya cuenta: el de adelante no hace falta.
  for (const tipo of ["pointerdown", "keydown"]) window.addEventListener(tipo, (e) => void (e.isTrusted && (adelante = null)), { capture: true, passive: true, signal });
  todos.add(yo);
  return {
    abrir() {
      quiere = true;
      reponer();
      if (puesto && arriba()) aca = location.href;
      poner();
    },
    cerrar() {
      quiere = false;
      reponer();
      // La de abajo queda con la dirección que se ve ahora, también si cambió en el mismo momento en que esto se cerró.
      if (puesto && arriba()) aca = location.href;
      if (puesto) gastar();
    },
    limpiar() {
      if (quiere || !suyo()) return;
      heredar();
      gastar();
    },
    soltar() {
      clearTimeout(reloj);
      escucha.abort();
      todos.delete(yo);
      if (enViaje?.de === yo) enViaje = null;
    },
  };
}
