/**
 * La pantalla: un título, lo que haga falta leer y una sola acción principal por paso. Todo se escribe con `textContent`: la
 * política de la página no deja armar HTML desde un texto.
 */
import type { Aparato } from "./aparato";
import type { Donde } from "./marcas";
import { type CodigoDeFallo, FalloDeLaPrueba, type Final, type Paso, type Prueba } from "./prueba";
import { type SinTerminar, textoDelResultado } from "./resultado";
import { type Idioma, TEXTOS } from "./textos";

export interface Compartir {
  /** El compartir del teléfono, o null si el navegador no lo tiene. */
  mandar: ((datos: { text: string; url?: string }) => Promise<void>) | null;
  copiar(texto: string): Promise<void>;
}

export interface Entorno {
  raiz: HTMLElement;
  prueba: Prueba;
  /** Se pregunta cada vez: el modelo de un Android llega un instante después de abrir. */
  aparato(): Aparato;
  compartir: Compartir;
  /** La dirección de esta página, para abrirla en otro celular o en otro navegador. */
  direccion: string;
  /** Se abrió con la dirección que manda el primer celular: la huella ya está hecha y acá se usa la que llegó. */
  elOtro: boolean;
  idioma: { actual: Idioma };
}

type Vista = { en: "inicio" } | { en: "falta"; ultimo: boolean; donde: Donde } | { en: "final"; final: Final };

/** Lo que lleva al final la dirección que se manda al otro celular. */
export const PARA_EL_OTRO = "#otro";

/** Desde cuántas veces seguidas sin terminar se ofrece mandar el resultado así y se dice en qué navegador probar. */
const FALLOS_PARA_OFRECER = 2;

export function montar(e: Entorno): { irse(): void } {
  let vista: Vista = { en: "inicio" };
  /** Se tocó "Ya la hice en otro celular": el resultado se manda como el del segundo. */
  let enElOtro = false;
  /** Este es el otro celular: lo principal es usar la huella que llegó. Empezar haría una nueva encima, también en el primero. */
  let esElOtro = e.elOtro;
  let fallo: CodigoDeFallo | null = null;
  let fallos = 0;
  let ocupado = false;
  const doc = e.raiz.ownerDocument;

  const nodo = (etiqueta: string, texto: string, clase = ""): HTMLElement => {
    const n = doc.createElement(etiqueta);
    n.textContent = texto;
    if (clase) n.className = clase;
    return n;
  };
  const boton = (texto: string, alTocar: () => void, clase = "otra"): HTMLElement => {
    const b = nodo("button", texto, clase) as HTMLButtonElement;
    b.type = "button";
    b.disabled = ocupado;
    b.addEventListener("click", alTocar);
    return b;
  };

  const cabeza = nodo("header", "");
  const caja = nodo("section", "");
  /** Vive siempre en la página: un lector de pantalla lee lo que cambia adentro, y no un aviso recién puesto. */
  const estado = nodo("p", "", "aviso");
  estado.setAttribute("role", "status");
  /** Lo que no se pudo ni mandar ni copiar: queda a la vista para copiarlo a mano. */
  const aMano = nodo("pre", "");
  e.raiz.replaceChildren(cabeza, caja, estado, aMano);

  const avisar = (aviso: string, texto = ""): void => {
    estado.textContent = aviso;
    aMano.textContent = texto;
  };

  /** Un toque de la prueba. `llamar` corre en el momento: el navegador pide que la huella salga del toque mismo. */
  const tocar = (llamar: () => Promise<Paso>, desdeElOtro: boolean): void => {
    if (ocupado) return;
    enElOtro = desdeElOtro;
    const pedido = llamar();
    ocupado = true;
    fallo = null;
    pintar(false);
    pedido
      .then(
        (p) => {
          fallos = 0;
          vista = p.paso === "falta" ? { en: "falta", ultimo: p.ultimo, donde: p.donde } : { en: "final", final: p.final };
        },
        (x: unknown) => {
          fallo = x instanceof FalloDeLaPrueba ? x.codigo : "sin-terminar";
          fallos++;
        },
      )
      .finally(() => {
        ocupado = false;
        pintar(true);
      });
  };

  const mandar = async (text: string, url?: string): Promise<void> => {
    const entero = url ? `${text}\n${url}` : text;
    avisar("");
    if (e.compartir.mandar) {
      try {
        await e.compartir.mandar(url ? { text, url } : { text });
        return;
      } catch (x) {
        // La persona cerró el compartir: no hay nada que decirle.
        if (x instanceof Error && x.name === "AbortError") return;
      }
    }
    try {
      await e.compartir.copiar(entero);
      avisar(TEXTOS[e.idioma.actual].copiado);
    } catch {
      avisar(TEXTOS[e.idioma.actual].aMano, entero);
    }
  };

  const deNuevo = (): void => {
    e.prueba.borrar();
    // Se usó acá una huella copiada: al volver a empezar, lo principal sigue siendo esa. Una sin copiar no llegó de otro celular.
    if (enElOtro && vista.en === "final" && vista.final.respuesta !== "no-es-copia") esElOtro = true;
    vista = { en: "inicio" };
    enElOtro = false;
    fallo = null;
    fallos = 0;
    pintar(true);
  };

  const elResultado = (final: Final | SinTerminar, clase: string): HTMLElement => {
    const t = TEXTOS[e.idioma.actual];
    return boton(e.compartir.mandar ? t.mandar : t.copiar, () => void mandar(textoDelResultado(e.idioma.actual, e.aparato(), final, enElOtro)), clase);
  };
  const laPagina = (alOtro = false): HTMLElement => {
    const t = TEXTOS[e.idioma.actual];
    return boton(e.compartir.mandar ? t.mandarPagina : t.copiarPagina, () => void mandar(alOtro ? t.invitacionAlOtro : t.invitacion, alOtro || enElOtro ? e.direccion + PARA_EL_OTRO : e.direccion));
  };

  const partesDelInicio = (): HTMLElement[] => {
    const t = TEXTOS[e.idioma.actual];
    const empezar = (clase?: string): HTMLElement => boton(t.empezar, () => tocar(() => e.prueba.empezar(), false), clase);
    const yaLaHice = (clase?: string): HTMLElement => boton(t.yaLaHice, () => tocar(() => e.prueba.enOtroCelular(), true), clase);
    return [
      nodo("h1", t.vamos),
      nodo("p", t.noMueve),
      ...(esElOtro ? [yaLaHice("principal"), nodo("p", t.empezarCambia, "chico"), empezar()] : [empezar("principal"), yaLaHice()]),
    ];
  };

  const partesDelFinal = (final: Final): HTMLElement[] => {
    const t = TEXTOS[e.idioma.actual];
    const a = e.aparato();
    const partes: HTMLElement[] = [];
    if (final.respuesta === "anda") partes.push(nodo("h1", t.anda[a.tipo]));
    else if (final.respuesta === "distintas") partes.push(nodo("h1", t.distintas));
    else if (final.respuesta === "prestada") partes.push(nodo("h1", t.comparar));
    else if (final.respuesta === "no-es-copia") partes.push(nodo("h1", t.noEsCopia));
    else if (enElOtro) {
      // Al usar una huella que llegó no se sabe quién la guarda: se dice de esa huella, y no del celular.
      partes.push(nodo("h1", t.noEsa));
      if (!a.navegadorDeReferencia) partes.push(nodo("p", a.sistema === "otro" ? t.probarCompu : t.abrirEnOtro));
    } else {
      // Que no se puede "en este celular" se dice solo con el navegador y el guardador que mejor andan ahí. Con otros, lo que
      // no anduvo es esa combinación.
      const conLoMejor = a.navegadorDeReferencia && (a.sistema === "android" ? final.donde === "google" : final.donde === "apple" || final.donde === "sin-nombre");
      partes.push(nodo("h1", conLoMejor ? (a.tipo === "celular" ? t.noSePuede : t.noSePuedeAparato) : t.noAsi));
      if (!conLoMejor) partes.push(nodo("p", a.sistema === "android" ? t.probarAndroid : a.sistema === "ios" ? t.probarIos : t.probarCompu));
    }
    if (final.letras) {
      const caja = nodo("p", "", "letras");
      const seis = nodo("strong", final.letras);
      caja.append(nodo("span", t.letras), seis);
      partes.push(caja);
    }
    partes.push(nodo("p", t.donde[final.donde]));
    const seCopia = final.donde !== "solo-aca" && final.donde !== "no-se-sabe";
    const alOtro = final.respuesta === "anda" && seCopia;
    partes.push(elResultado(final, "principal"));
    if (alOtro) partes.push(nodo("p", t.paraElOtro, "chico"));
    if (alOtro || final.respuesta === "no-da") partes.push(laPagina(alOtro));
    partes.push(boton(t.deNuevo, deNuevo));
    return partes;
  };

  const sinTerminar = (codigo: CodigoDeFallo): SinTerminar =>
    vista.en === "falta" ? { codigo, al: "usar", donde: vista.donde } : { codigo, al: enElOtro ? "usar" : "crear", donde: null };

  const partesDelFallo = (codigo: CodigoDeFallo): HTMLElement[] => {
    const t = TEXTOS[e.idioma.actual];
    const texto = codigo === "no-deja" ? t.noDeja : codigo === "otro-aparato" ? t.otroAparato : enElOtro ? t.noAparece : t.sinTerminar;
    const partes = [nodo("p", texto, "fallo")];
    if (codigo === "no-deja" || fallos >= FALLOS_PARA_OFRECER) partes.push(nodo("p", t.abrirEnOtro), laPagina(), elResultado(sinTerminar(codigo), "otra"));
    return partes;
  };

  /** `mover`: llevar el foco a lo nuevo, para que un lector de pantalla lo lea. */
  function pintar(mover: boolean): void {
    const t = TEXTOS[e.idioma.actual];
    doc.documentElement.lang = e.idioma.actual;
    doc.title = t.titulo;
    avisar("");

    const marca = nodo("span", "Tinka", "marca");
    marca.append(nodo("b", "zo"));
    const otro: Idioma = e.idioma.actual === "es" ? "en" : "es";
    const cambiar = boton(otro === "es" ? "Español" : "English", () => {
      e.idioma.actual = otro;
      pintar(false);
      cabeza.querySelector("button")?.focus();
    }, "idioma");
    cambiar.lang = otro;
    cabeza.replaceChildren(marca, cambiar);

    const partes =
      vista.en === "inicio"
        ? partesDelInicio()
        : vista.en === "final"
          ? partesDelFinal(vista.final)
          : [nodo("h1", vista.ultimo ? t.unaMas : t.otraVez), boton(t.seguir, () => tocar(() => e.prueba.seguir(), false), "principal")];
    caja.replaceChildren(...partes, ...(fallo ? partesDelFallo(fallo) : []));
    e.raiz.setAttribute("aria-busy", String(ocupado));
    if (!mover) return;
    const nuevo = caja.querySelector<HTMLElement>(fallo ? ".fallo" : "h1");
    if (nuevo) {
      nuevo.tabIndex = -1;
      nuevo.focus();
    }
  }

  pintar(false);
  return {
    /** La persona se fue de la página: no queda ningún secreto a medias. Un resultado ya mostrado sigue a la vista. */
    irse() {
      e.prueba.borrar();
      if (vista.en !== "falta") return;
      vista = { en: "inicio" };
      fallo = null;
      pintar(false);
    },
  };
}
