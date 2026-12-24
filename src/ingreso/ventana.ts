/**
 * La ventana de entrar del ingreso propio (#557): un título, una línea, el botón de Google (el de Google, sin pintar encima), la
 * línea de los términos y Más formas de entrar. Es la única línea legal, y aceptar es seguir: no hay otra pregunta después, ni al
 * sellar.
 *
 * - En el navegador de una app, donde Google no deja entrar, la misma ventana dice cómo salir: Abrir en el navegador, en un toque
 *   (`src/ui/abrir-afuera.ts`). Enseguida va el correo, que dentro de una app sí anda, o Más formas si no hay correo.
 * - Para renovar la sesión que vence pronto, al abrir la herramienta: Confirmá que sos vos, con Google y Ahora no.
 * - Al entrar, en un aparato que no guarda la llave o después de Ahora no: la cuenta para sellar de otra forma, con su propio botón y
 *   Ahora no. Así su ventana de Google sale de un toque al entrar, nunca del toque de Sellar. Un solo texto y el botón nombran al
 *   proveedor. Si este aparato se puede preparar, esa es la principal y la cuenta del proveedor va segunda (#694).
 *
 * El botón lo arma el ingreso de la llave (`montarIngreso`, propósito `entrar`), con el desafío del servicio como `nonce`. Lo que
 * entrega Google pasa también por `conOido`, que lee el nombre, la foto y el correo para mostrar la cuenta. El token no se guarda.
 */
import "./ingreso.css";
import { getLang, t } from "../i18n";
import { abrirDialogo, botonPrincipal } from "../ui/dialogo";
import { montarAbrirAfuera, type ClaveDeAbrir, type EntornoDeAbrir } from "../ui/abrir-afuera";
import { textoDeAbrir } from "../ui/abrir-afuera-textos";
import { hayPedidoDePasoDelCupon } from "../ui/cupon-paso";
import { conOido, perfilDelToken, type PerfilDeGoogle } from "./perfil";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";
import { avisarError } from "../errores/aviso";
import { olvidarQueEntraParaElAviso } from "../ui/aviso-anterior-a-la-vista";
import type { FallaDelIngreso, IngresoListo } from "../llave/ingreso";
import type { ClientePortero } from "../llave/portero-llave";

export type ModoDeLaVentana = "entrar" | "renovar" | "app" | "proveedor";

/** Lo que la ventana necesita del módulo de la llave. */
export interface LlaveParaLaVentana {
  montarIngreso: typeof import("../llave/ingreso").montarIngreso;
  cliente: Pick<ClientePortero, "desafio" | "entrar">;
  clienteDeGoogle: string | null;
  red: "mainnet" | "testnet";
}

/** Lo que entrega la ventana al entrar: la sesión del servicio, su resumen de la cuenta y el perfil para mostrarla. */
export interface Entrada {
  sesion: string;
  vence: number;
  sujeto: string;
  perfil: PerfilDeGoogle;
}

export interface OpcionesDeLaVentana {
  modo: ModoDeLaVentana;
  /**
   * El módulo de la llave, o null si no bajó: la ventana dice que no se pudo y deja Más formas. Si todavía baja (una promesa), la
   * ventana se abre igual, dice Un momento, y monta el botón de Google cuando llega.
   */
  llave: LlaveParaLaVentana | null | Promise<LlaveParaLaVentana | null>;
  alEntrar: (e: Entrada) => void;
  /** Más formas de entrar: la ventana de siempre con el correo y la billetera. */
  otrasFormas: () => void;
  /** Ahora no (solo al renovar). */
  alSaltear?: () => void;
  /** Si lo de la llave no llegó: cómo pedirlo otra vez, para Probar de nuevo. */
  otraVezLaLlave?: () => Promise<LlaveParaLaVentana | null>;
  /** Seguir con la cuenta del proveedor (solo en su ventana), con su nombre en el botón: abre la cuenta para sellar de otra forma, con el gesto de su botón. */
  alProveedor?: () => void;
  /**
   * En la del proveedor, en un aparato que puede guardar la llave (#694): Preparar este celular o esta compu, la principal, también
   * después de un Ahora no de antes. Su toque cierra la ventana y abre la pantalla de preparar.
   */
  preparar?: { aparato: "celular" | "compu"; alTocar: () => void };
  /**
   * Al renovar: el correo y el resumen de la cuenta de la sesión que se renueva. Google ofrece todas las cuentas del navegador, y con
   * otra entraría otra persona sin avisar: el ingreso de la llave compara el correo, y la ventana el resumen, que siempre llega.
   */
  correoDeLaSesion?: () => string | null;
  sujetoDeLaSesion?: string;
  oscuro?: () => boolean;
  /** En la de la app: si hay entrada con el correo. Con correo, el segundo botón es Con mi correo, y lleva a las otras formas. */
  conCorreo?: boolean;
  /** En la de la app: el navegador para Abrir en el navegador. Solo las pruebas lo cambian. */
  entornoParaAbrir?: EntornoDeAbrir;
}

const tx = (clave: ClaveDelIngreso): string => textoDelIngreso(clave, getLang() === "en" ? "en" : "es");

/**
 * La clave con que se avisa cada falla al entrar, la misma que usa el ingreso de la llave (`CLAVE_DE_LA_FALLA` de `src/llave/p0a.ts`,
 * copiada para no importar el módulo de la llave): cada causa con su código, y lo de la persona sin ninguno. La ventana muestra un
 * solo texto, y el aviso lleva la causa de verdad.
 */
const CLAVE_DEL_AVISO: Readonly<Record<FallaDelIngreso, string>> = {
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

/** Por qué no se pudo entrar, para quien lo lee: sin internet es eso, nombrando el botón que tiene a la vista. Todo lo demás se dice igual. */
const claveDelFallo = (sinInternet: ClaveDelIngreso): ClaveDelIngreso => (typeof navigator !== "undefined" && navigator.onLine === false ? sinInternet : "inNoSePudo");

/**
 * La línea de los términos, con su enlace como un texto subrayado de la línea (la única línea legal de la ventana). Se abren en otra
 * pestaña: leerlos no saca a la persona de la ventana de entrar.
 */
function lineaDeTerminos(): HTMLParagraphElement {
  const p = document.createElement("p");
  p.className = "login-terminos";
  const [antes, despues] = tx("inTerminos").split("{terminos}");
  const a = document.createElement("a");
  a.href = "/terminos.html";
  a.target = "_blank";
  a.rel = "noopener";
  a.setAttribute("aria-label", tx("inTerminosEnlaceAria"));
  a.textContent = tx("inTerminosEnlace");
  p.append(antes ?? "", a, despues ?? "");
  return p;
}

/**
 * Los textos de Abrir en el navegador en la ventana de la app: los de copiar son los de esta ventana, y abrir y su línea, los del
 * ayudante.
 */
const DE_LA_VENTANA: Partial<Record<ClaveDeAbrir, ClaveDelIngreso>> = {
  copiar: "inAppCopiar",
  copiado: "inAppCopiado",
  noCopio: "inAppNoCopio",
  enlace: "inAppEnlace",
};

const txDeAbrir = (c: ClaveDeAbrir): string => {
  const propia = DE_LA_VENTANA[c];
  return propia ? tx(propia) : textoDeAbrir(c, getLang() === "en" ? "en" : "es");
};

/**
 * La otra forma de sellar (#694): un solo texto, con el nombre del proveedor porque acá actúa (la ventana de Google que sigue es la
 * suya, con otro dominio), y sus botones. Lo nuestro va primero: si este aparato se puede preparar, esa es la principal y la cuenta del
 * proveedor va segunda, de tono. Si no, la principal es la del proveedor. El foco va a la principal, y el texto describe la ventana:
 * quien usa un lector de pantalla lo oye antes del botón. Con poca altura (el zoom al 200 % en el celular), la ventana se recorre entera y
 * la principal queda siempre a la vista (`.in-otra` de `ingreso.css`).
 */
function pintarOtraForma(dlg: ReturnType<typeof abrirDialogo>, linea: HTMLElement, o: OpcionesDeLaVentana): void {
  const { preparar } = o;
  dlg.cuerpo.classList.add("in-otra");
  linea.id = "in-otra-forma";
  linea.textContent = preparar ? tx(preparar.aparato === "compu" ? "inProveedorOCompu" : "inProveedorOCelular") : t("conLaCuentaDelProveedor");
  dlg.card.setAttribute("aria-describedby", linea.id);
  const boton = (texto: string, alTocar?: () => void): HTMLButtonElement => {
    const b = botonPrincipal(texto);
    if (dlg.pie.childElementCount > 0) b.className = "login-modo";
    b.addEventListener("click", () => {
      dlg.cerrar();
      alTocar?.();
    });
    dlg.pie.append(b);
    return b;
  };
  const dePreparar = preparar ? boton(tx(preparar.aparato === "compu" ? "inTeclaCompu" : "inTeclaCelular"), preparar.alTocar) : null;
  const delProveedor = boton(tx("inProveedorSeguir"), o.alProveedor);
  boton(tx("inAhoraNo"));
  (dePreparar ?? delProveedor).focus({ preventScroll: true });
}

/** Abre la ventana. Devuelve cómo cerrarla. */
export function abrirVentanaDeEntrar(o: OpcionesDeLaVentana): { cerrar: () => void } {
  const titulo: ClaveDelIngreso = o.modo === "app" ? "inAppTitulo" : o.modo === "renovar" ? "inRenovarTitulo" : o.modo === "proveedor" ? "inProveedorTitulo" : "inTitulo";
  /** Entró: cerrar la ventana no es Ahora no. */
  let entro = false;
  /** Siguió por Más formas: la entrada no terminó, sigue en la otra ventana. */
  let sigueEnOtra = false;
  /** Se cerró: lo que llegue después no monta nada. */
  let cerrada = false;
  // Al renovar, cerrarla de cualquier forma (Ahora no, la X, Esc o el fondo) es Ahora no: no se vuelve a ofrecer hasta mañana.
  const dlg = abrirDialogo({
    // Quien tocó Tengo un cupón sin cuenta lee para qué entra.
    titulo: o.modo === "entrar" && hayPedidoDePasoDelCupon() ? t("loginConCupon") : tx(titulo),
    onCerrar: () => {
      cerrada = true;
      montado?.sacar();
      if (o.modo === "renovar" && !entro) o.alSaltear?.();
      // Se cerró sin entrar: quien entre después por otro lado no entra para guardar el sorteo de antes (issue 740).
      if ((o.modo === "entrar" || o.modo === "app") && !entro && !sigueEnOtra) olvidarQueEntraParaElAviso();
    },
  });
  dlg.cuerpo.classList.add("in-ventana");
  let montado: { sacar(): void; reintentar(): void } | null = null;

  const linea = document.createElement("p");
  linea.className = "in-linea";
  linea.textContent = tx(o.modo === "app" ? (o.conCorreo ? "inAppLineaCorreo" : "inAppLinea") : o.modo === "renovar" ? "inRenovarLinea" : "inLinea");
  dlg.cuerpo.append(linea);

  const masFormas = document.createElement("button");
  masFormas.type = "button";
  masFormas.className = "login-modo";
  masFormas.textContent = tx("inMasFormas");
  masFormas.addEventListener("click", () => {
    sigueEnOtra = true;
    dlg.cerrar();
    o.otrasFormas();
  });

  if (o.modo === "proveedor") {
    pintarOtraForma(dlg, linea, o);
    return { cerrar: dlg.cerrar };
  }

  if (o.modo === "app") {
    const abrir = botonPrincipal("");
    const estado = document.createElement("p");
    estado.className = "in-estado";
    estado.setAttribute("role", "status");
    dlg.cuerpo.append(estado);
    montarAbrirAfuera({
      boton: abrir,
      estado,
      lugar: dlg.cuerpo,
      tx: txDeAbrir,
      ...(o.entornoParaAbrir ? { entorno: o.entornoParaAbrir } : {}),
    });
    // Dentro de una app el correo sí anda: va enseguida, a la vista, y no detrás de Más formas.
    if (o.conCorreo) masFormas.textContent = tx("inAppConCorreo");
    dlg.pie.append(abrir, masFormas);
    return { cerrar: dlg.cerrar };
  }

  const lugar = document.createElement("div");
  lugar.className = "in-google";
  const aviso = document.createElement("p");
  aviso.className = "in-estado";
  aviso.setAttribute("role", "status");
  dlg.cuerpo.append(lugar, aviso);
  if (o.modo === "entrar") dlg.cuerpo.append(lineaDeTerminos());
  if (o.modo === "renovar" && o.alSaltear) {
    const ahoraNo = document.createElement("button");
    ahoraNo.type = "button";
    ahoraNo.className = "login-modo";
    ahoraNo.textContent = tx("inAhoraNo");
    ahoraNo.addEventListener("click", () => dlg.cerrar());
    dlg.pie.append(ahoraNo);
  } else dlg.pie.append(masFormas);

  if (o.llave instanceof Promise) {
    // Lo de la llave todavía baja: la ventana ya está a la vista y lo dice, y el botón de Google se monta al llegar.
    aviso.textContent = tx("inEspera");
    lugar.setAttribute("aria-busy", "true");
    void o.llave
      .catch(() => null)
      .then((llave) => {
        if (cerrada) return;
        lugar.removeAttribute("aria-busy");
        aviso.textContent = "";
        montarElBoton(llave);
      });
  } else montarElBoton(o.llave);
  return { cerrar: dlg.cerrar };

  /**
   * El botón de Google en su lugar, o que no se pudo si lo de la llave no llegó: con Probar de nuevo, que lo vuelve a pedir, y Más
   * formas como segunda salida.
   */
  function montarElBoton(llave: LlaveParaLaVentana | null): void {
    if (!llave) {
      aviso.textContent = tx(claveDelFallo(o.otraVezLaLlave ? "inSinInternet" : "inNoSePudo"));
      avisarError("SITIO-04", "entrar", undefined, aviso);
      if (o.otraVezLaLlave) {
        const otraVez = o.otraVezLaLlave;
        const probar = document.createElement("button");
        probar.type = "button";
        probar.className = "login-modo in-probar";
        probar.textContent = tx("inProbar");
        probar.addEventListener("click", () => {
          probar.remove();
          aviso.textContent = tx("inEspera");
          lugar.setAttribute("aria-busy", "true");
          void otraVez()
            .catch(() => null)
            .then((l) => {
              if (cerrada) return;
              lugar.removeAttribute("aria-busy");
              aviso.textContent = "";
              montarElBoton(l);
            });
        });
        dlg.pie.prepend(probar);
      }
      return;
    }
    /** El perfil del último token que entregó Google en esta ventana. */
    let perfil: PerfilDeGoogle | null = null;
    /** Ese token, solo hasta que entra: con él la sala dice si tiene un premio esperando (`src/ui/premio-esperando.ts`). */
    let recien: unknown = null;
    // Probar de nuevo va con los botones, fuera de la línea que se anuncia, y uno solo.
    const otra = document.createElement("button");
    otra.type = "button";
    otra.className = "login-modo in-probar";
    otra.textContent = tx("inProbar");
    const probar = (): void => {
      aviso.replaceChildren();
      otra.remove();
      montado?.reintentar();
    };
    otra.addEventListener("click", probar);
    montado = llave.montarIngreso(lugar, {
      proposito: "entrar",
      cliente: llave.cliente,
      clienteDeGoogle: llave.clienteDeGoogle,
      red: llave.red,
      idioma: () => (getLang() === "en" ? "en" : "es"),
      ...(o.oscuro ? { oscuro: o.oscuro } : {}),
      ...(o.correoDeLaSesion ? { correoDeLaSesion: o.correoDeLaSesion } : {}),
      textoDeEspera: () => tx("inEspera"),
      google: () =>
        import("../campana/google").then((m) =>
          m.cargarElGuionDeGoogle().then((g) =>
            conOido(g, (token) => {
              perfil = perfilDelToken(token);
              if (import.meta.env.VITE_CUENTA_DEL_PREMIO === "1") recien = token;
            }),
          ),
        ),
      alCambiar: (fase) => {
        if (fase === "confirmando") aviso.textContent = tx("inEntrando");
      },
      // La ventana de Google no se abrió: qué hacer, con su botón a la vista para tocarlo otra vez. Con ese toque, la línea se va.
      alNoAbrir: () => {
        aviso.textContent = tx("inGoogleNoAbre");
        // Con poca altura (el zoom al 200 %) la línea cae debajo de lo que se ve: el cuerpo de la ventana se corre lo justo.
        aviso.scrollIntoView?.({ block: "nearest" });
      },
      alTocar: () => {
        if (aviso.textContent === tx("inGoogleNoAbre")) aviso.textContent = "";
      },
      alListo: (r: IngresoListo) => {
        if (r.tipo !== "sesion" || !r.sesion.sujeto) {
          aviso.textContent = tx("inNoSePudo");
          // El servicio no devolvió una sesión completa: con su código, como las otras salidas de No pudimos entrar.
          avisarError("llErrServicio", "entrar", undefined, aviso);
          return;
        }
        // Al renovar, otra cuenta no entra: la ventana sigue abierta y deja elegir la misma.
        if (o.sujetoDeLaSesion && r.sesion.sujeto !== o.sujetoDeLaSesion) {
          aviso.textContent = tx("inOtraCuenta");
          if (!otra.isConnected) dlg.pie.prepend(otra);
          return;
        }
        const datos: Entrada = {
          sesion: r.sesion.sesion,
          vence: r.sesion.vence,
          sujeto: r.sesion.sujeto,
          perfil: { nombre: perfil?.nombre || r.nombre || "", foto: perfil?.foto ?? "", correo: perfil?.correo ?? "" },
        };
        montado = null;
        entro = true;
        dlg.cerrar();
        o.alEntrar(datos);
        if (import.meta.env.VITE_CUENTA_DEL_PREMIO === "1") {
          const token = recien;
          recien = null;
          void import("../ui/premio-esperando").then((m) => m.preguntarConGoogle(token)).catch(() => undefined);
        }
      },
      alFallar: (f) => {
        // Con el botón de Google ya armado otra vez no hay Probar de nuevo: se nombra el que sí está.
        const conProbar = !f.rearmado || otra.isConnected;
        aviso.textContent = tx(f.motivo === "otra-persona" ? "inOtraCuenta" : claveDelFallo(conProbar ? "inSinInternet" : "inSinInternetGoogle"));
        // Con su código si es nuestro, como en el ingreso de la llave. Lo de la persona (otra cuenta, mucho tiempo) no lleva.
        avisarError(CLAVE_DEL_AVISO[f.motivo] ?? "llErrServicio", "entrar", undefined, aviso);
        if (!f.rearmado && !otra.isConnected) dlg.pie.prepend(otra);
      },
    });
  }
}
