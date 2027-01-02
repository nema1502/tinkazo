/**
 * Con la lista cerrada, quien se anotó vuelve a lo suyo desde cualquier celular entrando con el mismo Google (issue 848): cambió de
 * teléfono, borró los datos del navegador, o dos personas se anotaron en el mismo aparato. La sala no anota a nadie nuevo: reconoce a la
 * persona y desde ahí este celular dice lo suyo, el mismo Ganaste con el mismo código.
 *
 * Va en una barra abajo cuando la página no sabe quién es (El sorteo ya se hizo, Ya cerró). Donde ya dice el resultado de alguien, al pie,
 * un botón chico para que entre otra persona. Con la lista sellada y durante el anuncio no aparece (`conectar-persona.ts`). Pasadas las 24
 * horas, si a alguien le falta su premio, la lista ya se borró y le habla solo a quien ganó: a los demás no se les puede decir nada.
 *
 * Quien volvió pudo hacerlo en el celular de otra persona: mientras ese celular diga lo suyo, el botón del pie lo saca de ahí
 * (`celular-prestado.ts`), con una pregunta corta antes, y si entró a recibir su premio cierra también su cuenta. En el navegador de una app, donde Google no deja entrar, la barra ofrece abrir la página afuera.
 *
 * El botón de Google vive en su propio lugar y no en la pantalla, que se pinta de nuevo cada tanto: sacarlo con su ventana abierta
 * perdería la respuesta. Baja solo cuando hace falta (`conectar-persona.ts`): la entrada de la página no lo carga.
 */
// La hoja viaja adentro del módulo: una que se pide aparte la tendría que nombrar la página, que está en su tope de peso.
import hoja from "./volver-con-google.css?inline";
import type { Lang } from "../idioma";
import type { MotivoDeAlta, ResultadoDelAlta } from "./celular";
import { nombreDeLaCredencial, type BotonDeGoogleDeVerdad } from "./google";

export const TEXTOS_DE_VOLVER: Record<Lang, Record<"titulo" | "noEsta" | "enApp" | "sacar" | "sacarPregunta" | "sacarSinVolver" | "sacarOtra" | "sacarOtraPregunta" | "sacarSi" | "premioTitulo" | "premioNoEsta" | "premioEnApp", string>> = {
  es: {
    titulo: "¿Te anotaste? Entrá con la misma cuenta y mirá lo tuyo.",
    noEsta: "Con esa cuenta no encontramos nada en este sorteo. Si te anotaste con otra, probá con esa.",
    enApp: "¿Te anotaste? Abrí esta página en tu navegador y entrá con la misma cuenta.",
    sacar: "No soy yo, sacar de este celular",
    sacarPregunta: "¿Lo sacamos de este celular? Quien se anotó puede volver a verlo entrando con su cuenta.",
    sacarSinVolver: "¿Lo sacamos de este celular?",
    sacarOtra: "Sacar a quien entró en este celular",
    sacarOtraPregunta: "¿Sacamos su cuenta de este celular? Puede volver a entrar cuando quiera.",
    sacarSi: "Sí, sacar",
    premioTitulo: "¿Ganaste y te falta tu premio? Entrá con la misma cuenta.",
    premioNoEsta: "Con esa cuenta no hay ningún premio por recibir. Si te anotaste con otra, probá con esa.",
    premioEnApp: "¿Ganaste y te falta tu premio? Abrí esta página en tu navegador y entrá con la misma cuenta.",
  },
  en: {
    titulo: "Did you join? Sign in with the same account to see yours.",
    noEsta: "We found nothing in this draw with that account. If you joined with another one, try that one.",
    enApp: "Did you join? Open this page in your browser and sign in with the same account.",
    sacar: "Not me, remove from this phone",
    sacarPregunta: "Remove it from this phone? Whoever joined can see it again by signing in with their account.",
    sacarSinVolver: "Remove it from this phone?",
    sacarOtra: "Remove whoever signed in on this phone",
    sacarOtraPregunta: "Remove their account from this phone? They can sign in again anytime.",
    sacarSi: "Yes, remove",
    premioTitulo: "Did you win and still need your prize? Sign in with the same account.",
    premioNoEsta: "There is no prize to get with that account. If you joined with another one, try that one.",
    premioEnApp: "Did you win and still need your prize? Open this page in your browser and sign in with the same account.",
  },
};

/**
 * De quién es ahora la pestaña, para que su muñeco salga después de la recarga (`cara/cara.ts`). Lo de quien estaba se olvida, y el nombre
 * se borra apenas se lee: guardado queda solo el dibujo, como siempre. Sin la cara nueva nadie lo leería, y no se deja.
 */
function cambiarDePersona(sala: string, token: string | null): void {
  if (import.meta.env.VITE_ANOTARSE_NUEVO !== "1") return;
  try {
    sessionStorage.removeItem(`tinkazo.cara2.${sala}`);
    if (token === null) sessionStorage.removeItem(`tinkazo.cara2.${sala}.vuelve`);
    else sessionStorage.setItem(`tinkazo.cara2.${sala}.vuelve`, nombreDeLaCredencial(token) ?? "");
  } catch {
    /* sin almacenamiento, se ve su silueta */
  }
}

/** Lo que hace falta para sacar de este celular a quien volvió a entrar. */
export interface PiezasDeSacar {
  sala: string;
  /** Los textos de siempre de la página. */
  tx: (clave: string) => string;
  idioma: () => Lang;
  /** Quien volvió se va de este celular, y la página empieza de nuevo. */
  alSacar: () => void;
  /** Si esa persona puede volver a entrar. Si no, la pregunta no lo promete. */
  dejaVolver?: () => boolean;
}

export interface PiezasDeVolver extends PiezasDeSacar {
  /** Lo que se le dice por cada motivo del alta que no salió. */
  textoDelMotivo: (motivo: MotivoDeAlta) => string;
  /** La lista ya se borró: vuelve solo quien ganó y no recibió. */
  soloPremios: () => boolean;
  montar: BotonDeGoogleDeVerdad["montar"];
  /** Este celular ya dice lo de alguien, aunque también se ofrezca entrar: el botón para sacarlo no lo nombra aparte. */
  diceLoSuyo?: () => boolean;
  /** Le pasa a la sala el token que entregó Google. */
  entrar: (token: string) => Promise<ResultadoDelAlta>;
  /** La sala la reconoció: se olvida lo de quien estaba antes y la página empieza de nuevo. */
  alVolver: () => void;
  /** La página está en el navegador de una app: su enlace, para abrirla afuera. */
  enApp?: { enlace: () => string };
}

/**
 * Dónde se ofrece: `abajo`, a la vista, donde la página no sabe quién es, o `pie`, donde ya dice el resultado de alguien. `sacar` también va
 * al pie, donde lo que dice es de alguien que volvió a entrar en este celular. Donde la pantalla no dice lo de nadie se nombra a quien entró:
 * `sacar-otra`, o `abajo-y-sacar` si además se puede entrar. Si la pantalla sí lo dice, con `abajo-y-sacar` ese botón va debajo de la barra.
 */
export type LugarDeVolver = "abajo" | "pie" | "sacar" | "sacar-otra" | "abajo-y-sacar";

const estilo = document.createElement("style");

/** El lugar de esto en la página, con su hoja. */
function laSeccion(abajo: boolean): HTMLElement {
  if (!estilo.isConnected) {
    estilo.textContent = hoja;
    document.head.append(estilo);
  }
  const s = document.createElement("section");
  s.id = "cmp-volver";
  s.className = abajo ? "cmp-volver cmp-volver-abajo" : "cmp-volver";
  return s;
}

const botonChico = (texto: string, alTocar: () => void): HTMLButtonElement => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cmp-otra-cuenta";
  b.textContent = texto;
  b.addEventListener("click", alTocar);
  return b;
};

/**
 * El botón para sacar a quien volvió. El primer toque pregunta: en su lugar van la pregunta, que recibe el foco, y las dos acciones.
 * `deOtra`: la pantalla no dice lo de quien entró, y el botón lo nombra.
 */
function ponerSacar(donde: HTMLElement, p: PiezasDeSacar, deOtra: boolean): void {
  const t = TEXTOS_DE_VOLVER[p.idioma()];
  const sacar = botonChico(deOtra ? t.sacarOtra : t.sacar, () => {
    const pregunta = document.createElement("p");
    pregunta.setAttribute("role", "status");
    pregunta.textContent = deOtra ? t.sacarOtraPregunta : p.dejaVolver?.() === false ? t.sacarSinVolver : t.sacarPregunta;
    pregunta.tabIndex = -1;
    const acciones = document.createElement("div");
    acciones.className = "cmp-volver-acciones";
    // Cancelar va primero, como en No soy yo de la espera: quien toca dos veces en el mismo lugar no saca nada.
    acciones.append(
      botonChico(p.tx("cpOlvidarNo"), () => {
        acciones.remove();
        pregunta.replaceWith(sacar);
        sacar.focus();
      }),
      botonChico(t.sacarSi, () => {
        cambiarDePersona(p.sala, null);
        p.alSacar();
      }),
    );
    sacar.replaceWith(pregunta, acciones);
    pregunta.focus();
  });
  donde.append(sacar);
}

/**
 * La pantalla de arriba le deja su alto a lo que va debajo: queda a la vista sin deslizar, y nada tapado. Sin nada debajo vuelve al suyo. Las
 * dos caras de la página miden la cabecera con nombres distintos, y su pantalla ocupa lo que esa cabecera deja.
 */
function dejarleLugar(arriba: HTMLElement | null, abajo: HTMLElement | null): void {
  for (const cabecera of arriba ? ["--cmp-cab", "--cab"] : []) {
    arriba?.style.removeProperty(cabecera);
    const alto = abajo && arriba ? getComputedStyle(arriba).getPropertyValue(cabecera).trim() : "";
    if (alto && abajo) arriba?.style.setProperty(cabecera, `calc(${alto} + ${abajo.offsetHeight}px)`);
  }
}

/** Solo sacar a quien volvió, sin la entrada, debajo de `estado`: para la página de una sala que ya no existe (`sala-borrada.ts`). */
export function pieDeSacar(estado: HTMLElement, p: PiezasDeSacar): HTMLElement {
  const pie = laSeccion(false);
  ponerSacar(pie, p, true);
  estado.after(pie);
  dejarleLugar(estado, pie);
  return pie;
}

/** Devuelve cómo ponerlo, cambiarlo de lugar o sacarlo (`null`). Llamarlo otra vez con lo mismo no toca nada. */
export function crearVolver(p: PiezasDeVolver): (raiz: HTMLElement, lugar: LugarDeVolver | null) => void {
  let seccion: HTMLElement | null = null;
  /** Debajo de la barra, cómo sacar de este celular a quien la pantalla nombra. */
  let pie: HTMLElement | null = null;
  let puesto = "";
  let soltar: (() => void) | null = null;
  let medida: ResizeObserver | null = null;
  /** El texto en el idioma de ahora, para todos o solo para quien ganó. */
  const dice = (que: "titulo" | "noEsta" | "enApp"): string => {
    const t = TEXTOS_DE_VOLVER[p.idioma()];
    return !p.soloPremios() ? t[que] : que === "titulo" ? t.premioTitulo : que === "noEsta" ? t.premioNoEsta : t.premioEnApp;
  };

  /** Con la barra puesta, la pantalla de arriba le deja su alto: nada queda tapado. */
  function dejarLugar(raiz: HTMLElement, lugar: LugarDeVolver | null): void {
    dejarleLugar(raiz.querySelector<HTMLElement>("#cmp-estado"), lugar?.startsWith("abajo") || lugar === "sacar-otra" ? seccion : null);
  }

  function sacar(raiz: HTMLElement): void {
    soltar?.();
    soltar = null;
    medida?.disconnect();
    medida = null;
    seccion?.remove();
    pie?.remove();
    seccion = pie = null;
    dejarLugar(raiz, null);
  }

  function elBoton(donde: HTMLElement, aviso: HTMLElement): void {
    const lugar = document.createElement("div");
    lugar.className = "cmp-google";
    donde.append(lugar);
    const fallo = (texto: string): void => {
      soltar?.();
      soltar = null;
      aviso.textContent = texto;
      const otra = document.createElement("button");
      otra.type = "button";
      otra.className = "primary";
      otra.textContent = p.tx("cpProbarDeNuevo");
      otra.addEventListener("click", () => {
        lugar.remove();
        aviso.textContent = dice("titulo");
        elBoton(donde, aviso);
      });
      lugar.replaceChildren(otra);
    };
    soltar = p.montar(
      lugar,
      (token) => {
        aviso.textContent = p.tx("cpEntrando");
        void p.entrar(token).then((r) => {
          if (r.ok) {
            cambiarDePersona(p.sala, token);
            return p.alVolver();
          }
          // El botón de Google sigue ahí: puede elegir otra cuenta.
          aviso.textContent = r.motivo === "cerro" || r.motivo === "quitada" ? dice("noEsta") : p.textoDelMotivo(r.motivo);
        });
      },
      () => fallo(p.tx("cpErrGoogle")),
      p.tx("cpCargando"),
    );
  }

  /** Abrir en el navegador, con el mismo ayudante que la primera pantalla. Baja aparte, y si no bajó el toque lo pide de nuevo. */
  function elDeAfuera(donde: HTMLElement, enlace: () => string): void {
    // Lo que pasó al tocar va en su propia línea: el ayudante la borra, y arriba queda dicho para qué es.
    const aviso = document.createElement("p");
    aviso.className = "cmp-volver-paso";
    aviso.setAttribute("role", "status");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "primary";
    b.textContent = p.tx("cpAbrirNavegador");
    let listo = false;
    const bajar = (): Promise<void> =>
      import("./abrir-en-app").then((m) => {
        if (!listo) m.ponerAbrirAfuera(b, aviso, donde, { tx: p.tx, idioma: p.idioma, enlace });
        listo = true;
      });
    let carga = bajar();
    carga.catch(() => undefined);
    b.addEventListener("click", () => {
      if (listo) return;
      carga = carga.catch(bajar);
      carga.then(() => b.click(), () => {
        aviso.textContent = p.tx("cpErrRed");
      });
    });
    donde.append(b, aviso);
  }

  return (raiz, lugar) => {
    const clave = lugar === null ? "" : `${lugar} ${p.idioma()} ${p.soloPremios()}`;
    if (clave === puesto && (lugar === null || seccion?.isConnected)) return;
    puesto = clave;
    sacar(raiz);
    if (lugar === null) return;
    const abajo = lugar === "abajo" || lugar === "abajo-y-sacar";
    const nueva = laSeccion(abajo);
    seccion = nueva;
    if (lugar === "sacar" || lugar === "sacar-otra") {
      ponerSacar(nueva, p, lugar === "sacar-otra");
      raiz.append(nueva);
      dejarLugar(raiz, lugar);
      return;
    }
    const aviso = document.createElement("p");
    aviso.setAttribute("role", "status");
    if (abajo) {
      aviso.textContent = dice(p.enApp ? "enApp" : "titulo");
      // La entrada va en su propio lugar: probar de nuevo la vuelve a armar ahí, y lo de sacar queda siempre después.
      const entrada = document.createElement("div");
      entrada.className = "cmp-volver-entrada";
      entrada.append(aviso);
      nueva.append(entrada);
      raiz.append(nueva);
      if (p.enApp) elDeAfuera(entrada, p.enApp.enlace);
      else elBoton(entrada, aviso);
      if (lugar === "abajo-y-sacar" && p.diceLoSuyo?.()) {
        // Adentro de la barra, en un celular chico taparía el botón de la pantalla.
        pie = laSeccion(false);
        pie.id = "cmp-volver-pie";
        ponerSacar(pie, p, false);
        raiz.append(pie);
      } else if (lugar === "abajo-y-sacar") ponerSacar(nueva, p, true);
      if (typeof ResizeObserver === "function") {
        medida = new ResizeObserver(() => dejarLugar(raiz, lugar));
        medida.observe(nueva);
      }
      dejarLugar(raiz, lugar);
      return;
    }
    const soyOtra = botonChico(p.tx("cpNoSoyYo"), () => {
      soyOtra.remove();
      aviso.textContent = dice("titulo");
      aviso.tabIndex = -1;
      nueva.append(aviso);
      elBoton(nueva, aviso);
      aviso.focus();
    });
    nueva.append(soyOtra);
    raiz.append(nueva);
  };
}
