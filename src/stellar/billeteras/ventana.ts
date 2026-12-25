import { WALLET_ERRORS } from "../wallet-lite";
import { puedeHaberCartel, type EnElToque } from "./en-el-toque";
import { tb } from "./textos";

/**
 * La ventana de una billetera que no es una extensión: su propia página, abierta al lado (en el celular, otra pestaña).
 *
 * El navegador solo deja abrir una ventana en un toque, o muy poco después. Al entrar hay toque. Al sellar pasan unos segundos armando la
 * transacción, así que la ventana se aparta en el toque y se la lleva a la billetera cuando está lista. Si no hay ninguna apartada y el navegador
 * no deja abrirla, se pide un toque más con un cartel: nunca queda esperando algo que no se ve. Mientras se sella no hay cartel: falla con su
 * motivo (`sinCartel`).
 */
const NOMBRE = "tinkazo-billetera";
const RASGOS = "popup,width=440,height=680";
/** Cada cuánto se mira si la persona cerró la ventana. */
export const MIRAR_MS = 400;

/** Lo que se lanza cuando la persona dijo que no, o cerró la ventana. El resto de la página ya lo entiende (`errores.ts`). */
export const dijoQueNo = (): Error => new Error(WALLET_ERRORS.rejected, { cause: new Error("User rejected the request") });

let apartada: Window | null = null;
/** De qué toque es la apartada: del último. */
let permiso = 0;
/** Corta lo que se le está pidiendo a la ventana. */
let cortar: (() => void) | null = null;

const sirve = (w: Window | null): w is Window => w !== null && !w.closed;

export const enSuVentana: EnElToque = {
  apartar() {
    // La billetera ya está contestando algo en su ventana, que es una sola: apartarla de nuevo y soltarla se la cerraría.
    if (cortar) return 0;
    if (sirve(apartada)) return ++permiso;
    apartada = window.open("", NOMBRE, RASGOS);
    if (!apartada) return 0;
    try {
      const d = apartada.document, h = d.createElement("h1"), p = d.createElement("p");
      d.title = "Tinkazo";
      d.documentElement.lang = document.documentElement.lang;
      d.body.style.cssText = "margin:0;min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;box-sizing:border-box;text-align:center;background:#171126;color:#fff6e9;font:600 20px/1.35 system-ui,sans-serif";
      h.style.cssText = "margin:0;font-size:34px";
      p.style.cssText = "margin:0";
      h.textContent = tb("momento");
      p.textContent = tb("noCierres");
      d.body.replaceChildren(h, p);
    } catch {
      /* quedó abierta la de una billetera de antes: sirve igual */
    }
    return ++permiso;
  },
  apartada: () => sirve(apartada),
  soltar(cual) {
    if (cual !== permiso) return;
    if (sirve(apartada)) apartada.close();
    apartada = null;
  },
};

/** Abre la dirección en la ventana apartada o en una nueva. `null` si el navegador no la deja. */
function abrir(direccion: string): Window | null {
  const lista = apartada;
  apartada = null;
  // La persona cerró la que se había apartado: es un no. Abrirle otra, o pedirle que permita las ventanas, no va.
  if (lista?.closed) throw dijoQueNo();
  if (sirve(lista)) {
    lista.location.replace(direccion);
    return lista;
  }
  return window.open(direccion, NOMBRE, RASGOS);
}

/** Deja de pedirle lo que se le estaba pidiendo, y cierra su ventana. */
export const cerrarLaVentana = (): void => cortar?.();
/** La ventana de la billetera sigue abierta: la persona puede estar creando su cuenta ahí. */
export const laVentanaSigue = (): boolean => cortar !== null;

export interface Charla<T> {
  listo(v: T): void;
  no(e: unknown): void;
}

/**
 * Abre la billetera y habla con ella. `hablar` recibe la ventana y con qué terminar, y devuelve cómo dejar de escuchar. Si la persona la cierra,
 * es un no. Al terminar se cierra sola. **Lo primero que hace es abrir**: hay que llamarla en el toque.
 */
export async function enLaVentana<T>(o: { direccion: string; nombre: string; logo: string }, hablar: (w: Window, c: Charla<T>) => () => void): Promise<T> {
  cortar?.();
  const w = abrir(o.direccion) ?? (await pedirUnToque(o));
  return new Promise<T>((resolve, reject) => {
    let soltar: () => void = () => undefined, cerrada = 0, termino = false;
    const fin = (f: () => void): void => {
      if (termino) return;
      termino = true;
      clearInterval(reloj);
      if (cortar === corte) cortar = null;
      soltar();
      if (!w.closed) w.close();
      f();
    };
    const corte = (): void => fin(() => reject(dijoQueNo()));
    // Dos miradas: lo que la billetera contestó justo antes de cerrarse todavía puede estar llegando.
    const reloj = setInterval(() => w.closed && ++cerrada > 1 && corte(), MIRAR_MS);
    cortar = corte;
    soltar = hablar(w, { listo: (v) => fin(() => resolve(v)), no: (e) => fin(() => reject(e)) });
    if (termino) soltar();
  });
}

/** El navegador no dejó abrir la ventana: un cartel con un solo botón, que es el toque que falta. */
function pedirUnToque(o: { direccion: string; nombre: string; logo: string }): Promise<Window> {
  if (!puedeHaberCartel()) return Promise.reject(new Error(WALLET_ERRORS.sinVentana));
  return new Promise((resolve, reject) => {
    const d = document.createElement("dialog"), img = document.createElement("img"), h = document.createElement("h2"), p = document.createElement("p"), si = document.createElement("button"), no = document.createElement("button");
    d.className = "bl-toque";
    d.style.cssText = "box-sizing:border-box;margin:auto;width:min(400px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:22px;border:0;border-radius:24px;background:#fffaf2;color:#191325;text-align:center;font-size:19px;line-height:1.3";
    h.id = "bl-toque-t";
    d.setAttribute("aria-labelledby", h.id);
    img.src = o.logo;
    img.alt = "";
    img.style.cssText = "display:block;width:64px;height:64px;margin:0 auto 10px;object-fit:contain";
    h.style.cssText = "margin:0 0 6px;font-size:clamp(20px,8vw,27px);line-height:1.1";
    p.style.cssText = "margin:0 0 18px";
    for (const [b, c] of [[si, "background:#ff5cb3;color:#191919"], [no, "background:#ece3f4;color:#191325;margin-top:10px"]] as const) {
      b.type = "button";
      b.style.cssText = `display:block;width:100%;min-height:58px;padding:8px 14px;border:0;border-radius:16px;font:inherit;font-weight:850;cursor:pointer;${c}`;
    }
    h.textContent = tb("falta");
    p.setAttribute("role", "status");
    p.textContent = tb("abri", o.nombre);
    si.textContent = tb("abrir", o.nombre);
    no.textContent = tb("cancelar");
    d.append(img, h, p, si, no);
    const fin = (f: () => void): void => {
      cortar = null;
      d.remove();
      f();
    };
    const corte = (): void => fin(() => reject(dijoQueNo()));
    cortar = corte;
    si.addEventListener("click", () => {
      const w = abrir(o.direccion);
      if (w) return fin(() => resolve(w));
      // Ni con el toque: el navegador tiene las ventanas bloqueadas. Se dice qué hacer, y el botón queda para probar otra vez.
      p.textContent = tb("bloqueada");
    });
    no.addEventListener("click", corte);
    d.addEventListener("cancel", (e) => {
      e.preventDefault();
      corte();
    });
    document.body.append(d);
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
    si.focus();
  });
}
