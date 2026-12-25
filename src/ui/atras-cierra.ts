/**
 * El Atrás del teléfono cierra lo que está encima, en vez de irse de la página con lo que se estaba armando adentro. Al abrir se suma un
 * paso al historial, con lo mismo que ya decía el de abajo, y al cerrar de otra forma ese paso se gasta.
 */
export interface AtrasCierra {
  /** Se abrió: el próximo Atrás es suyo. */
  abrir(): void;
  /** Se cerró sin Atrás. */
  cerrar(): void;
}

/** `atras` cierra lo de más arriba y devuelve si todavía queda algo abierto: ahí el Atrás que sigue también es suyo. */
export function crearAtrasCierra(marca: string, atras: () => boolean): AtrasCierra {
  let puesto = false, gastando = false, quiere = false;
  const arriba = (): boolean => typeof history.state === "object" && history.state !== null && marca in history.state;
  const poner = (): void => {
    if (puesto || gastando) return;
    // El suyo ya está arriba: la página se recargó con esto abierto, o se volvió con Adelante. Otro encima dejaría un Atrás que no cierra nada.
    if (arriba()) return void (puesto = true);
    try {
      history.pushState({ ...(typeof history.state === "object" ? history.state : null), [marca]: true }, "");
      puesto = true;
    } catch {
      /* sin historial, Atrás hace lo de siempre */
    }
  };
  // Va antes que los demás que miran el historial: para ellos no cambió nada.
  window.addEventListener(
    "popstate",
    (e) => {
      if (gastando) {
        gastando = false;
        e.stopImmediatePropagation();
        // Se volvió a abrir mientras el paso anterior se gastaba.
        if (quiere) poner();
        return;
      }
      if (!puesto || arriba()) return;
      puesto = false;
      e.stopImmediatePropagation();
      quiere = atras();
      if (quiere) poner();
    },
    true,
  );
  return {
    abrir() {
      quiere = true;
      poner();
    },
    cerrar() {
      quiere = false;
      if (!puesto) return;
      puesto = false;
      // Si arriba ya hay otra página del historial, ese paso no es el nuestro.
      if (!arriba()) return;
      gastando = true;
      history.back();
    },
  };
}
