import type { Clave } from "../../personajes/clave";
import { montarAbrirAfuera, type EntornoDeAbrir } from "../../ui/abrir-afuera";
import { aparatoDeAca, seOfrecen } from "../../stellar/billeteras/catalogo";
import { cerrarAlTocarElFondo } from "../../ui/fondo";
import { crearCasilleros } from "../pasos/codigo";
import { queHacerCon } from "../pasos/correo";
import { crearEscena, esDeNoche, sinMovimiento, type Cosa } from "./escena";
import { claveDeLoGratis, tx, type ClaveDeLaEntrada } from "./textos";

/**
 * La ventana de entrar (#854): la pantalla de elegir personaje, con Google en grande, Correo y Billetera a la vista y nada plegado. Es una sola,
 * venga de donde venga el toque. No sabe cómo se entra: cada forma se la pasa quien la abre (`FormasDeEntrar`), y la que no anda en este aparato
 * no viene y no se muestra.
 *
 * Hay una sola pieza de cada cosa (un botón de Google, una línea, un botón principal) y cada paso dice cuáles se ven. El de Google no cambia de
 * lugar en la página: su marco se volvería a cargar.
 */

/** Cuánto se espera antes de decir que tarda, y a una billetera antes de decir que no contesta. */
export const TARDA_MS = 8_000;
export const CALLA_MS = 60_000;
/** Cuánto puede tardar el botón de Google sin decirle nada a un lector de pantalla. */
export const DICE_QUE_CARGA_MS = 500;
/** Cuántos códigos mal puestos antes de pedir otro. */
const INTENTOS = 5;

export type Paso = "entrar" | "entrando" | "sinred" | "fallo" | "app" | "billetera" | "acepta" | "correo" | "codigo" | "renovar" | "cupon";

/** Cómo salió un intento. Con `entro`, quien lo hizo ya cerró la ventana. `googleBloqueado`: el navegador no deja abrir la suya. */
export type Salio = "entro" | "cancelo" | "no-acepto" | "codigo-mal" | "codigo-vencido" | { dice: string; googleBloqueado?: boolean; sumar?: (linea: HTMLElement, sigue: () => boolean) => void };

export interface Mandos {
  /** Cierra la ventana porque ya entró. */
  cerrar(): void;
  /** La ventana sigue abierta: la persona no la cerró mientras se terminaba de entrar. */
  sigue(): boolean;
  /** Desde acá se puede cancelar: el botón sale si tarda. */
  sePuedeCancelar(cancelar: () => void): void;
  /** La billetera ya aceptó, y falta terminar de entrar: no queda nada que cancelar ni que abrir otra vez. */
  acepto?(): void;
  /** Lo mismo que `VentanaDeEntrar.leido`: quien termina de entrar con un código lo dice al guardar quién es. */
  leido?(): { novedades: boolean } | null;
}

export interface BilleteraDeLaEntrada {
  nombre: string;
  logo: string;
  /** Está en este navegador. Si no, su botón dice cómo instalarla. */
  lista: boolean;
  instalar: string;
  /** Lo primero que hace es abrir la billetera: va en el toque. */
  entrar(m: Mandos): Promise<Salio>;
  /** La persona se arrepintió: lo que conteste después ya no entra a nadie. */
  cancelar?(): void;
  /** Su ventana sigue abierta, así que todavía no es que no contesta. */
  sigueAbierta?(): boolean;
}

export interface FormasDeEntrar {
  correo?: {
    mandar(correo: string, m: Mandos): Promise<Salio | "mandado">;
    verificar(codigo: string, m: Mandos): Promise<Salio>;
    /** Se vuelve a una cuenta que ya existe y que pudo nacer con un código: a un correo de Google también se le manda. */
    tambienGoogle?: boolean;
  };
  billeteras?: () => Promise<readonly BilleteraDeLaEntrada[]>;
  /** La cuenta de prueba, solo en Prueba. */
  prueba?: (m: Mandos) => Promise<Salio>;
  /** El Google del proveedor, con nuestro botón: en Prueba, y donde la cuenta tiene que ser la suya. */
  google?: (m: Mandos) => Promise<Salio>;
  /** La persona ya instaló su billetera. El navegador se la muestra recién a una página nueva: guarda la lista, recarga y vuelve a abrir Entrar. */
  yaInstale?: () => void;
}

/** El botón que dibuja Google. Se arma recién cuando se ve su lugar, que es el que le da el ancho. */
export interface GoogleDeVerdad {
  montar(lugar: HTMLElement): void;
  /** Probar de nuevo, después de una falla. */
  reintentar(): void;
}

export interface OpcionesDeLaEntrada {
  modo: "entrar" | "renovar" | "app";
  formas: FormasDeEntrar;
  google?: GoogleDeVerdad;
  /** El paso con que se abre, si no es el primero. Si esa forma no está, se abre en el primero. */
  paso?: "correo" | "billetera";
  /** Para qué se entra: el título, y una línea más si hace falta. */
  motivo?: string;
  detalle?: string;
  /** Llega con un cupón: con una billetera no se puede usar, así que no se ofrece. */
  cupon?: boolean;
  /**
   * Entrar con Google o con el correo guarda el nombre y el correo (issue 861): se dice al lado de los botones, con la casilla de las novedades
   * sin marcar. Al renovar va sin la casilla: ya contestó al entrar, y lo cambia en Tu cuenta.
   */
  guarda?: boolean;
  /** En Prueba no hay nada que aceptar, y practicar es gratis. */
  enPrueba?: boolean;
  /** Quién es, al renovar. */
  quien?: { de: Clave; nombre: string };
  /** Qué abre Abrir en el navegador, dentro de una app. Sin decirlo, esta página. */
  enlace?: () => string;
  /** El navegador para Abrir en el navegador. Solo las pruebas lo cambian. */
  entornoParaAbrir?: EntornoDeAbrir;
  volverA?: HTMLElement;
  /** Se cerró, y si fue porque entró. */
  alCerrar?: (entro: boolean) => void;
}

export interface VentanaDeEntrar {
  readonly raiz: HTMLElement;
  cerrar(entro?: boolean): void;
  /** Lo de Google todavía baja: su lugar ya está, y Correo y Billetera ya andan. */
  esperandoGoogle(si: boolean): void;
  /** Google contestó: solo Entrando, y si tarda, Cancelar. */
  entrando(cancelar?: () => void): void;
  /** Un cartel claro en el lugar de los dibujitos. Google sigue abajo. Con `null`, se va. */
  nota(clave: ClaveDeLaEntrada | null): void;
  /** No se pudo. `avisar` recibe la línea, para poner su código. `probar` es el botón. */
  fallo(probar: () => void, avisar?: (linea: HTMLElement) => void): void;
  /** Al primer paso. */
  volver(): void;
  /** Si en esta ventana se vio que se guardan el nombre y el correo, y si se marcó la casilla de las novedades. null si no se vio. */
  leido(): { novedades: boolean } | null;
}

const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>';
const ATRAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>';
const G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const cosita = (src: string): string => `<img class="ent-cosita" src="${src}" alt="">`;

const CASA =
  `<div class="ent-vt" role="dialog" aria-modal="true" aria-labelledby="ent-titulo"><div class="ent-cielo" aria-hidden="true"></div><p class="ent-dice" role="status"></p>` +
  `<div class="ent-cab"><button class="ent-redondo ent-volver" type="button" hidden>${ATRAS}</button><h2 id="ent-titulo" tabindex="-1"></h2><button class="ent-redondo ent-x" type="button">${X}</button></div>` +
  `<div class="ent-cuerpo">` +
  `<p class="ent-espera" role="status" data-p="espera"></p><button class="ent-boton-2 ent-cancelar" type="button" data-p="cancelar"></button>` +
  `<ul class="ent-trio" data-p="trio"><li>${cosita("/premios/entrada.webp")}<span></span></li><li>${cosita("/iconos/candado.webp")}<span></span></li><li>${cosita("/cosas/lupa.webp")}<span></span></li></ul>` +
  `<input class="ent-campo" type="email" inputmode="email" autocomplete="email" enterkeyhint="send" spellcheck="false" maxlength="254" data-p="campo">` +
  `<p class="ent-linea" role="status" id="ent-linea" data-p="linea"></p>` +
  `<div class="ent-bs-todo" data-p="billeteras"></div>` +
  `<div class="ent-goo" data-p="google"><p class="ent-goo-espera" aria-hidden="true"></p><div class="ent-goo-lugar"></div></div>` +
  `<button class="ent-tecla" type="button" data-p="tecla"></button>` +
  `<div class="ent-afuera" data-p="afuera"><button class="ent-tecla" type="button"></button><p class="ent-linea" role="status"></p></div>` +
  `<div class="ent-par" data-p="par"><button class="ent-boton-2" type="button" data-ir="correo">${cosita("/entrada/sobre.webp")}<span></span></button><button class="ent-boton-2" type="button" data-ir="billetera">${cosita("/entrada/billetera.webp")}<span></span></button></div>` +
  `<div class="ent-par" data-p="dos"><button class="ent-boton-2" type="button"></button><button class="ent-boton-2" type="button"></button></div>` +
  `<button class="ent-boton-2 ent-solo" type="button" data-p="solo"></button>` +
  `<button class="ent-boton-2 ent-solo" type="button" data-cuenta-de-prueba data-p="prueba"></button>` +
  `<div class="ent-guarda" data-p="guarda"><p id="ent-guarda"></p><label><input type="checkbox"><span></span></label></div>` +
  `<p class="ent-legal" data-p="legal"><span></span> <a href="/terminos.html" target="_blank" rel="noopener"></a></p>` +
  `</div></div>`;

type Pieza = "espera" | "cancelar" | "trio" | "campo" | "linea" | "billeteras" | "numeros" | "google" | "tecla" | "afuera" | "par" | "dos" | "solo" | "prueba" | "guarda" | "legal";
/** Lo que se toca en cada paso, además del título. */
const SE_VE: Readonly<Record<Paso, readonly Pieza[]>> = {
  entrar: ["trio", "google", "par", "prueba", "guarda", "legal"],
  entrando: ["espera"],
  sinred: ["linea", "tecla"],
  fallo: ["linea", "tecla", "par"],
  app: ["linea", "afuera", "solo", "prueba", "legal"],
  billetera: ["billeteras", "linea"],
  acepta: ["linea", "dos"],
  correo: ["campo", "linea", "tecla"],
  codigo: ["linea", "numeros", "dos"],
  renovar: ["linea", "google", "solo", "guarda"],
  cupon: ["linea", "google", "solo", "guarda", "legal"],
};
const TITULO: Readonly<Record<Exclude<Paso, "entrando">, ClaveDeLaEntrada>> = { entrar: "tEntrar", sinred: "tSinred", fallo: "tFallo", app: "tApp", billetera: "tBilletera", acepta: "tAcepta", correo: "tCorreo", codigo: "tCodigo", renovar: "tRenovar", cupon: "tCupon" };
const COSA: Partial<Record<Paso, Cosa>> = { billetera: "billetera", correo: "sobre", codigo: "sobre", app: "celular", cupon: "cupon" };
const TOCABLES = "a[href], button:not([disabled]), input:not([disabled]), iframe, [tabindex='0']";

const sinInternet = (): boolean => typeof navigator !== "undefined" && navigator.onLine === false;

export function abrirEntrada(o: OpcionesDeLaEntrada): VentanaDeEntrar {
  const { formas } = o, base: Paso = o.modo === "renovar" ? "renovar" : o.modo === "app" ? "app" : o.cupon ? "cupon" : "entrar";
  const volverA = o.volverA ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const raiz = document.createElement("div");
  // `in-ventana`: la marca con que la página sabe que se está entrando.
  raiz.className = "ent-velo in-ventana";
  raiz.innerHTML = CASA;
  const quieto = sinMovimiento();
  raiz.toggleAttribute("data-quieto", quieto);
  const ponerElTema = (): void => void (raiz.dataset.tema = esDeNoche() ? "noche" : "dia");
  ponerElTema();
  const q = <T extends HTMLElement = HTMLElement>(s: string): T => raiz.querySelector(s) as T;
  const vt = q(".ent-vt"), titulo = q("h2"), atras = q(".ent-volver"), linea = q('[data-p="linea"]'), campo = q<HTMLInputElement>('[data-p="campo"]'), tecla = q<HTMLButtonElement>('[data-p="tecla"]'), solo = q<HTMLButtonElement>('[data-p="solo"]'), espera = q('[data-p="espera"]'), cancelarB = q('[data-p="cancelar"]'), caja = q('[data-p="billeteras"]'), lugar = q(".ent-goo-lugar"), goo = q('[data-p="google"]'), dice = q(".ent-dice");
  const [izquierda, derecha] = [...raiz.querySelectorAll<HTMLButtonElement>('[data-p="dos"] button')] as [HTMLButtonElement, HTMLButtonElement];
  const guarda = q(".ent-guarda"), casilla = q<HTMLInputElement>(".ent-guarda input"), pregunta = q(".ent-guarda label");
  const leido = (): { novedades: boolean } | null => (vioQueSeGuarda || !guarda.hidden ? { novedades: casilla.checked } : null);
  const escena = crearEscena();
  vt.querySelector(".ent-cab")?.after(escena.e);

  let paso: Paso = base, abierta = true, entro = false, intentos = 0, vuelta = 0, listas: readonly BilleteraDeLaEntrada[] = [], conCual: BilleteraDeLaEntrada | null = null;
  /** Cuántas cosas dijo la línea: lo que llega tarde sobre una falla vieja no se le suma a otra. */
  let dichos = 0;
  /** Google falló con la persona en otro paso: se dice al volver, sin sacarla de lo que estaba escribiendo. */
  let pendiente: (() => void) | null = null;
  /** Google falló y su lugar quedó sin botón: la próxima vez que se vea, se arma otra vez. */
  let googleCaido = false;
  /** Con un correo de Google, la persona dijo que ya entraba con un código. Vale hasta que cambie el correo. */
  let yaConCodigo = false;
  /** El navegador no deja abrir la ventana de Google: a un correo suyo también se le manda el código, que es lo que queda. */
  let googleBloqueado = false;
  let relojes: ReturnType<typeof setTimeout>[] = [];
  /** Lo que se está esperando es a Google, y no al código del correo o a la cuenta de prueba. */
  let esperaAGoogle = false;
  /** Ya se vio que se guardan el nombre y el correo, y la ventana ya está a la vista: lo que se arma antes de mostrarla no cuenta. */
  let vioQueSeGuarda = false, aLaVista = false;
  let googlePuesto = false, relojDeGoogle: ReturnType<typeof setTimeout> | undefined;
  /** Lo que hace cada botón que cambia de paso en paso. */
  let deLaTecla: () => void = () => undefined, deSolo: () => void = () => undefined, deIzquierda: () => void = () => undefined, deDerecha: () => void = () => undefined, deCancelar: () => void = () => undefined;

  const casilleros = crearCasilleros({ alEscribir: () => linea.dataset.dice === "codigoMal" && aDonde(), alCompletar: (c) => void verificar(c) });
  casilleros.e.dataset.p = "numeros";
  casilleros.campo.setAttribute("aria-label", tx("codigo"));
  casilleros.campo.setAttribute("aria-describedby", "ent-linea");
  goo.before(casilleros.e);

  /* Los textos que no cambian. */
  q(".ent-x").setAttribute("aria-label", tx("cerrar"));
  atras.setAttribute("aria-label", tx("volver"));
  campo.placeholder = tx("escribiCorreo");
  campo.setAttribute("aria-label", tx("escribiCorreo"));
  campo.setAttribute("aria-describedby", "ent-linea");
  ([o.enPrueba ? "g1Prueba" : claveDeLoGratis(), "g2", "g3"] as const).forEach((k, i) => void ((raiz.querySelectorAll(".ent-trio span")[i] as HTMLElement).textContent = tx(k)));
  q(".ent-goo-espera").textContent = tx("cargando");
  q('[data-ir="correo"] span').textContent = tx("correo");
  q('[data-ir="billetera"] span').textContent = tx("billetera");
  q("[data-cuenta-de-prueba]").textContent = tx("prueba");
  q(".ent-legal span").textContent = tx("legal");
  q(".ent-legal a").textContent = tx("terminos");
  q(".ent-legal a").setAttribute("aria-label", tx("terminosAria"));
  cancelarB.textContent = tx("cancelar");
  q(".ent-guarda p").textContent = tx("guarda");
  q(".ent-guarda span").textContent = tx("novedades");

  /* Lo que no anda en este aparato no se muestra: el que queda ocupa todo el ancho. */
  const conCorreo = formas.correo !== undefined, conBilletera = formas.billeteras !== undefined && !o.cupon && seOfrecen(aparatoDeAca(), o.enPrueba ? "testnet" : "mainnet").length > 0;
  q('[data-ir="correo"]').hidden = !conCorreo;
  q('[data-ir="billetera"]').hidden = !conBilletera;
  const hayGoogle = o.google !== undefined || formas.google !== undefined;
  const hay = (p: Pieza): boolean =>
    p === "google" ? hayGoogle : p === "par" ? conCorreo || conBilletera : p === "prueba" ? formas.prueba !== undefined : p === "legal" ? !o.enPrueba : p === "guarda" ? o.guarda === true : p === "trio" ? !o.detalle : p === "solo" ? paso === "renovar" || conCorreo : true;

  /** Dice algo en la línea. `clara`: el cartel claro, para lo que pide hacer algo. */
  function decir(clave: ClaveDeLaEntrada, clara = false): void {
    dichos++;
    linea.dataset.dice = clave;
    linea.removeAttribute("data-codigo-de-error");
    linea.textContent = tx(clave);
    linea.classList.toggle("ent-nota", clara);
    linea.classList.toggle("ent-chica", clave === "firma");
    sacarLoSumado();
  }
  /** Lo que se sumó debajo de la línea por una falla anterior ya no va. */
  function sacarLoSumado(): void {
    raiz.querySelectorAll(".login-salida").forEach((e) => e.remove());
  }
  const mostrar = (p: Pieza, si: boolean): void => {
    const e = raiz.querySelector<HTMLElement>(`[data-p="${p}"]`);
    if (e) e.hidden = !si;
  };
  const soltarRelojes = (): void => {
    relojes.forEach(clearTimeout);
    relojes = [];
  };
  const enUnRato = (ms: number, f: () => void): void => void relojes.push(setTimeout(f, ms));

  /** Lo dice la región que está siempre en la página. La línea y Entrando aparecen ya escritas, y así un lector de pantalla puede no decirlas. */
  const decirAparte = (texto: string): void => void (dice.textContent = texto);

  function montarGoogle(): void {
    if (googlePuesto) {
      if (!googleCaido) return;
      googleCaido = false;
      pendiente = null;
      // Después de pintar este paso: si falla en el acto, su aviso no queda a medias.
      return queueMicrotask(() => abierta && o.google?.reintentar());
    }
    googlePuesto = true;
    if (o.google) {
      escena.esperar(true);
      return o.google.montar(lugar);
    }
    // El nuestro, blanco y del mismo tamaño, en la misma base.
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ent-google login-google";
    b.innerHTML = `${G}<span></span>`;
    (b.lastElementChild as HTMLElement).textContent = tx("google");
    b.addEventListener("click", () => formas.google && void intentar(formas.google));
    lugar.replaceChildren(b);
  }

  function ver(p: Paso, conFoco = true): void {
    vioQueSeGuarda ||= aLaVista && !guarda.hidden;
    const antes = paso;
    paso = p;
    // Se fue de Aceptá sin que la billetera contestara: ya no se la espera.
    if (antes === "acepta" && p !== "acepta") soltarLaBilletera();
    vuelta++;
    dichos++;
    soltarRelojes();
    vt.dataset.paso = p;
    vt.dataset.con = p === "correo" || p === "codigo" ? "teclado" : "";
    for (const pieza of ["espera", "cancelar", "trio", "campo", "linea", "billeteras", "numeros", "google", "tecla", "afuera", "par", "dos", "solo", "prueba", "guarda", "legal"] as const) mostrar(pieza, SE_VE[p].includes(pieza) && hay(pieza));
    atras.hidden = !["billetera", "correo", "codigo", "acepta"].includes(p);
    if (p !== "entrando") titulo.textContent = p === "entrar" && o.motivo ? o.motivo : tx(TITULO[p]).replace("{b}", listas[0]?.nombre ?? "");
    linea.classList.remove("ent-nota", "ent-chica");
    sacarLoSumado();
    // Quien llegó directo a este paso no pasó por el primero, que es donde se ven los términos: van acá, antes de aceptarlos entrando.
    if (p === o.paso) mostrar("legal", hay("legal"));
    // En una app el primer paso es salir de ella, y ahí no se guarda nada: se dice donde se entra.
    if (p === "correo" && (p === o.paso || base === "app")) mostrar("guarda", hay("guarda"));
    pregunta.hidden = p === "renovar";
    // Un lector de pantalla lo dice al abrir la ventana, antes de llegar a los botones. En el correo lo dice el campo, que es a donde va el foco:
    // con la ventana ya abierta, lo que se le agrega a ella no se oye.
    campo.setAttribute("aria-describedby", p === "correo" && !guarda.hidden ? "ent-linea ent-guarda" : "ent-linea");
    if (!guarda.hidden && p !== "correo") vt.setAttribute("aria-describedby", "ent-guarda");
    else vt.removeAttribute("aria-describedby");

    escena.poner(p === "sinred" || p === "fallo" ? "sola" : base === "renovar" && o.quien ? o.quien : "gente", p === "sinred" || p === "fallo" ? "preocupa" : "saluda");
    escena.turnarse(p === "entrar" || p === "entrando");
    if (p !== "acepta") escena.cosa(COSA[p] ?? null);

    if (p === "entrar" && o.detalle) {
      mostrar("linea", true);
      linea.textContent = o.detalle;
      linea.dataset.dice = "detalle";
    }
    if (p === "app" || p === "sinred" || p === "fallo" || p === "acepta" || p === "renovar" || p === "cupon") decir(p);
    if (p === "correo") mirarElCorreo();
    if (p === "codigo") aDonde();
    if (p === "billetera") {
      decir("firma");
      // Con una billetera no hay correo: a quien pidió novedades se le dice antes de entrar, y no se pierde callado.
      if (casilla.checked) linea.append(" ", tx("sinNovedades"));
    }
    // Quien llegó directo a las billeteras no pasó por el primer paso: para qué entra, y qué queda en la otra cuenta, se lo dice esta línea.
    if (p === "billetera" && o.paso === "billetera" && o.detalle) {
      linea.textContent = o.detalle;
      linea.dataset.dice = "detalle";
    }
    if (p === "sinred" || p === "fallo") tecla.textContent = tx("probar");
    if (p === "correo") {
      tecla.textContent = tx("mandar");
      deLaTecla = () => void mandar();
      solo.textContent = tx("yaConCodigo");
      deSolo = () => {
        yaConCodigo = true;
        mirarElCorreo();
        // El botón que se tocó ya no está: el foco sigue en la principal.
        tecla.focus({ preventScroll: true });
        void mandar();
      };
    }
    tecla.disabled = false;
    if (p === "app" || p === "cupon") {
      solo.innerHTML = `${cosita("/entrada/sobre.webp")}<span></span>`;
      (solo.lastElementChild as HTMLElement).textContent = tx(p === "app" ? "appCorreo" : "correo");
      deSolo = () => ver("correo");
    }
    if (p === "renovar") {
      solo.textContent = tx("ahoraNo");
      deSolo = () => cerrar();
    }
    if (p === "codigo") {
      izquierda.textContent = tx("otro");
      derecha.textContent = tx("cambiar");
      izquierda.classList.remove("ent-fuerte");
      deIzquierda = () => void mandarOtro();
      deDerecha = () => ver("correo");
    }
    if (goo.hidden || vt.dataset.google !== "espera") decirAparte("");
    const falta = p === base ? pendiente : null;
    if (falta) {
      pendiente = null;
      return falta();
    }
    if (!goo.hidden) montarGoogle();
    if (!conFoco || antes === p) return;
    if (p === "correo") campo.focus({ preventScroll: true });
    else if (p === "codigo") casilleros.campo.focus({ preventScroll: true });
    else titulo.focus({ preventScroll: true });
  }

  /* ------------------------------------------------ un intento de entrar, por donde sea */
  const mandos: Mandos = { cerrar: () => cerrar(true), sigue: () => abierta, sePuedeCancelar: (f) => sePuedeCancelar(f), leido };
  let aviseCancelar: (() => void) | null = null;
  function sePuedeCancelar(f: () => void): void {
    aviseCancelar = f;
    if (espera.dataset.tarda === "si") mostrarCancelar();
  }
  function mostrarCancelar(): void {
    const f = aviseCancelar;
    if (!f || paso !== "entrando") return;
    deCancelar = f;
    mostrar("cancelar", true);
    // Lo único que se puede tocar: con el teclado, el foco va ahí.
    if (document.activeElement === titulo || !raiz.contains(document.activeElement)) cancelarB.focus({ preventScroll: true });
  }
  function entrando(cancelar?: () => void, deGoogle = false): void {
    ver("entrando", false);
    esperaAGoogle = deGoogle;
    titulo.focus({ preventScroll: true });
    espera.textContent = tx("entrando");
    decirAparte(tx("entrando"));
    espera.dataset.tarda = "no";
    aviseCancelar = cancelar ?? null;
    enUnRato(TARDA_MS, () => {
      espera.textContent = tx("tarda");
      espera.dataset.tarda = "si";
      mostrarCancelar();
    });
  }

  async function intentar(f: (m: Mandos) => Promise<Salio>): Promise<void> {
    const desde: Paso = paso === "correo" ? "correo" : base;
    entrando();
    const mia = vuelta;
    const r = await f(mandos).catch((): Salio => ({ dice: tx("fallo") }));
    if (!abierta || vuelta !== mia) return;
    resolver(r, desde, () => void intentar(f));
  }
  /** Lo que pasó, con las palabras de quien lo intentó. */
  function contar(r: Exclude<Salio, string>, l: HTMLElement): void {
    const este = ++dichos;
    if (r.dice) l.textContent = r.dice;
    r.sumar?.(l, () => abierta && dichos === este);
  }
  function resolver(r: Salio, desde: Paso, otra: () => void): void {
    if (r === "entro") return cerrar(true);
    if (r === "cancelo" || r === "no-acepto") return ver(desde);
    if (typeof r === "object" && r.googleBloqueado) googleBloqueado = true;
    fallo(otra, (l) => {
      if (typeof r !== "object") return;
      contar(r, l);
    });
  }

  function nota(clave: ClaveDeLaEntrada | null): void {
    if (paso !== base && paso !== "correo") return;
    if (clave === null) {
      if (linea.dataset.dice === "noAbre" || linea.dataset.dice === "noSalio") ver(paso, false);
      return;
    }
    if (linea.hidden) decirAparte(tx(clave));
    decir(clave, clave !== "renovarOtra");
    mostrar("linea", true);
    mostrar("trio", false);
  }
  function fallo(probar: () => void, avisar?: (l: HTMLElement) => void): void {
    const p = sinInternet() ? "sinred" : "fallo";
    ver(p);
    deLaTecla = probar;
    // Sin internet no es una falla del sitio: no lleva código.
    if (p === "fallo") avisar?.(linea);
  }

  /* ------------------------------------------------ el correo */
  const enApp = o.modo === "app";
  const queHacer = (): ReturnType<typeof queHacerCon> => queHacerCon(campo.value, yaConCodigo || googleBloqueado || formas.correo?.tambienGoogle);
  function mirarElCorreo(): void {
    const g = queHacer() === "google", dice: ClaveDeLaEntrada = g ? (enApp ? "esGmailApp" : "esGmail") : "llega";
    // Solo si cambió: escrita de nuevo con cada letra, un lector de pantalla la repite encima de lo que se escribe.
    if (linea.dataset.dice !== dice) decir(dice);
    // Un correo de Google tiene un solo camino, y dentro de una app es el navegador.
    const conBoton = g && !enApp && hayGoogle;
    mostrar("google", conBoton);
    mostrar("tecla", !g || (!conBoton && !enApp));
    if (conBoton) montarGoogle();
    mostrar("afuera", g && enApp);
    // Su cuenta puede haber nacido con un código, en otro aparato o antes de salir: el botón de Google abre otra. Acá no se sabe, y lo dice la persona.
    mostrar("solo", g);
  }
  async function mandar(): Promise<void> {
    const que = queHacer();
    if (!formas.correo || que === "google" || tecla.disabled) return;
    if (que === "falta") {
      decir("correoMal");
      return campo.focus({ preventScroll: true });
    }
    tecla.disabled = true;
    tecla.textContent = tx("mandando");
    const mia = vuelta, r = await formas.correo.mandar(campo.value.trim(), mandos).catch((): Salio => ({ dice: tx("fallo") }));
    if (!abierta || vuelta !== mia) return;
    tecla.disabled = false;
    tecla.textContent = tx("mandar");
    if (r === "mandado") {
      intentos = 0;
      casilleros.vaciar();
      return ver("codigo");
    }
    decirLaFalla(r);
  }
  function decirLaFalla(r: Salio | "mandado"): void {
    decir("fallo");
    if (typeof r !== "object") return;
    contar(r, linea);
  }
  function aDonde(): void {
    decir("codigoA");
    const [antes, despues] = tx("codigoA").split("{correo}"), b = document.createElement("b");
    b.textContent = campo.value.trim();
    linea.replaceChildren(antes ?? "", b, despues ?? "");
  }
  async function verificar(codigo: string): Promise<void> {
    if (!formas.correo) return;
    const { verificar: probar } = formas.correo;
    entrando();
    const mia = vuelta, r = await probar(codigo, mandos).catch((): Salio => ({ dice: tx("fallo") }));
    if (!abierta || vuelta !== mia) return;
    if (r === "entro") return cerrar(true);
    ver("codigo");
    if (r === "codigo-mal" && ++intentos < INTENTOS) {
      decir("codigoMal");
      return casilleros.mal();
    }
    if (r === "codigo-mal" || r === "codigo-vencido") {
      const dice = r === "codigo-mal" ? "codigoMuchos" : "codigoVencido";
      casilleros.apagar();
      decir(dice);
      // La línea aparece ya escrita y el foco va a Mandar otro, que no la nombra.
      decirAparte(tx(dice));
      izquierda.classList.add("ent-fuerte");
      return izquierda.focus({ preventScroll: true });
    }
    // Otra falla: el código puede estar bien, y se prueba otra vez con el mismo.
    casilleros.vaciar();
    decirLaFalla(r);
  }
  async function mandarOtro(): Promise<void> {
    if (!formas.correo || izquierda.disabled) return;
    izquierda.disabled = true;
    const mia = vuelta, r = await formas.correo.mandar(campo.value.trim(), mandos).catch((): Salio => ({ dice: tx("fallo") }));
    izquierda.disabled = false;
    if (!abierta || vuelta !== mia) return;
    if (r !== "mandado") return decirLaFalla(r);
    intentos = 0;
    casilleros.vaciar();
    izquierda.classList.remove("ent-fuerte");
    decir("codigoOtro");
    casilleros.campo.focus({ preventScroll: true });
  }

  /* ------------------------------------------------ la billetera */
  async function verBilleteras(conFoco = true): Promise<void> {
    if (!formas.billeteras) return;
    ver("billetera", conFoco);
    const mia = vuelta;
    listas = await formas.billeteras().catch(() => []);
    if (!abierta || vuelta !== mia) return;
    pintarBilleteras();
  }
  function pintarBilleteras(): void {
    const aca = listas.filter((b) => b.lista), demas = listas.filter((b) => !b.lista);
    const titulado = (dice: ClaveDeLaEntrada, ...que: HTMLElement[]): HTMLElement[] => {
      const h = document.createElement("h3");
      h.className = "ent-grupo";
      h.textContent = tx(dice);
      return [h, ...que];
    };
    // Las de este aparato van primero y en grande. Las demás, si son una o dos, también. Hasta nueve van de a tres, y si no de a cuatro.
    const grandes = (bs: readonly BilleteraDeLaEntrada[]): HTMLElement => botonesDe(bs, "ent-bs-2", Math.min(2, bs.length));
    const resto = !demas.length ? [] : [demas.length < 3 ? grandes(demas) : botonesDe(demas, "ent-bs-4", demas.length < 10 ? 3 : 4)];
    caja.replaceChildren(...(aca.length ? titulado(["compu", "tactil"].includes(aparatoDeAca()) ? "aca" : "acaCelular", grandes(aca)) : []), ...(aca.length && resto.length ? titulado("lasDemas", ...resto) : resto));
  }
  function botonesDe(cuales: readonly BilleteraDeLaEntrada[], clase: string, cuantas: number): HTMLElement {
    const bs = document.createElement("div");
    bs.className = `ent-bs ${clase}`;
    bs.style.setProperty("--cuantas", String(cuantas));
    for (const b of cuales) {
      const e = document.createElement("button");
      e.type = "button";
      e.className = "ent-b";
      e.dataset.billetera = b.nombre;
      e.innerHTML = '<span class="ent-logo"><img alt=""></span><span></span>';
      (e.querySelector("img") as HTMLImageElement).src = b.logo;
      (e.lastElementChild as HTMLElement).textContent = b.nombre;
      e.addEventListener("click", () => (b.lista ? void conBilleteraDe(b) : avisarDe(b, "falta")));
      bs.append(e);
    }
    return bs;
  }
  /** Un cartel claro abajo, con su botón, en el lugar de la línea. El foco va al botón, que lleva el texto: un lector de pantalla dice los dos. */
  function avisarDe(b: BilleteraDeLaEntrada, que: "falta" | "no" | "calla"): void {
    caja.querySelector(".ent-aviso")?.remove();
    mostrar("linea", false);
    const a = document.createElement("div");
    a.className = "ent-aviso";
    const s = document.createElement("span"), hace = que === "falta" ? document.createElement("a") : document.createElement("button");
    s.textContent = tx(que).replace("{b}", b.nombre);
    s.id = "ent-aviso";
    hace.setAttribute("aria-describedby", s.id);
    hace.className = "ent-boton-2";
    hace.textContent = tx(que === "falta" ? "instalar" : "probarla");
    if (hace instanceof HTMLAnchorElement) {
      hace.href = b.instalar;
      hace.target = "_blank";
      hace.rel = "noopener";
      // Al volver de instalarla, el mismo botón sigue: esta página no la ve hasta que se abre de nuevo.
      const { yaInstale } = formas;
      if (yaInstale) hace.addEventListener("click", () => setTimeout(() => a.isConnected && seguirInstalada(a, s, yaInstale), 0));
    } else {
      hace.type = "button";
      hace.addEventListener("click", () => void conBilleteraDe(b));
    }
    a.append(s, hace);
    caja.append(a);
    hace.focus();
  }
  function seguirInstalada(a: HTMLElement, s: HTMLElement, yaInstale: () => void): void {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ent-boton-2";
    b.textContent = tx("yaInstale");
    b.setAttribute("aria-describedby", s.id);
    b.addEventListener("click", () => {
      cerrar();
      yaInstale();
    });
    s.textContent = tx("alVolver");
    a.replaceChildren(s, b);
    b.focus({ preventScroll: true });
  }
  /** Deja de esperar a la billetera que no contestó. */
  function soltarLaBilletera(): void {
    const b = conCual;
    conCual = null;
    b?.cancelar?.();
  }
  async function conBilleteraDe(b: BilleteraDeLaEntrada): Promise<void> {
    ver("acepta");
    conCual = b;
    titulo.textContent = tx("tAcepta").replace("{b}", b.nombre);
    escena.cosa({ logo: b.logo });
    izquierda.textContent = tx("otraVez");
    derecha.textContent = tx("cancelar");
    izquierda.classList.remove("ent-fuerte");
    deIzquierda = () => void conBilleteraDe(b);
    deDerecha = () => void verBilleteras();
    let mia = vuelta;
    const termina = (que: "no" | "calla"): void => {
      ver("billetera");
      pintarBilleteras();
      avisarDe(b, que);
    };
    // Con su ventana a la vista no es que no contesta: puede estar creando su cuenta ahí.
    const siCalla = (): void => enUnRato(CALLA_MS, () => (b.sigueAbierta?.() ? siCalla() : termina("calla")));
    siCalla();
    const acepto = (): void => {
      if (!abierta || vuelta !== mia) return;
      conCual = null;
      // Ya no hay nada que aceptar. Antes de Entrando, que le da el foco al título.
      titulo.textContent = o.motivo ?? tx("tEntrar");
      entrando();
      mia = vuelta;
    };
    const r = await b.entrar({ ...mandos, acepto }).catch((): Salio => ({ dice: tx("fallo") }));
    if (!abierta || vuelta !== mia) return;
    conCual = null;
    if (r === "no-acepto" || r === "cancelo") return termina("no");
    resolver(r, base, () => void conBilleteraDe(b));
  }

  if (enApp) {
    const afuera = q('[data-p="afuera"]');
    montarAbrirAfuera({ boton: afuera.firstElementChild as HTMLButtonElement, estado: afuera.lastElementChild as HTMLElement, lugar: afuera, ...(o.enlace ? { enlace: o.enlace } : {}), ...(o.entornoParaAbrir ? { entorno: o.entornoParaAbrir } : {}) });
  }

  /* ------------------------------------------------ los toques */
  tecla.addEventListener("click", () => deLaTecla());
  solo.addEventListener("click", () => deSolo());
  izquierda.addEventListener("click", () => deIzquierda());
  derecha.addEventListener("click", () => deDerecha());
  cancelarB.addEventListener("click", () => {
    deCancelar();
    ver(base);
  });
  q('[data-ir="correo"]').addEventListener("click", () => ver("correo"));
  q('[data-ir="billetera"]').addEventListener("click", () => void verBilleteras());
  q("[data-cuenta-de-prueba]").addEventListener("click", () => formas.prueba && void intentar(formas.prueba));
  campo.addEventListener("input", () => {
    yaConCodigo = false;
    mirarElCorreo();
  });
  campo.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (!tecla.hidden) deLaTecla();
  });
  atras.addEventListener("click", () => (paso === "codigo" ? ver("correo") : paso === "acepta" ? void verBilleteras() : ver(base)));
  q(".ent-x").addEventListener("click", () => cerrar());
  cerrarAlTocarElFondo(raiz, () => cerrar());

  const alTeclado = (e: KeyboardEvent): void => {
    // Con otra pantalla encima el teclado es de ella: también con el cartel que pide abrir la billetera.
    if (raiz.hasAttribute("inert") || document.querySelector("dialog[open]")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      return cerrar();
    }
    if (e.key !== "Tab") return;
    const van = [...vt.querySelectorAll<HTMLElement>(TOCABLES)].filter((x) => !x.closest("[hidden]")), primero = van[0], ultimo = van[van.length - 1], en = document.activeElement;
    if (!primero || !ultimo) return;
    if (!vt.contains(en)) {
      e.preventDefault();
      (e.shiftKey ? ultimo : primero).focus();
    } else if (e.shiftKey && (en === primero || en === titulo)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && en === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  };
  document.addEventListener("keydown", alTeclado, true);
  const mirada = new MutationObserver(ponerElTema);
  mirada.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  // En el iPhone el teclado tapa la página en lugar de achicarla: la ventana se queda con el alto que de verdad se ve. Agrandar con los dedos
  // también avisa, y ahí el alto viene dividido por lo agrandado: se deshace, o la ventana se achicaba justo cuando alguien quería leer.
  const visible = window.visualViewport;
  const alAchicarse = (): void => {
    if (visible) raiz.style.setProperty("--alto-visible", `${Math.round(visible.height * visible.scale)}px`);
  };
  visible?.addEventListener("resize", alAchicarse);
  // Volvió internet: la entrada vuelve sola.
  const alVolverLaRed = (): void => {
    if (paso === "sinred") reintentarTodo();
  };
  addEventListener("online", alVolverLaRed);

  function cerrar(si = false): void {
    if (!abierta) return;
    abierta = false;
    entro ||= si;
    if (!si) soltarLaBilletera();
    // Cerrarla mientras se termina de entrar es arrepentirse, igual que Cancelar: si no, la página quedaba esperando sin nada a la vista.
    if (!si && paso === "entrando") aviseCancelar?.();
    clearTimeout(recien);
    clearTimeout(relojDeGoogle);
    soltarRelojes();
    document.removeEventListener("keydown", alTeclado, true);
    removeEventListener("online", alVolverLaRed);
    visible?.removeEventListener("resize", alAchicarse);
    mirada.disconnect();
    escena.soltar();
    raiz.remove();
    o.alCerrar?.(entro);
    // El botón de la cabecera se vuelve a dibujar al entrar: el que estaba ya no está, y el foco va al nuevo.
    const vuelve = volverA?.isConnected ? volverA : document.querySelector<HTMLElement>("#wallet-box .cuenta-chip");
    vuelve?.focus({ preventScroll: true });
  }

  document.body.append(raiz);
  vt.classList.add("ent-recien");
  const recien = setTimeout(() => vt.classList.remove("ent-recien"), 900);
  ver(base, false);
  if (o.paso === "correo" && conCorreo) ver("correo", false);
  else if (o.paso === "billetera" && conBilletera) void verBilleteras(false);
  else if (base !== "app" && sinInternet()) fallo(() => reintentarTodo());
  aLaVista = true;
  titulo.focus({ preventScroll: true });

  /**
   * El «Un momento…» que ocupa el lugar de Google es un dibujo. A quien usa un lector de pantalla se lo dice una región que ya estaba en la página,
   * y solo si tarda: con lo de Google a mano llega enseguida y no hay nada que contar.
   */
  function esperandoGoogle(si: boolean): void {
    clearTimeout(relojDeGoogle);
    escena.esperar(si);
    if (si) vt.dataset.google = "espera";
    else delete vt.dataset.google;
    goo.setAttribute("aria-busy", String(si));
    if (!si) return void (dice.textContent = "");
    relojDeGoogle = setTimeout(() => void (goo.hidden || (dice.textContent = tx("cargando"))), DICE_QUE_CARGA_MS);
  }

  function reintentarTodo(): void {
    const estaba = googlePuesto;
    // Lo que falló sin internet ya no cuenta: se empieza de nuevo.
    pendiente = null;
    googleCaido = false;
    ver(base);
    if (estaba) o.google?.reintentar();
  }

  return {
    raiz,
    cerrar: (si = false) => cerrar(si),
    esperandoGoogle,
    entrando: (f) => entrando(f, true),
    nota,
    fallo: (probar, avisar) => {
      esperandoGoogle(false);
      googleCaido = true;
      const decirlo = (): void =>
        fallo(() => {
          googleCaido = false;
          ver(base);
          probar();
        }, avisar);
      if (paso === base || (paso === "entrando" && esperaAGoogle) || (paso === "correo" && !goo.hidden)) decirlo();
      else pendiente = decirlo;
    },
    volver: () => ver(base),
    leido,
  };
}
