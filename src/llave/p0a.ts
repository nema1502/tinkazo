/**
 * P0a (decisión 18 del diseño): la persona confirma con su cuenta de Google que es ella, en un toque aparte, antes de preparar
 * este aparato para sellar. Aparece siempre antes de crear.
 *
 * Se pinta con las piezas del armazón de la cuenta (`src/ui/cuenta-lista.ts`, clases `cl-*`), en dos lugares: el contenido
 * (título, línea, la nota de por qué y el error) y la acción (el botón de Google y la línea de estado), que en el armazón va
 * en el pie, a la vista sin bajar. Una sola acción principal: el botón de Google. Cuando no se puede armar, su lugar lo toma
 * Probar de nuevo, si probar de nuevo sirve. Las salidas del armazón (Volver, Pasar a Prueba y Cerrar sesión) son del
 * armazón.
 *
 * Nunca pide la passkey ni llama a nada de la ceremonia: entrega un `TokenDeGoogle` (crear o marcar perdida) o la sesión
 * (entrar), y preparar el aparato es otro toque de la persona (`tokenParaElToque`).
 */
import { avisarError } from "../errores/aviso";
import { montarIngreso, type FallaConSalida, type FallaDelIngreso, type FaseDelIngreso, type IngresoMontado, type OpcionesDelIngreso } from "./ingreso";
import { textoDeLaLlave, type ClaveDeLaLlave } from "./textos";

/** El texto de cada falla. */
export const CLAVE_DE_LA_FALLA: Readonly<Record<FallaDelIngreso, ClaveDeLaLlave>> = {
  google: "llErrGoogle",
  "sin-cliente": "llErrApagado",
  servicio: "llErrServicio",
  espera: "llErrEspera",
  apagado: "llErrApagado",
  "otra-vez": "llErrOtraVez",
  cuenta: "llErrCuenta",
  "otra-persona": "llErrOtraPersona",
  bloqueada: "llErrBloqueada",
};

/** Dónde se pinta. */
export interface LugaresDeP0a {
  /** La cabeza (título y línea), la nota y el error. */
  contenido: HTMLElement;
  /** La acción (el botón de Google o Probar de nuevo) y la línea de estado. Sin él, van al final del contenido. */
  accion?: HTMLElement;
}

export interface OpcionesDeP0a extends Omit<OpcionesDelIngreso, "alFallar" | "alCambiar" | "alNoAbrir" | "textoDeEspera"> {
  /** La falla, además de pintarla: el armazón decide sus salidas (Volver, sellar como siempre). */
  alFallar?: (f: FallaConSalida) => void;
  alCambiar?: (fase: FaseDelIngreso) => void;
  /** Sin la cabeza: cuando el armazón ya pone el título y la línea (`llP0aTitulo`, `llP0aLinea`). */
  sinCabeza?: boolean;
}

export interface P0aMontada {
  /** El título, para llevarle el foco al abrir (con `tabindex="-1"`), o null sin cabeza. */
  readonly titulo: HTMLElement | null;
  /** Saca todo lo que pintó y corta el botón. */
  sacar(): void;
  /** Pinta los textos otra vez (otro idioma) y el botón de Google con el idioma y el tema de ahora. */
  repintar(): void;
  /**
   * Arma el botón de Google otra vez con otro desafío. Con el token entregado el botón se saca (un token por desafío): esto es
   * lo que usa Elegir otra cuenta.
   */
  reintentar(): void;
}

/** Las fallas en las que Probar de nuevo puede arreglar algo. */
const SE_PRUEBA_DE_NUEVO = new Set(["reintentar", "esperar"]);

export function montarP0a(lugares: LugaresDeP0a, o: OpcionesDeP0a): P0aMontada {
  const doc = lugares.contenido.ownerDocument;
  const tx = (clave: ClaveDeLaLlave): string => textoDeLaLlave(clave, o.idioma());
  const elemento = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase: string): HTMLElementTagNameMap[K] => {
    const el = doc.createElement(etiqueta);
    el.className = clase;
    return el;
  };

  const pintados: HTMLElement[] = [];
  let titulo: HTMLHeadingElement | null = null;
  let bajada: HTMLParagraphElement | null = null;
  if (!o.sinCabeza) {
    const cabeza = elemento("div", "cl-cabeza ll-cabeza");
    titulo = elemento("h2", "cl-titulo");
    titulo.tabIndex = -1;
    bajada = elemento("p", "cl-bajada");
    cabeza.append(titulo, bajada);
    pintados.push(cabeza);
  }
  const cuida = elemento("p", "cl-texto-caja ll-cuida");
  const error = elemento("div", "cl-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const errorTexto = elemento("p", "cl-error-texto");
  error.append(errorTexto);
  pintados.push(cuida, error);

  // La acción: el lugar del botón de Google (con su alto, para que nada salte cuando aparece), Probar de nuevo y el estado.
  const google = elemento("div", "ll-google");
  google.dataset.accion = "google";
  google.style.minHeight = "44px";
  const probar = elemento("button", "cl-principal");
  probar.type = "button";
  probar.dataset.accion = "probar-de-nuevo";
  probar.hidden = true;
  const estado = elemento("p", "cl-estado");
  estado.setAttribute("role", "status");
  estado.setAttribute("aria-live", "polite");
  const deLaAccion: HTMLElement[] = [google, probar, estado];

  lugares.contenido.append(...pintados);
  (lugares.accion ?? lugares.contenido).append(...deLaAccion);

  /** La falla que se ve, o null: con el idioma cambiado se vuelve a escribir. */
  let falla: FallaDelIngreso | null = null;
  /** Su razón, para quien opera (`data-razon` del error), o null. */
  let razon: string | null = null;
  /** La línea de estado que se ve, o null. */
  let lineaDeEstado: ClaveDeLaLlave | null = null;

  function pintarTextos(): void {
    if (titulo) titulo.textContent = tx("llP0aTitulo");
    if (bajada) bajada.textContent = tx("llP0aLinea");
    cuida.textContent = tx("llP0aCuida");
    probar.textContent = tx("llProbarDeNuevo");
    errorTexto.textContent = falla ? tx(CLAVE_DE_LA_FALLA[falla]) : "";
    error.hidden = falla === null;
    // La falla y la razón del portero quedan en el error para quien opera y para los auditores, sin palabras a la vista.
    if (falla) error.dataset.motivo = falla;
    else delete error.dataset.motivo;
    if (falla && razon) error.dataset.razon = razon;
    else delete error.dataset.razon;
    estado.textContent = lineaDeEstado ? tx(lineaDeEstado) : "";
  }

  function mostrarFalla(f: FallaConSalida): void {
    falla = f.motivo;
    razon = f.razon ?? null;
    lineaDeEstado = null;
    // Con el botón armado otra vez, la acción sigue siendo Google. Si no, Probar de nuevo, solo si sirve de algo.
    const conProbar = !f.rearmado && SE_PRUEBA_DE_NUEVO.has(f.salida);
    google.hidden = !f.rearmado;
    probar.hidden = !conProbar;
    pintarTextos();
    // Con su código si es nuestro. Lo de la persona (otra cuenta, mucho tiempo) no lleva.
    avisarError(CLAVE_DE_LA_FALLA[f.motivo], "entrar", undefined, errorTexto);
  }

  function decirDeGoogle(linea: "llP0aNoAbre" | null): void {
    falla = null;
    lineaDeEstado = linea;
    pintarTextos();
  }

  const ingreso: IngresoMontado = montarIngreso(google, {
    ...o,
    textoDeEspera: () => tx("llP0aEspera"),
    alCambiar: (fase) => {
      if (fase === "confirmando" || fase === "listo") {
        // La persona ya eligió su cuenta: lo que había fallado antes ya no vale.
        falla = null;
        lineaDeEstado = fase === "confirmando" ? "llP0aConfirmando" : "llP0aConfirmado";
        pintarTextos();
      }
      o.alCambiar?.(fase);
    },
    // Google no se abrió: se dice en la línea de estado, con su botón a la vista para tocarlo otra vez. Con ese toque, la línea se va.
    alNoAbrir: () => {
      decirDeGoogle("llP0aNoAbre");
      // Con poca altura la línea puede caer debajo de lo que se ve.
      estado.scrollIntoView?.({ block: "nearest" });
    },
    alTocar: () => {
      if (lineaDeEstado === "llP0aNoAbre") decirDeGoogle(null);
      o.alTocar?.();
    },
    alFallar: (f) => {
      mostrarFalla(f);
      o.alFallar?.(f);
    },
  });

  /** Desde cero, con otro desafío: sin el error, sin la línea de estado y con el lugar del botón a la vista. */
  function deNuevo(): void {
    falla = null;
    lineaDeEstado = null;
    probar.hidden = true;
    google.hidden = false;
    pintarTextos();
    ingreso.reintentar();
  }

  probar.addEventListener("click", deNuevo);

  pintarTextos();

  return {
    titulo,
    sacar: () => {
      ingreso.sacar();
      for (const el of [...pintados, ...deLaAccion]) el.remove();
    },
    repintar: () => {
      pintarTextos();
      ingreso.repintar();
    },
    reintentar: deNuevo,
  };
}
