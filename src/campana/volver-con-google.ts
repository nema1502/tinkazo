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
 * (`celular-prestado.ts`), y si entró a recibir su premio cierra también su cuenta. En el navegador de una app, donde Google no deja entrar, la barra ofrece abrir la página afuera.
 *
 * El botón de Google vive en su propio lugar y no en la pantalla, que se pinta de nuevo cada tanto: sacarlo con su ventana abierta
 * perdería la respuesta. Baja solo cuando hace falta (`conectar-persona.ts`): la entrada de la página no lo carga.
 */
// La hoja viaja adentro del módulo: una que se pide aparte la tendría que nombrar la página, que está en su tope de peso.
import hoja from "./volver-con-google.css?inline";
import type { Lang } from "../idioma";
import type { MotivoDeAlta, ResultadoDelAlta } from "./celular";
import { nombreDeLaCredencial, type BotonDeGoogleDeVerdad } from "./google";

export const TEXTOS_DE_VOLVER: Record<Lang, Record<"titulo" | "noEsta" | "enApp" | "sacar" | "premioTitulo" | "premioNoEsta" | "premioEnApp", string>> = {
  es: {
    titulo: "¿Te anotaste? Entrá con la misma cuenta y mirá lo tuyo.",
    noEsta: "Con esa cuenta no encontramos nada en este sorteo. Si te anotaste con otra, probá con esa.",
    enApp: "¿Te anotaste? Abrí esta página en tu navegador y entrá con la misma cuenta.",
    sacar: "No soy yo, sacar de este celular",
    premioTitulo: "¿Ganaste y te falta tu premio? Entrá con la misma cuenta.",
    premioNoEsta: "Con esa cuenta no hay ningún premio por recibir. Si te anotaste con otra, probá con esa.",
    premioEnApp: "¿Ganaste y te falta tu premio? Abrí esta página en tu navegador y entrá con la misma cuenta.",
  },
  en: {
    titulo: "Did you join? Sign in with the same account to see yours.",
    noEsta: "We found nothing in this draw with that account. If you joined with another one, try that one.",
    enApp: "Did you join? Open this page in your browser and sign in with the same account.",
    sacar: "Not me, remove from this phone",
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
    sessionStorage.removeItem(`tinkazo.cara.${sala}`);
    if (token === null) sessionStorage.removeItem(`tinkazo.cara.${sala}.vuelve`);
    else sessionStorage.setItem(`tinkazo.cara.${sala}.vuelve`, nombreDeLaCredencial(token) ?? "");
  } catch {
    /* sin almacenamiento, se ve su silueta */
  }
}

export interface PiezasDeVolver {
  sala: string;
  /** Los textos de siempre de la página. */
  tx: (clave: string) => string;
  idioma: () => Lang;
  /** Lo que se le dice por cada motivo del alta que no salió. */
  textoDelMotivo: (motivo: MotivoDeAlta) => string;
  /** La lista ya se borró: vuelve solo quien ganó y no recibió. */
  soloPremios: () => boolean;
  montar: BotonDeGoogleDeVerdad["montar"];
  /** Le pasa a la sala el token que entregó Google. */
  entrar: (token: string) => Promise<ResultadoDelAlta>;
  /** La sala la reconoció: se olvida lo de quien estaba antes y la página empieza de nuevo. */
  alVolver: () => void;
  /** Quien volvió se va de este celular, y la página empieza de nuevo. */
  alSacar: () => void;
  /** La página está en el navegador de una app: su enlace, para abrirla afuera. */
  enApp?: { enlace: () => string };
}

/**
 * Dónde se ofrece: `abajo`, a la vista, donde la página no sabe quién es, o `pie`, donde ya dice el resultado de alguien. `sacar` también va
 * al pie, donde lo que dice es de alguien que volvió a entrar en este celular.
 */
export type LugarDeVolver = "abajo" | "pie" | "sacar";

const estilo = document.createElement("style");

/** Devuelve cómo ponerlo, cambiarlo de lugar o sacarlo (`null`). Llamarlo otra vez con lo mismo no toca nada. */
export function crearVolver(p: PiezasDeVolver): (raiz: HTMLElement, lugar: LugarDeVolver | null) => void {
  let seccion: HTMLElement | null = null;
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
    const arriba = raiz.querySelector<HTMLElement>("#cmp-estado");
    if (lugar === "abajo" && seccion) arriba?.style.setProperty("--cmp-cab", `${66 + seccion.offsetHeight}px`);
    else arriba?.style.removeProperty("--cmp-cab");
  }

  function sacar(raiz: HTMLElement): void {
    soltar?.();
    soltar = null;
    medida?.disconnect();
    medida = null;
    seccion?.remove();
    seccion = null;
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
    if (!estilo.isConnected) {
      estilo.textContent = hoja;
      document.head.append(estilo);
    }
    const nueva = document.createElement("section");
    nueva.id = "cmp-volver";
    nueva.className = lugar === "abajo" ? "cmp-volver cmp-volver-abajo" : "cmp-volver";
    seccion = nueva;
    const aviso = document.createElement("p");
    aviso.setAttribute("role", "status");
    if (lugar === "abajo") {
      aviso.textContent = dice(p.enApp ? "enApp" : "titulo");
      nueva.append(aviso);
      raiz.append(nueva);
      if (p.enApp) elDeAfuera(nueva, p.enApp.enlace);
      else elBoton(nueva, aviso);
      if (typeof ResizeObserver === "function") {
        medida = new ResizeObserver(() => dejarLugar(raiz, "abajo"));
        medida.observe(nueva);
      }
      dejarLugar(raiz, "abajo");
      return;
    }
    const soyOtra = document.createElement("button");
    soyOtra.type = "button";
    soyOtra.className = "cmp-otra-cuenta";
    soyOtra.textContent = lugar === "sacar" ? TEXTOS_DE_VOLVER[p.idioma()].sacar : p.tx("cpNoSoyYo");
    soyOtra.addEventListener("click", () => {
      if (lugar === "sacar") {
        cambiarDePersona(p.sala, null);
        return p.alSacar();
      }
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
