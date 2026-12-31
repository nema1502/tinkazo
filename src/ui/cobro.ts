/**
 * Recibir mi premio de una campaña de personas con premios en dólares (`/?red=oficial&premio=1&cobrar=<sala>`, issue 584). La abre
 * quien ganó desde su celular. Entra como en cualquier premio (`premio-entrada.ts`) y acá, antes de abrir sus dólares digitales, su
 * cuenta queda sola en su fila de la sala. Nadie copia ni dicta una dirección.
 *
 * Donde la sala sabe de quién es el premio (issue 848) alcanza con haber entrado: si el correo de su sesión es el de quien se anotó, la
 * cuenta queda guardada sin preguntar nada, en cualquier aparato y sin la clave del enlace. Con otro correo no se guarda nada y se dice con
 * cuál entrar, tapado. Si no se pudo saber qué correo tiene su sesión, sigue por el celular donde se anotó, y si tampoco alcanza se dice
 * eso y no que entre con otra. Donde quien organiza abre el premio con su código, dejar la cuenta no alcanza: hasta que lo vea, esta entrada
 * muestra el código y a quién decírselo. Es la única pantalla con el código para quien cambió de celular, así que nada la pierde: al cerrarla,
 * o al ir a ver sus dólares digitales, queda a mano Ver mi código, y una recarga la vuelve a mostrar. Cuando quien organiza lo escribe, se
 * entera sola, también con la ventana cerrada. Todo lo que sigue es el camino de las demás salas, con la llave que ese celular guardó al anotarse.
 *
 * Antes de guardar nada dice de quién es el premio, con el nombre con que se anotó, y a qué cuenta va: en un celular prestado puede haber
 * entrado otra persona. Un toque para que sí y otro para usar otra cuenta. Si ese nombre no se puede leer no se guarda nada: se avisa, y
 * vuelve a empezar desde la página del sorteo. Si ya hay otra cuenta guardada dice cuál, con su hora y sus letras,
 * porque pudo dejarla otra persona. La puede cambiar desde acá mismo mientras quien organiza no lo esté mandando. Si empezó a mandarlo se
 * le dice que por ahora no: ese envío puede no salir, y entonces la cuenta se puede cambiar otra vez. Si ya salió, que ya no. Con cada cuenta vienen cuatro letras, las mismas que ve quien organiza: volver a
 * abrir Recibir mi premio las muestra de nuevo. Si desde este navegador no se puede (no es el del celular donde se anotó), se le dice que
 * lo abra en ese celular. Para quien ya no puede (navegación privada, datos borrados) hay siempre un botón que le avisa a quien organiza, con
 * un mensaje que ya lleva su cuenta. Mandarla no alcanza si esa cuenta todavía no puede recibir: después del aviso, al cerrar la ventana se
 * abren sus dólares digitales, donde está Preparar mi cuenta. Mientras ninguna cuenta quede guardada, el premio la sigue esperando y Recibir
 * mi premio queda a mano. Nunca se le pide que busque ni que pase una dirección.
 *
 * La dirección de la página no se limpia hasta terminar, así una recarga en el medio la retoma.
 */
import { type HayQueEsperar, type MiPremio, type NoSeDejo, type OtroCorreo, llaveGuardadaDe, miPremio, miPremioConSesion } from "../campana/cuenta-del-premio";
import { horaTexto } from "../campana/formato";
import { leerMemoria } from "../campana/memoria";
import { descifrarEquipo } from "../equipos/datos";
import { getLang } from "../i18n";
import type { Lang } from "../idioma";
import { servicioDeSala } from "../sala/cliente";
import { activeWallet } from "../stellar/wallet-lite";
import { AVISO_DE_QUIEN_GANO } from "./aviso-de-quien-gano";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import { cerrarParaCambiar } from "./cambiar-de-cuenta";
import { cobraEnEsteCelular } from "./cobro-prestado";
import { permitirPasoDelPremio } from "./cuenta-lista-flujo";
import { laCuentaYaSalio } from "./cuenta-tapada";
import "./cobro.css";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import { MIRAR_MS, alTocarSellar, enElMomento } from "./linea-fuera-del-sorteo";
import { mandarTexto } from "./mandar";
import { faltaMostrarElCodigo, olvidarElPremioQueEspera } from "./premio-esperando-guardado";
import { cerrarSesion, currentSession } from "./wallet-ui";
import { recargarPagina } from "../se-va";

const ES = {
  titulo: "Recibir mi premio",
  momento: "Un momento.",
  va: "El premio de {nombre} va a tu cuenta {cuenta}.",
  vaSinNombre: "Tu premio va a tu cuenta {cuenta}.",
  da: "Lo da {empresa}.",
  hayOtra: "Ya hay otra cuenta guardada: {cuenta}.",
  hayOtraDesde: "Está desde las {hora} y sus letras son {letras}.",
  cambiamos: "¿La cambiamos por esta?",
  si: "Sí, es la mía",
  cambiar: "Sí, cambiarla",
  otra: "Usar otra cuenta",
  ok: "Listo. Quien organiza ya tiene tu cuenta para mandarte el premio.",
  ya: "Quien organiza ya la tiene.",
  letras: "Tus letras son {letras}. Si te las pide, decíselas.",
  sale: "Quien organiza empezó a mandar tu premio a esta cuenta. Si en unos minutos no te llegó, avisale.",
  "en-camino": "Quien organiza empezó a mandar tu premio a otra cuenta, no a esta, y por ahora no se puede cambiar. Si esa cuenta no es tuya, avisale y mostrale tu código. En unos minutos volvé a tocar Recibir mi premio en la página del sorteo.",
  salio: "Quien organiza ya mandó tu premio a esta cuenta.",
  "salio-a-otra": "Quien organiza ya mandó tu premio a otra cuenta, no a esta, y ya no se puede cambiar. Si esa cuenta no es tuya, avisale y mostrale tu código.",
  "salio-visto": "Tu premio ya se mandó. Si no lo ves en esta cuenta, lo recibiste en otra.",
  anotado: "Quien organiza dice que ya te mandó este premio. Si no te llegó, avisale y mostrale tu código.",
  "no-llega": "Desde este navegador tu cuenta no llega sola. Abrí la página del sorteo en el celular donde te anotaste y tocá ahí Recibir mi premio. Si no podés, avisale a quien organiza.",
  "sin-nombre": "No pudimos ver de quién es este premio y no guardamos tu cuenta. Volvé a la página del sorteo y tocá de nuevo Recibir mi premio. Si no podés, avisale a quien organiza.",
  apagada: "Ahora no se puede guardar tu cuenta. Probá más tarde o avisale a quien organiza.",
  red: "No pudimos hablar con el sorteo. Probá de nuevo.",
  muchas: "Cambiaste de cuenta muchas veces seguidas y esta no quedó guardada. Esperá {minutos} y tocá Probar de nuevo.",
  minuto: "un minuto",
  minutos: "{n} minutos",
  ver: "Ver mis dólares digitales",
  avisar: "Avisarle a quien organiza",
  aviso: AVISO_DE_QUIEN_GANO.es,
  avisoCopiado: "Copiamos el mensaje. Pegalo donde hables con quien organiza.",
  avisoManual: "Si no se mandó, copiá este mensaje para quien organiza:",
  avisoLista: "Para que te llegue, tu cuenta tiene que estar lista. Al cerrar esta ventana te mostramos si falta algo.",
  siNoPodes: "Si no podés, avisale a quien organiza.",
  probar: "Probar de nuevo",
  falta: "Tu premio todavía no tiene dónde llegar.",
  otroCorreo: "Entrá con la cuenta con la que te anotaste, {con}.",
  otroSinCorreo: "Entrá con la cuenta con la que te anotaste.",
  conGoogle: "Este premio se recibe entrando con Google. Usá la cuenta con la que te anotaste, {con}.",
  conGoogleSinCorreo: "Probá entrar con Google, con la cuenta con la que te anotaste.",
  esa: "Entrar con esa cuenta",
  sinCorreo: "No pudimos comprobar el correo de tu cuenta y no guardamos nada. Probá de nuevo. Si no podés, avisale a quien organiza.",
  codigo: "Tu cuenta quedó guardada. Mostrale o decile este código a {empresa} y te manda el premio.",
  organiza: "quien organiza",
  faltaCodigo: "Falta que {empresa} vea tu código.",
  verCodigo: "Ver mi código",
  cerrar: "Cerrar",
  visto: "Listo, {empresa} ya vio tu código.",
};
type Clave = keyof typeof ES;

/** Los textos de esta entrada, con sus dos idiomas: bajan con ella y no con la página. */
export const TEXTOS_DEL_COBRO: Record<Lang, Record<Clave, string>> = {
  es: ES,
  en: {
    titulo: "Get my prize",
    momento: "One moment.",
    va: "The prize of {nombre} goes to your account {cuenta}.",
    vaSinNombre: "Your prize goes to your account {cuenta}.",
    da: "It is given by {empresa}.",
    hayOtra: "There is already another account saved: {cuenta}.",
    hayOtraDesde: "It has been there since {hora} and its letters are {letras}.",
    cambiamos: "Do we change it for this one?",
    si: "Yes, it is mine",
    cambiar: "Yes, change it",
    otra: "Use another account",
    ok: "Done. The organizer already has your account to send you the prize.",
    ya: "The organizer already has it.",
    letras: "Your letters are {letras}. If they ask for them, say them.",
    sale: "The organizer started sending your prize to this account. If it hasn't arrived in a few minutes, tell them.",
    "en-camino": "The organizer started sending your prize to another account, not to this one, and it can't be changed for now. If that account isn't yours, tell them and show them your code. In a few minutes, tap Get my prize again on the draw page.",
    salio: "The organizer already sent your prize to this account.",
    "salio-a-otra": "The organizer already sent your prize to another account, not to this one, and it can't be changed anymore. If that account isn't yours, tell them and show them your code.",
    "salio-visto": "Your prize was already sent. If you don't see it in this account, you got it in another one.",
    anotado: "The organizer says this prize was already sent to you. If it didn't arrive, tell them and show them your code.",
    "no-llega": "From this browser your account doesn't get there by itself. Open the draw page on the phone you used to join and tap Get my prize there. If you can't, tell the organizer.",
    "sin-nombre": "We couldn't see whose prize this is and we didn't save your account. Go back to the draw page and tap Get my prize again. If you can't, tell the organizer.",
    apagada: "Your account can't be saved right now. Try later or tell the organizer.",
    red: "We couldn't reach the draw. Try again.",
    muchas: "You changed the account many times in a row and this one was not saved. Wait {minutos} and tap Try again.",
    minuto: "one minute",
    minutos: "{n} minutes",
    ver: "See my digital dollars",
    avisar: "Tell the organizer",
    aviso: AVISO_DE_QUIEN_GANO.en,
    avisoCopiado: "We copied the message. Paste it wherever you talk to the organizer.",
    avisoManual: "If it wasn't sent, copy this message for the organizer:",
    avisoLista: "For it to arrive, your account has to be ready. When you close this window, we show you if anything is missing.",
    siNoPodes: "If you can't, tell the organizer.",
    probar: "Try again",
    falta: "Your prize has nowhere to arrive yet.",
    otroCorreo: "Sign in with the account you used to join, {con}.",
    otroSinCorreo: "Sign in with the account you used to join.",
    conGoogle: "To get this prize, sign in with Google. Use the account you joined with, {con}.",
    conGoogleSinCorreo: "Try signing in with Google, with the account you joined with.",
    esa: "Sign in with that account",
    sinCorreo: "We couldn't check the email of your account and nothing was saved. Try again. If you can't, tell the organizer.",
    codigo: "Your account was saved. Show or tell this code to {empresa} and they will send you the prize.",
    organiza: "the organizer",
    faltaCodigo: "{empresa} still has to see your code.",
    verCodigo: "See my code",
    cerrar: "Close",
    visto: "Done, {empresa} already saw your code.",
  },
};
/** El texto en el idioma de la persona. `valor` va en su único lugar, tal cual: un nombre raro no se lee como otra marca. */
const tx = (clave: Clave, valor = ""): string => TEXTOS_DEL_COBRO[getLang()][clave].replace(/\{(?:cuenta|empresa|letras|con)\}/, () => valor);
const corta = (cuenta: string): string => `${cuenta.slice(0, 4)}…${cuenta.slice(-4)}`;

/** La cuenta como la ve la persona: el principio y el final de la dirección, y su nombre si se sabe y no salió ya en otra pestaña (#718). */
function aLaVista(cuenta: string): string {
  const s = laCuentaYaSalio() ? null : currentSession();
  const nombre = s?.address === cuenta ? (s.name ?? "").trim() : "";
  return nombre === "" ? corta(cuenta) : `${corta(cuenta)} (${nombre})`;
}

/** Quién da el premio, si este celular lo recuerda: así se sabe cuál es. */
function deLaEmpresa(sala: string): string[] {
  try {
    const empresa = leerMemoria(localStorage, sala, Date.now())?.premioDatos?.empresa;
    return empresa ? [tx("da", empresa)] : [];
  } catch {
    return []; // sin almacenamiento no se sabe
  }
}

/** El nombre con que se anotó quien ganó, o vacío si este celular no lo puede leer: falta la clave en el enlace, o el nombre no se entiende. */
async function nombreDeQuienGano(p: MiPremio, clave: string | null): Promise<string> {
  return p.d === undefined || clave === null ? "" : ((await descifrarEquipo(clave, p.d).catch(() => null))?.nombre ?? "").trim();
}

/** De quién es el premio y a qué cuenta va. */
function dondeVa(nombre: string, cuenta: string): string {
  const [antes, despues] = TEXTOS_DEL_COBRO[getLang()].va.split("{nombre}") as [string, string];
  return nombre === "" ? tx("vaSinNombre", aLaVista(cuenta)) : antes + nombre + despues.replace("{cuenta}", () => aLaVista(cuenta));
}

/** La otra cuenta que ya está guardada, con su hora y sus letras para reconocerla, sin decir quién la dejó: eso no se sabe. */
function laQueYaEsta(p: MiPremio, cuenta: string): string {
  const { dejada, letras } = p;
  const desde =
    dejada === undefined || letras === undefined
      ? []
      : [TEXTOS_DEL_COBRO[getLang()].hayOtraDesde.replace("{hora}", horaTexto(dejada, Intl.DateTimeFormat().resolvedOptions().timeZone, getLang())).replace("{letras}", () => letras)];
  return [tx("hayOtra", corta(cuenta)), ...desde, tx("cambiamos")].join(" ");
}

/** Cambió la cuenta muchas veces seguidas: cuánto tiene que esperar, en minutos y redondeado para arriba. */
function hayQueEsperar(segundos: number): string {
  const n = Math.max(1, Math.ceil(segundos / 60));
  const textos = TEXTOS_DEL_COBRO[getLang()];
  return textos.muchas.replace("{minutos}", n === 1 ? textos.minuto : textos.minutos.replace("{n}", String(n)));
}

/** Las cuatro letras de la cuenta que dejó, si la sala las dijo. */
const conLetras = (p: MiPremio): string[] => (p.letras === undefined ? [] : [tx("letras", p.letras)]);

let ventanas = 0;

/** El código que hay que mostrar, y qué mirar mientras está a la vista: recibe cómo cerrar la ventana y devuelve cómo dejar de mirar. */
interface ConCodigo {
  codigo: string;
  mirar: (cerrar: () => void) => () => void;
}

/**
 * Una ventana con sus líneas y sus botones, el primero como acción principal. Devuelve la clave del que la persona tocó, o `null` si
 * la cerró. Con un código a la vista no hay acción principal: lo que sigue es mostrarlo, y ningún botón tiene el foco, para que una tecla no
 * lo saque de la pantalla. `avisarle` es lo que hace el botón Avisarle a quien organiza: no cierra la ventana, y lo que diga ocupa el lugar
 * de las líneas.
 */
function ventana(lineas: string[], claves: Clave[], conCodigo?: ConCodigo, avisarle?: (decir: (...textos: string[]) => void) => void): Promise<Clave | null> {
  return new Promise((listo) => {
    let tocado: Clave | null = null;
    let dejarDeMirar = (): void => undefined;
    const codigo = conCodigo?.codigo;
    const d = abrirDialogo({
      titulo: tx("titulo"),
      onCerrar: () => {
        dejarDeMirar();
        listo(tocado);
      },
    });
    const dicho = document.createElement("div");
    dicho.id = `cobro-${++ventanas}`;
    dicho.className = "cobro-dicho";
    dicho.setAttribute("role", "status");
    dicho.style.overflowWrap = "anywhere";
    const decir = (...textos: string[]): void =>
      dicho.replaceChildren(
        ...textos.map((texto) => {
          const p = document.createElement("p");
          p.textContent = texto;
          return p;
        }),
      );
    decir(...lineas);
    d.cuerpo.append(dicho);
    if (codigo !== undefined) {
      const grande = document.createElement("p");
      grande.className = "cobro-codigo";
      grande.id = `cobro-codigo-${ventanas}`;
      // Cifra por cifra: así lo dice el lector de pantalla, y no como un número de cuatro mil.
      grande.setAttribute("role", "img");
      grande.setAttribute("aria-label", [...codigo].join(" "));
      grande.textContent = codigo;
      Object.assign(grande.style, { margin: "12px 0 0", fontSize: "clamp(44px, 14vw, 64px)", fontWeight: "800", letterSpacing: ".12em", lineHeight: "1.1", textAlign: "center" });
      d.cuerpo.append(grande);
    }
    // Al abrirse, el lector de pantalla dice las líneas además del título.
    d.card.setAttribute("aria-describedby", codigo === undefined ? dicho.id : `${dicho.id} cobro-codigo-${ventanas}`);
    for (const [i, clave] of claves.entries()) {
      const principal = i === 0 && codigo === undefined;
      const b = principal ? botonPrincipal(tx(clave)) : document.createElement("button");
      if (!principal) {
        b.type = "button";
        b.className = "mini ghost";
        b.textContent = tx(clave);
      }
      b.dataset.cobro = clave;
      b.addEventListener("click", () => {
        if (clave === "avisar") return avisarle?.(decir);
        tocado = clave;
        d.cerrar();
      });
      d.pie.append(b);
      if (principal) b.focus({ preventScroll: true });
    }
    if (conCodigo) dejarDeMirar = conCodigo.mirar(d.cerrar);
  });
}

/** Con el código a la vista, cada cuánto se mira si quien organiza ya lo escribió, y hasta cuándo con la página quieta. */
export const MIRAR_EL_CODIGO_MS = 15_000;
const MIRAR_DURANTE_MS = 10 * 60_000;

/**
 * Pregunta cómo va hasta que quien organiza escriba el código, solo con la página a la vista. Volver a la página pregunta en el momento.
 * Devuelve cómo dejar de preguntar. Lo que no se pudo saber no cambia nada.
 */
function esperarQueLoVean(comoVa: () => Promise<MiPremio | null>, alVerlo: (p: MiPremio) => void): () => void {
  let hasta = Date.now() + MIRAR_DURANTE_MS;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let termino = false;
  let enVuelo = false;
  const despues = (): void => {
    clearTimeout(reloj);
    if (!termino) reloj = setTimeout(() => void mirar(), MIRAR_EL_CODIGO_MS);
  };
  async function mirar(): Promise<void> {
    if (termino || enVuelo || document.visibilityState === "hidden" || Date.now() >= hasta) return;
    enVuelo = true;
    const p = await comoVa().catch(() => null);
    enVuelo = false;
    if (termino) return;
    if (p === null || (p.codigo !== undefined && p.estado === undefined)) return despues();
    dejar();
    alVerlo(p);
  }
  const alVolver = (): void => {
    if (document.visibilityState === "hidden") return;
    hasta = Date.now() + MIRAR_DURANTE_MS;
    clearTimeout(reloj);
    void mirar();
  };
  function dejar(): void {
    termino = true;
    clearTimeout(reloj);
    document.removeEventListener("visibilitychange", alVolver);
  }
  document.addEventListener("visibilitychange", alVolver);
  despues();
  return dejar;
}

/** Cuánto se espera a la sala sin decir nada: si contesta antes, no parpadea ninguna ventana. */
const SIN_DECIR_MS = 400;

/** Espera a la sala con una ventana que lo dice si tarda. `null` si la persona la cerró sin esperar. */
function conEspera<R>(pedido: Promise<R>): Promise<R | null> {
  return new Promise((listo) => {
    let abierta: { cerrar: () => void } | null = null;
    const reloj = setTimeout(() => {
      const d = abrirDialogo({ titulo: tx("titulo"), onCerrar: () => listo(null) });
      const p = document.createElement("p");
      p.setAttribute("role", "status");
      p.textContent = tx("momento");
      d.cuerpo.append(p);
      abierta = d;
    }, SIN_DECIR_MS);
    void pedido.then((r) => {
      clearTimeout(reloj);
      // Primero la respuesta: cerrar la ventana después ya no cuenta como que la cerró la persona.
      listo(r);
      abierta?.cerrar();
    });
  });
}

/** Lo que dice la línea de abajo a su dueña, y lo que hace su botón. */
interface LoQueFalta {
  falta: string;
  dice: string;
  alTocar: () => void;
}

/** Saca la línea de abajo y deja de mirar quién está adentro. */
let sacarLaOferta = (): void => undefined;

/**
 * Cerró sin terminar: abajo, sin tapar nada, queda qué falta y el botón que vuelve a empezar. Una sola línea a la vez. Lo que dice es de
 * `cuenta`: si sale o entra con otra, queda solo cómo seguir. Con `data-cobro` no la saca ni un aviso nuevo ni el paso de preparar la cuenta,
 * que es lo primero que toca quien estrena la suya: sin esta línea no tendría cómo volver a su código. En el momento del sorteo no está
 * (`linea-fuera-del-sorteo.ts`), y vuelve al cerrarse el resultado. `mirar` sigue preguntando mientras la línea esté puesta, y cambia lo que
 * dice cuando quien organiza ya vio el código: nadie vuelve hasta donde está la empresa por algo que ya pasó.
 * Sin un código que mostrar lleva también Cerrar, que limpia la dirección: en este navegador puede no resolverse nunca, y una recarga no
 * tiene que volver a abrir la ventana. El premio la sigue esperando.
 */
function ofrecer(otraVez: () => void, cuenta: string, suya?: LoQueFalta, mirar?: (cambiar: (ahora: LoQueFalta) => void) => () => void): void {
  sacarLaOferta();
  const deEstaCuenta = (): LoQueFalta | undefined => (currentSession()?.address === cuenta ? suya : undefined);
  const linea = document.createElement("div");
  linea.className = "wallet-notice";
  linea.dataset.cobro = "oferta";
  linea.setAttribute("role", "status");
  const p = document.createElement("p");
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mini";
  const pintar = (): void => {
    linea.hidden = enElMomento();
    const { falta, dice } = deEstaCuenta() ?? { falta: tx("falta"), dice: tx("titulo") };
    // Solo si cambia: un lector de pantalla no la dice de nuevo cada vez que se mira.
    if (p.textContent !== falta) p.textContent = falta;
    if (b.textContent !== dice) b.textContent = dice;
  };
  b.addEventListener("click", () => {
    if (enElMomento()) return pintar();
    const tocar = deEstaCuenta()?.alTocar ?? otraVez;
    sacarLaOferta();
    tocar();
  });
  document.addEventListener("tinkazo:sesion", pintar);
  const reloj = setInterval(() => (linea.isConnected ? pintar() : sacarLaOferta()), MIRAR_MS);
  const dejarDeOir = alTocarSellar(pintar);
  const dejarDeMirar = mirar?.((ahora) => {
    suya = ahora;
    pintar();
  });
  sacarLaOferta = () => {
    sacarLaOferta = () => undefined;
    document.removeEventListener("tinkazo:sesion", pintar);
    clearInterval(reloj);
    dejarDeOir();
    dejarDeMirar?.();
    linea.remove();
  };
  pintar();
  linea.append(p, b);
  if (suya === undefined) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "mini ghost";
    x.dataset.cobro = "cerrar";
    x.textContent = tx("cerrar");
    x.addEventListener("click", () => {
      sacarLaOferta();
      limpiarLaDireccion();
    });
    // Los dos en una fila con aire, que se parte sola en una pantalla angosta.
    const fila = document.createElement("div");
    fila.className = "wallet-notice-acciones";
    fila.style.marginTop = "8px";
    fila.append(b, x);
    linea.append(fila);
  }
  // Con otro aviso a la vista va antes que él: así espera escondida (`cobro.css`) y aparece al cerrarlo.
  const aviso = document.querySelector("body > .wallet-notice:not([data-cobro], .arriba)");
  if (aviso) aviso.before(linea);
  else document.body.append(linea);
}

/** Saca `premio`, `cobrar` y la clave de la dirección: una recarga ya no vuelve a empezar. */
function limpiarLaDireccion(): void {
  try {
    const u = new URL(location.href);
    u.searchParams.delete("premio");
    u.searchParams.delete("cobrar");
    if (u.hash.startsWith("#cobrar=")) u.hash = "";
    history.replaceState(history.state, "", u.toString());
  } catch {
    /* sin historial, la dirección queda como está */
  }
}

/** El token de la sesión con que entró. `null` si no se pudo leer, y `undefined` con una billetera de afuera, que no tiene ninguno. */
async function tokenDeLaSesion(): Promise<string | null | undefined> {
  const w = activeWallet() as unknown as { tokenDeSesion?: () => Promise<string | null> } | null;
  return typeof w?.tokenDeSesion === "function" ? w.tokenDeSesion().catch(() => null) : undefined;
}

function laLlave(sala: string): string | null {
  try {
    return llaveGuardadaDe(sala, localStorage);
  } catch {
    return null;
  }
}

/** La cuenta que ya se le pasó a quien organiza y que todavía no se miró en sus dólares digitales: puede no estar lista para recibir. */
let avisada: string | null = null;

/**
 * Deja su cuenta en la sala: sola si su sesión es la de quien se anotó, o con su sí después de decirle de quién es el premio. Al final
 * abre sus dólares digitales, que dicen cómo terminó.
 * `clave` es la del enlace del evento, para leer el nombre con que se anotó: sin ese nombre no se guarda ninguna cuenta.
 */
export async function cobrarElPremio(sala: string, cuenta: string, clave: string | null = null): Promise<void> {
  sacarLaOferta();
  // Preparar mi cuenta es el paso de siempre: el de recibir un premio espera un acceso que en estas campañas no llega.
  permitirPasoDelPremio(null);
  try {
    cobraEnEsteCelular(localStorage, sala);
  } catch {
    /* sin almacenamiento */
  }
  /** Vuelve a empezar con quien está adentro ahora, que puede no ser quien estaba: su cuenta es la que va con su sesión. */
  const otraVez = async (): Promise<void> => {
    const ahora = currentSession()?.address;
    // Salió: la dirección sigue como estaba, y la página recargada le pide que entre.
    if (ahora === undefined) return recargarPagina();
    return cobrarElPremio(sala, ahora, clave);
  };
  /** Su cuenta no llegó sola: el mensaje para quien organiza ya la lleva, y nadie copia ni dicta nada. Falta que pueda recibir, y se le dice. */
  const avisarle = (decir: (...textos: string[]) => void): void => {
    const aviso = tx("aviso", cuenta);
    void mandarTexto(aviso)
      .catch(() => null)
      .then((como) => {
        // Cerró el menú del teléfono sin mandarlo: sigue lo que había.
        if (como === "cancelado") return;
        avisada = cuenta;
        // El mensaje queda siempre a la vista: quien habla con quien organiza por otra app no puede usar WhatsApp.
        decir(tx(como === "copy" ? "avisoCopiado" : "avisoManual"), aviso, tx("avisoLista"));
      });
  };
  const verMisDolares = (dicho?: string, dichoMal = false): Promise<void> => {
    avisada = null;
    return import("./saldo")
      .then((m) => m.abrirSaldo({ address: cuenta }, {}, dicho === undefined ? {} : { dicho, ...(dichoMal ? { dichoMal } : {}) }))
      .catch(() => avisarQueNoCargo());
  };
  /**
   * No quedó ninguna cuenta guardada: el premio la sigue esperando, y Recibir mi premio queda a mano. Si ya se la pasó a quien organiza, se
   * abren sus dólares digitales aunque solo haya cerrado: ahí se ve si puede recibir, y está Preparar mi cuenta.
   */
  const quedaEsperando = async (eligio: Clave | null): Promise<void> => {
    ofrecer(() => void otraVez(), cuenta);
    if (eligio === "ver" || avisada === cuenta) return verMisDolares();
  };
  /** Con la dirección como estaba, la página recargada vuelve a pedir que entre, y la que entra también se pregunta. */
  const entrarConOtra = async (quedarse: () => void = () => ofrecer(() => void otraVez(), cuenta)): Promise<void> => {
    if (await cerrarParaCambiar(cerrarSesion)) return recargarPagina();
    // Otra pestaña está usando la cuenta y el aviso ya lo dice: al cerrarlo queda abajo cómo volver a su premio.
    quedarse();
  };
  const noLlega = async (porque: "no-llega" | "sin-nombre" = "no-llega"): Promise<void> => {
    const eligio = await ventana([tx(porque)], ["avisar", "ver", "otra"], undefined, avisarle);
    return eligio === "otra" ? entrarConOtra() : quedaEsperando(eligio);
  };

  const llave = laLlave(sala);
  /** Pregunta hasta que la sala conteste. `null` si la persona lo dejó: ya tiene cómo seguir. */
  const hastaQueConteste = async <R extends string | object>(pedido: () => Promise<R | HayQueEsperar | "red" | "apagada">): Promise<Exclude<R, "red" | "apagada" | HayQueEsperar> | null> => {
    for (;;) {
      const r = await conEspera(pedido());
      if (r !== null && r !== "red" && r !== "apagada" && !(typeof r === "object" && "esperaS" in r)) return r as Exclude<R, "red" | "apagada" | HayQueEsperar>;
      // Si la sala no contesta, o pide esperar, no queda encerrada: puede ver sus dólares digitales y probar más tarde.
      // Con la sala apagada o sin contestar, además, avisarle a quien organiza: puede seguir así por horas, y en otro celular tampoco se
      // podría. Con muchos cambios no: alcanza con esperar lo que dice, y la última que guardó sigue valiendo.
      const sigue =
        r === null
          ? null
          : typeof r === "string"
            ? await ventana([tx(r as "red" | "apagada")], ["probar", "avisar", "ver"], undefined, avisarle)
            : await ventana([hayQueEsperar((r as HayQueEsperar).esperaS)], ["probar", "ver"]);
      if (sigue === "probar") continue;
      await quedaEsperando(sigue);
      return null;
    }
  };

  /**
   * Su cuenta ya está, y falta que quien lo da vea su código: sin eso no se lo mandan. Queda como un premio que espera. Hasta que lo vea, la
   * dirección no se limpia y queda abajo Ver mi código, también si fue a ver sus dólares digitales. `comoVa` pregunta por el mismo camino
   * que trajo este código: en un celular compartido, la llave puede ser la de otra persona que también ganó.
   */
  const mostrarElCodigo = async (p: MiPremio, codigo: string, comoVa: () => Promise<unknown>): Promise<void> => {
    faltaMostrarElCodigo(sala);
    const empresa = p.empresa || tx("organiza");
    const soloElPremio = async (): Promise<MiPremio | null> => {
      const r = await comoVa();
      return typeof r === "object" && r !== null && !("esperaS" in r) && !("otroCorreo" in r) ? (r as MiPremio) : null;
    };
    let visto: MiPremio | null = null;
    const eligio = await ventana([tx("codigo", empresa)], ["ver", "otra"], {
      codigo,
      mirar: (cerrar) =>
        esperarQueLoVean(soloElPremio, (como) => {
          visto = como;
          cerrar();
        }),
    });
    if (visto !== null) return terminar(visto, comoVa);
    const ofrecerElCodigo = (): void =>
      ofrecer(() => void otraVez(), cuenta, { falta: tx("faltaCodigo", empresa), dice: tx("verCodigo"), alTocar: () => void otraVez() }, (cambiar) =>
        esperarQueLoVean(soloElPremio, (como) => {
          olvidarElPremioQueEspera(sala);
          cambiar({ falta: tx("visto", empresa), dice: tx("ver"), alTocar: () => void terminar(como, comoVa) });
        }),
      );
    if (eligio === "otra") return entrarConOtra(ofrecerElCodigo);
    ofrecerElCodigo();
    if (eligio === "ver") return verMisDolares();
  };
  /** Lo último que dice: a dónde va, o por qué no puede cambiarse, sobre sus dólares digitales. */
  const terminar = (p: MiPremio | "en-camino", comoVa: () => Promise<unknown>): Promise<void> => {
    if (p !== "en-camino" && p.estado === undefined && p.codigo !== undefined) return mostrarElCodigo(p, p.codigo, comoVa);
    limpiarLaDireccion();
    // Ya no lo espera nada: este navegador deja de ofrecérselo.
    olvidarElPremioQueEspera(sala);
    if (p === "en-camino") return verMisDolares(tx("en-camino"), true);
    if (p.estado === undefined) return verMisDolares([tx("ok"), ...conLetras(p)].join(" "));
    if (p.salio) return verMisDolares(tx("salio-visto"));
    // A esta cuenta, a otra, o quien organiza dijo que lo mandó sin saber con qué pago. Apartado no es mandado: ese pago puede no salir.
    const salio = p.estado === "mandado";
    if (p.destino === cuenta) return verMisDolares(tx(salio ? "salio" : "sale"));
    return verMisDolares(tx(p.destino === undefined ? "anotado" : salio ? "salio-a-otra" : "en-camino"), true);
  };
  /** Entró con una billetera de afuera, que no dice de quién es. */
  let deAfuera = false;
  /** El correo no es el de quien se anotó: no quedó nada guardado, y se dice con cuál entrar. */
  const conLaSuya = async ({ con }: OtroCorreo, puedeAvisar = false): Promise<void> => {
    const dice = con === undefined ? tx(deAfuera ? "conGoogleSinCorreo" : "otroSinCorreo") : tx(deAfuera ? "conGoogle" : "otroCorreo", con);
    const eligio = puedeAvisar ? await ventana([dice, tx("siNoPodes")], ["esa", "avisar"], undefined, avisarle) : await ventana([dice], ["esa"]);
    return eligio === "esa" ? entrarConOtra() : quedaEsperando(eligio);
  };

  /** No se pudo saber qué correo tiene su sesión: pedirle que entre con otra cuenta la mandaría a dar vueltas con la misma. */
  const sinSaberElCorreo = async (): Promise<void> => {
    const eligio = await ventana([tx("sinCorreo")], ["probar", "avisar", "otra"], undefined, avisarle);
    if (eligio === "probar") return otraVez();
    return eligio === "otra" ? entrarConOtra() : quedaEsperando(eligio);
  };

  // Haber entrado alcanza: la sala compara el correo de la sesión con el de quien se anotó.
  const conSesion = (nueva: string | null) => async (): Promise<Awaited<ReturnType<typeof miPremioConSesion>>> => {
    const sesion = await tokenDeLaSesion();
    deAfuera = sesion === undefined;
    // Entró otra en otra pestaña: esa sesión no va con esta cuenta.
    if (currentSession()?.address !== cuenta) return "sin-correo";
    if (sesion === undefined) return "sin-dueno";
    return sesion === null ? "sin-correo" : miPremioConSesion(servicioDeSala(), sala, sesion, llave, nueva);
  };
  let suyo = await hastaQueConteste(conSesion(cuenta));
  // Ya se está mandando: se vuelve a leer para decirle a dónde va.
  if (suyo === "en-camino") suyo = await hastaQueConteste(conSesion(null));
  if (suyo === null) return;
  const sinCorreo = suyo === "sin-correo";
  if (suyo !== "sin-dueno" && suyo !== "sin-correo") return typeof suyo === "object" && "otroCorreo" in suyo ? conLaSuya(suyo) : terminar(suyo, conSesion(null));

  // Sin la llave de esta sala no hay fila que encontrar: se sabe de entrada, y no se pregunta en vano.
  if (llave === null) {
    if (sinCorreo) return sinSaberElCorreo();
    // Con una billetera de afuera no se sabe de quién es, y con Google sí se puede saber. Si no puede entrar así, o si la sala tampoco lo
    // sabe, le queda avisar.
    return deAfuera ? conLaSuya({ otroCorreo: true }, true) : noLlega();
  }
  const pedirle = (nueva: string | null): Promise<MiPremio | OtroCorreo | Exclude<NoSeDejo, "red" | "apagada"> | null> => hastaQueConteste(() => miPremio(servicioDeSala(), sala, llave, nueva));

  const conLlave = (): Promise<unknown> => miPremio(servicioDeSala(), sala, llave, null);

  let p = await pedirle(null);
  if (typeof p === "object" && p !== null && !("otroCorreo" in p) && p.estado === undefined) {
    const ya = p.cuenta === cuenta;
    if (ya && p.codigo !== undefined) return mostrarElCodigo(p, p.codigo, conLlave);
    const nombre = await nombreDeQuienGano(p, clave);
    // En un celular prestado, el nombre es lo que muestra que el premio es de otra persona: sin él no se guarda con un toque.
    if (nombre === "" && !ya) return noLlega("sin-nombre");
    const lineas = [dondeVa(nombre, cuenta), ...deLaEmpresa(sala)];
    if (ya) lineas.push(tx("ya"), ...conLetras(p));
    else if (p.cuenta !== undefined) lineas.push(laQueYaEsta(p, p.cuenta));
    const eligio = await ventana(lineas, [ya ? "ver" : p.cuenta === undefined ? "si" : "cambiar", "otra"]);
    if (eligio === "otra") return entrarConOtra();
    if (ya) {
      // Ya estaba guardada: no falta nada.
      limpiarLaDireccion();
      olvidarElPremioQueEspera(sala);
      return eligio === "ver" ? verMisDolares() : undefined;
    }
    if (eligio === null) return quedaEsperando(null);
    p = await pedirle(cuenta);
    // Se empezó a mandar mientras miraba la pregunta: se vuelve a leer para decirle a dónde va.
    if (p === "en-camino") p = await pedirle(null);
  }
  if (p === null) return;
  if (p === "no-llega") return noLlega();
  if (typeof p === "object" && "otroCorreo" in p) return sinCorreo ? sinSaberElCorreo() : conLaSuya(p);
  return terminar(p, conLlave);
}
