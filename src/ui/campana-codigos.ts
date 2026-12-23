/**
 * Los códigos de entrega en el panel de una campaña de personas, tapados. Con una sola compu en espejo con el proyector, el panel se
 * ve en la sala: por eso cada código sale tapado y se mira de a uno. Se tapa solo a los diez segundos, al abrir el de otra persona,
 * al cambiar de pestaña y cada vez que cambia lo que ocupa la pantalla (la pantalla completa o el show).
 *
 * Tapado, el código no está en la página: ni escrito y escondido, ni en un atributo.
 */

/** Cuánto queda a la vista un código. */
export const CODIGO_A_LA_VISTA_MS = 10_000;

export interface DepsDeLosCodigos {
  tx: (clave: string) => string;
  fmt: (clave: string, valores: Record<string, string>) => string;
  esperar: (f: () => void, ms: number) => () => void;
  /** Hay que dibujar de nuevo la lista: se abrió o se tapó un código. */
  alCambiar: () => void;
}

export interface CodigosTapados {
  /** Lo que va en la fila de una persona: el botón y, si está abierto, su código. */
  fila: (de: { cuenta: string; nombre: string; codigo: string }) => HTMLElement[];
  /** Tapa el que esté a la vista. No hace nada si no hay ninguno. */
  tapar: () => void;
  /** Rearma la lista con `armar` y le devuelve el foco al mismo botón que lo tenía: el de ver el código, o el de mandar el premio. */
  conElFoco: (lista: HTMLElement, armar: () => void) => void;
  detener: () => void;
}

export function crearCodigosTapados(deps: DepsDeLosCodigos): CodigosTapados {
  let abierto: string | null = null;
  let parar: (() => void) | null = null;

  function soltar(): boolean {
    parar?.();
    parar = null;
    const habia = abierto !== null;
    abierto = null;
    return habia;
  }

  function tapar(): void {
    if (soltar()) deps.alCambiar();
  }

  function tocar(cuenta: string): void {
    const otra = abierto !== cuenta;
    soltar();
    if (otra) {
      abierto = cuenta;
      parar = deps.esperar(tapar, CODIGO_A_LA_VISTA_MS);
    }
    deps.alCambiar();
  }

  // Cambió lo que se ve en la pantalla. `data-show` lo pone la herramienta en el cuerpo de la página mientras corre el show.
  document.addEventListener("visibilitychange", tapar);
  document.addEventListener("fullscreenchange", tapar);
  const elShow = new MutationObserver(tapar);
  elShow.observe(document.body, { attributes: true, attributeFilter: ["data-show"] });

  return {
    tapar,
    fila: ({ cuenta, nombre, codigo }) => {
      const aLaVista = abierto === cuenta;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ghost";
      b.dataset.codigoDe = cuenta;
      const rotulo = deps.tx(aLaVista ? "cpoTaparCodigo" : "cpoVerCodigo");
      b.textContent = rotulo;
      b.setAttribute("aria-label", `${rotulo}: ${nombre}`);
      b.addEventListener("click", () => tocar(cuenta));
      if (!aLaVista) return [b];
      const dicho = document.createElement("span");
      dicho.id = "cpo-codigo-abierto";
      dicho.className = "cpo-marca";
      dicho.textContent = deps.fmt("cpoCodigoDeEntrega", { codigo });
      // El foco vuelve a este botón al rearmar la fila, y con él el lector de pantalla dice el código.
      b.setAttribute("aria-describedby", dicho.id);
      return [dicho, b];
    },
    conElFoco: (lista, armar) => {
      const activo = document.activeElement;
      const tenia: Record<string, string | undefined> = activo instanceof HTMLElement && lista.contains(activo) ? { ...activo.dataset } : {};
      armar();
      for (const cual of ["codigoDe", "mandarDe", "elegirDe"]) {
        const de = tenia[cual];
        if (de === undefined) continue;
        [...lista.querySelectorAll<HTMLElement>("button")].find((x) => x.dataset[cual] === de)?.focus({ preventScroll: true });
      }
    },
    detener: () => {
      soltar();
      document.removeEventListener("visibilitychange", tapar);
      document.removeEventListener("fullscreenchange", tapar);
      elShow.disconnect();
    },
  };
}
