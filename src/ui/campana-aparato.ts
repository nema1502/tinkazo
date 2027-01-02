/**
 * En el panel de una empresa que organiza con su cuenta de Tinkazo: que este aparato pueda cerrar la lista con la huella, dicho con tiempo y
 * no con la gente esperando, y el código para seguir en otro. Con el aparato ya preparado no dice nada.
 *
 * Nunca se ofrece la cuenta del proveedor: esta persona entró con la nuestra, y con aquella no puede cerrar esta lista. En el momento del
 * sorteo no aparece nada de esto (`prepararAManoPara` no lo ofrece, y el panel no lo dibuja con la lista trabada).
 */
import { TEXTOS_CON_SU_CUENTA } from "../campana/textos-con-su-cuenta";
import { anotarDelMomento, hacerDeLaTecla } from "../ingreso/tecla";
import { type Aparato, aparatoYaMirado, revisarAparato, olvidarElAparato } from "../llave/dispositivo";
import { prepararAManoPara } from "../ingreso/vuelta-de-la-llave";
import type { Lang } from "../idioma";

export interface DepsDelAparato {
  red: () => string;
  persona: () => string | null;
  idioma: () => Lang;
  /** La dirección para seguir en otro aparato, o null si no hay nada que seguir todavía. */
  direccion: () => string | null;
  qr: (img: HTMLImageElement, texto: string, ancho: number) => Promise<boolean>;
  esperar: (f: () => void, ms: number) => () => void;
  alCambiar: () => void;
  /** Lo que se sabe del aparato de verdad: las pruebas ponen el suyo. */
  aparato?: {
    /** Si falta prepararlo y se puede. Con la lectura de la persona sin contestar, no: pudo prepararlo con una cuenta de antes. */
    porPreparar: (red: string, persona: string) => boolean;
    mirado: () => Aparato | null;
    mirar: () => Promise<Aparato>;
    mirarDeNuevo: () => Promise<Aparato>;
    preparar: () => void;
    abrirAfuera: () => void;
  };
}

/** Cuánto queda el código a la vista: el panel puede estar en una pantalla que mira todo el local. */
export const CODIGO_A_LA_VISTA_MS = 2 * 60_000;
const LADO_DEL_CODIGO = 220;

const deVerdad: NonNullable<DepsDelAparato["aparato"]> = {
  porPreparar: (red, persona) => prepararAManoPara(red, persona) !== null,
  mirado: aparatoYaMirado,
  mirar: () => revisarAparato(),
  mirarDeNuevo: async () => {
    olvidarElAparato();
    const a = await revisarAparato();
    anotarDelMomento({ aparato: a.enApp ? "app" : a.puedeSellar ? "sirve" : "sin-bloqueo" });
    // La tecla de sellar y la llave guardan lo que miraron: se enteran también.
    await import("./llave-sello").then((m) => m.elAparatoCambio(a));
    return a;
  },
  preparar: () => hacerDeLaTecla("preparar-empresa"),
  abrirAfuera: () => hacerDeLaTecla("abrir-navegador"),
};

export type FaltaDelAparato = "preparar" | "sin-bloqueo" | "app";

export interface ControlDelAparato {
  /** Lo que le falta a este aparato para cerrar la lista, o null si está listo o todavía no se sabe. */
  falta: () => FaltaDelAparato | null;
  /**
   * La línea y sus botones. Vacío si no hay nada que decir. `pie`: el botón del pie del panel, para ponerlo al lado del de prepararlo en un
   * celular. `laTeclaPrepara`: con la lista cerrada la tecla grande ya lo prepara, y acá no se repite.
   */
  bloque: (o?: { pie?: HTMLElement; laTeclaPrepara?: boolean }) => HTMLElement[];
  /** Si hay algo que seguir en otro aparato. */
  hayQueSeguir: () => boolean;
  /** Pone el código a la vista, por un rato. */
  mostrarElCodigo: () => void;
  /** El botón de seguir en otro aparato, para la pregunta de dejar la campaña. Null si no hay nada que seguir. */
  seguirEnOtro: () => HTMLElement | null;
  /** Lo que cambia lo que se dibuja. */
  firma: () => string;
  detener: () => void;
}

export function crearControlDelAparato(d: DepsDelAparato): ControlDelAparato {
  const ap = d.aparato ?? deVerdad;
  const tx = (clave: keyof (typeof TEXTOS_CON_SU_CUENTA)["es"]): string => TEXTOS_CON_SU_CUENTA[d.idioma()][clave];
  let mirando = false;
  /** Tocó Ya la puse y el aparato sigue sin clave: se dice, para que el botón nunca parezca roto. */
  let sigueSinClave = false;
  let esconder: (() => void) | null = null;

  const mirar = (como: () => Promise<Aparato>): void => {
    if (mirando) return;
    mirando = true;
    void como()
      .catch(() => null)
      .then(() => {
        mirando = false;
        d.alCambiar();
      });
  };
  const yaLaPuso = (): void => {
    if (mirando) return;
    sigueSinClave = false;
    mirar(() =>
      ap.mirarDeNuevo().then((a) => {
        sigueSinClave = !a.enApp && !a.puedeSellar;
        return a;
      }),
    );
    d.alCambiar();
  };

  function falta(): FaltaDelAparato | null {
    const persona = d.persona();
    if (persona === null) return null;
    const a = ap.mirado();
    if (a === null) {
      mirar(ap.mirar);
      return null;
    }
    if (a.enApp) return "app";
    if (!a.puedeSellar) return "sin-bloqueo";
    return ap.porPreparar(d.red(), persona) ? "preparar" : null;
  }

  /** `cual`: cómo se lo reconoce al volver a dibujar, para devolverle el foco. La línea lo describe: así un lector de pantalla dice las dos. */
  function boton(cual: "preparar" | "ya-la-puse" | "afuera" | "codigo", texto: string, tocar: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ghost";
    b.dataset.aparato = cual;
    b.setAttribute("aria-describedby", "cpo-preparar");
    b.textContent = texto;
    b.addEventListener("click", tocar);
    return b;
  }

  function parrafo(...partes: string[]): HTMLElement {
    const p = document.createElement("p");
    p.id = "cpo-preparar";
    p.className = "cpo-salio cpo-aparato";
    p.setAttribute("role", "status");
    partes.forEach((texto, i) => {
      const e = document.createElement(i === 0 && partes.length > 1 ? "strong" : "span");
      e.textContent = texto;
      p.append(...(i > 0 ? [document.createElement("br")] : []), e);
    });
    return p;
  }

  const esCompu = (): boolean => ap.mirado()?.tipo === "compu";
  const mostrarElCodigo = (): void => {
    esconder?.();
    const parar = d.esperar(() => {
      esconder = null;
      d.alCambiar();
    }, CODIGO_A_LA_VISTA_MS);
    esconder = parar;
    d.alCambiar();
  };

  /** El código, a la vista recién al tocarlo. */
  function elCodigo(): HTMLElement[] {
    const direccion = d.direccion();
    if (esconder === null || direccion === null) return [];
    const caja = document.createElement("div");
    caja.className = "cpo-seguir";
    // Al aparecer recibe el foco: el botón que lo pidió ya no está. Al irse lo devuelve (`campana-sala.ts`).
    caja.dataset.aparato = "caja";
    caja.tabIndex = -1;
    caja.setAttribute("role", "group");
    caja.setAttribute("aria-label", tx("escanea"));
    const img = document.createElement("img");
    img.alt = tx("codigoAlt");
    img.width = LADO_DEL_CODIGO;
    img.height = LADO_DEL_CODIGO;
    const p = document.createElement("p");
    p.textContent = tx("escanea");
    caja.append(img, p);
    void d.qr(img, direccion, LADO_DEL_CODIGO);
    return [caja];
  }

  /** Lo de este aparato y, al lado y en el mismo renglón, seguir en otro: lo que escanea la gente queda a la vista. */
  function enUnRenglon(suyo: HTMLElement): HTMLElement {
    const caja = document.createElement("div");
    caja.className = "cpo-dos";
    caja.append(suyo, ...(d.direccion() === null || esconder !== null ? [] : [deSeguir()]));
    return caja;
  }
  const deSeguir = (): HTMLButtonElement => boton("codigo", tx(esCompu() ? "seguirCelular" : "seguirOtroCelular"), mostrarElCodigo);

  return {
    falta,
    hayQueSeguir: () => d.persona() !== null && d.direccion() !== null,
    mostrarElCodigo,
    bloque({ pie, laTeclaPrepara } = {}) {
      const que = falta();
      const codigo = elCodigo();
      if (que === null) return codigo;
      if (que === "app") return [parrafo(tx("enApp")), boton("afuera", tx("abrirEnNavegador"), ap.abrirAfuera), ...codigo];
      if (que === "preparar") {
        if (laTeclaPrepara) return codigo;
        const preparar = boton("preparar", tx(esCompu() ? "prepararCompu" : "prepararCelular"), ap.preparar);
        // En la compu de otra persona, prepararla dejaría ahí la llave de la empresa: seguir en el suyo está al lado, y el código de la gente va
        // en otra columna. En el celular va el pie del panel, que ya lleva a seguir en otro, y no suma un renglón.
        if (esCompu() || !pie) return [parrafo(tx("prepararL")), enUnRenglon(preparar), ...codigo];
        const dos = document.createElement("div");
        dos.className = "cpo-dos";
        dos.append(preparar, pie);
        return [parrafo(tx("prepararL")), dos, ...codigo];
      }
      if (esCompu()) return [parrafo(tx("compuNoPuede")), ...(d.direccion() === null || esconder !== null ? [] : [deSeguir()]), ...codigo];
      return [parrafo(tx("celularSinClave"), tx(sigueSinClave ? "sinClaveTodavia" : "celularSinClaveL")), enUnRenglon(boton("ya-la-puse", tx("yaLaPuse"), yaLaPuso)), ...codigo];
    },
    seguirEnOtro() {
      if (d.persona() === null || d.direccion() === null) return null;
      const caja = elCodigo()[0];
      return caja ?? deSeguir();
    },
    firma: () => [falta(), mirando, sigueSinClave, esconder !== null, d.direccion() !== null, ap.mirado()?.tipo].join(","),
    detener() {
      esconder?.();
      esconder = null;
    },
  };
}
