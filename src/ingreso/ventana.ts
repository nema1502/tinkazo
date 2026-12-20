/**
 * La ventana de entrar del ingreso propio (#557): un título, una línea, el botón de Google (el de Google, sin pintar encima), la
 * línea de los términos y Más formas de entrar. Es la única línea legal, y aceptar es seguir: no hay otra pregunta después, ni al
 * sellar.
 *
 * - En el navegador de una app, donde Google no deja entrar, la misma ventana dice cómo salir: Copiar el enlace. Más formas sigue.
 * - Para renovar la sesión que vence pronto, al abrir la herramienta: Confirmá que sos vos, con Google y Ahora no.
 * - Al entrar, en un aparato que no guarda la llave o después de Ahora no: la cuenta para sellar de otra forma, con su propio botón y
 *   Ahora no. Así su ventana de Google sale de un toque al entrar, nunca del toque de Sellar.
 *
 * El botón lo arma el ingreso de la llave (`montarIngreso`, propósito `entrar`), con el desafío del servicio como `nonce`. Lo que
 * entrega Google pasa también por `conOido`, que lee el nombre, la foto y el correo para mostrar la cuenta. El token no se guarda.
 */
import "./ingreso.css";
import { getLang } from "../i18n";
import { abrirDialogo, botonPrincipal } from "../ui/dialogo";
import { copiarTexto } from "../ui/copiar-texto";
import { conOido, perfilDelToken, type PerfilDeGoogle } from "./perfil";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";
import { avisarError } from "../errores/aviso";
import type { FallaDelIngreso, IngresoListo } from "../llave/ingreso";
import type { ClientePortero } from "../llave/portero-llave";
import { abrirElCorreo, botonDePrueba, botonDelCorreo, llamaDeEntrar, type CorreoDeLaVentana } from "./ventana-cuenta";
import { textoDeLaCuenta, type ClaveDeLaCuenta } from "./textos-cuenta";

export type { CorreoDeLaVentana } from "./ventana-cuenta";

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
  /** Seguir con Google (solo en la del proveedor): abre la cuenta para sellar de otra forma, con el gesto de su botón. */
  alProveedor?: () => void;
  /**
   * Al renovar: el correo y el resumen de la cuenta de la sesión que se renueva. Google ofrece todas las cuentas del navegador, y con
   * otra entraría otra persona sin avisar: el ingreso de la llave compara el correo, y la ventana el resumen, que siempre llega.
   */
  correoDeLaSesion?: () => string | null;
  sujetoDeLaSesion?: string;
  oscuro?: () => boolean;
  /**
   * Con el piloto de la cuenta (#662), solo la de entrar: Entrá con Google, la llama que saluda en su camino, Entrar con mi correo en
   * lugar de Más formas (con `correo`, en esta misma ventana) y, si Google no carga, Seguir en Prueba, gratis (`alPrueba`).
   */
  piloto?: boolean;
  correo?: CorreoDeLaVentana;
  alPrueba?: () => void;
}

const tx = (clave: ClaveDelIngreso): string => textoDelIngreso(clave, getLang() === "en" ? "en" : "es");
const txc = (clave: ClaveDeLaCuenta): string => textoDeLaCuenta(clave, getLang() === "en" ? "en" : "es");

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
 * Si el copiado no anduvo, el enlace en un campo de solo lectura, con su nombre y ya elegido: se copia manteniéndolo apretado, un
 * lector de pantalla lo nombra en vez de leerlo letra por letra y no se sale de la ventana con el zoom grande.
 */
function mostrarElEnlace(cuerpo: HTMLElement): void {
  let campo = cuerpo.querySelector<HTMLInputElement>(".in-enlace input");
  if (!campo) {
    const etiqueta = document.createElement("label");
    etiqueta.className = "in-enlace";
    etiqueta.append(tx("inAppEnlace"));
    campo = document.createElement("input");
    campo.type = "url";
    campo.readOnly = true;
    campo.value = location.href;
    campo.addEventListener("focus", () => campo?.select());
    etiqueta.append(campo);
    cuerpo.append(etiqueta);
  }
  campo.focus();
  campo.select();
}

/** Abre la ventana. Devuelve cómo cerrarla. */
export function abrirVentanaDeEntrar(o: OpcionesDeLaVentana): { cerrar: () => void } {
  const titulo: ClaveDelIngreso = o.modo === "app" ? "inAppTitulo" : o.modo === "renovar" ? "inRenovarTitulo" : o.modo === "proveedor" ? "inProveedorTitulo" : "inTitulo";
  /** El piloto de la cuenta (#662): solo en la de entrar. */
  const piloto = o.piloto === true && o.modo === "entrar";
  /** Entró: cerrar la ventana no es Ahora no. */
  let entro = false;
  /** Se cerró: lo que llegue después no monta nada. */
  let cerrada = false;
  // Al renovar, cerrarla de cualquier forma (Ahora no, la X, Esc o el fondo) es Ahora no: no se vuelve a ofrecer hasta mañana.
  const dlg = abrirDialogo({
    titulo: piloto ? txc("cuTitulo") : tx(titulo),
    onCerrar: () => {
      cerrada = true;
      montado?.sacar();
      if (o.modo === "renovar" && !entro) o.alSaltear?.();
    },
  });
  dlg.cuerpo.classList.add("in-ventana");
  let montado: { sacar(): void; reintentar(): void } | null = null;

  const linea = document.createElement("p");
  linea.className = "in-linea";
  linea.textContent = piloto ? txc("cuLinea") : tx(o.modo === "app" ? "inAppLinea" : o.modo === "renovar" ? "inRenovarLinea" : o.modo === "proveedor" ? "inProveedorLinea" : "inLinea");
  dlg.cuerpo.append(linea);

  // Con el piloto, Entrar con mi correo, en esta misma ventana. Sin cómo entrar con el correo acá, la ventana de siempre.
  const masFormas = piloto
    ? botonDelCorreo(() => {
        const tituloDeLaVentana = dlg.card.querySelector<HTMLElement>(".dlg-h");
        if (!o.correo || !tituloDeLaVentana) {
          dlg.cerrar();
          o.otrasFormas();
          return;
        }
        abrirElCorreo({ titulo: tituloDeLaVentana, linea, esconder: [...dlg.cuerpo.querySelectorAll<HTMLElement>(".in-google, .in-estado"), ...dlg.pie.querySelectorAll<HTMLElement>("button")], cerrar: dlg.cerrar, fondo: dlg.card.parentElement ?? dlg.card }, o.correo);
      })
    : document.createElement("button");
  if (!piloto) {
    masFormas.type = "button";
    masFormas.className = "login-modo";
    masFormas.textContent = tx("inMasFormas");
    masFormas.addEventListener("click", () => {
      dlg.cerrar();
      o.otrasFormas();
    });
  }

  if (o.modo === "proveedor") {
    const seguir = botonPrincipal(tx("inProveedorSeguir"));
    seguir.addEventListener("click", () => {
      dlg.cerrar();
      o.alProveedor?.();
    });
    const ahoraNo = document.createElement("button");
    ahoraNo.type = "button";
    ahoraNo.className = "login-modo";
    ahoraNo.textContent = tx("inAhoraNo");
    ahoraNo.addEventListener("click", () => dlg.cerrar());
    dlg.pie.append(seguir, ahoraNo);
    return { cerrar: dlg.cerrar };
  }

  if (o.modo === "app") {
    const copiar = botonPrincipal(tx("inAppCopiar"));
    const estado = document.createElement("p");
    estado.className = "in-estado";
    estado.setAttribute("role", "status");
    copiar.addEventListener("click", () => {
      void copiarTexto(location.href).then((si) => {
        estado.textContent = tx(si ? "inAppCopiado" : "inAppNoCopio");
        if (!si) mostrarElEnlace(dlg.cuerpo);
      });
    });
    dlg.cuerpo.append(estado);
    dlg.pie.append(copiar, masFormas);
    return { cerrar: dlg.cerrar };
  }

  const lugar = document.createElement("div");
  lugar.className = "in-google";
  const aviso = document.createElement("p");
  aviso.className = "in-estado";
  aviso.setAttribute("role", "status");
  dlg.cuerpo.append(lugar, aviso);
  if (o.modo === "entrar") dlg.cuerpo.append(lineaDeTerminos());
  // La llama que saluda, arriba, en la primera parada del camino que sigue con la llave de acceso.
  if (piloto) llamaDeEntrar(dlg.cuerpo);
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
      // Con el piloto, el fallo dice qué pasó en el título y la línea, con Probar de nuevo, Entrar con mi correo y Seguir en Prueba.
      const tituloDeLaVentana = piloto ? dlg.card.querySelector<HTMLElement>(".dlg-h") : null;
      if (tituloDeLaVentana) tituloDeLaVentana.textContent = txc("cuSinGoogleTitulo");
      if (piloto) linea.textContent = txc("cuSinGoogleLinea");
      else aviso.textContent = tx("inNoSePudo");
      avisarError("SITIO-04", "entrar", undefined, piloto ? linea : aviso);
      const aPrueba = piloto && o.alPrueba ? botonDePrueba(() => o.alPrueba?.()) : null;
      // Sin Google no se acepta nada acá: la línea de los términos vuelve con Google (o en el correo).
      const terminos = piloto ? dlg.cuerpo.querySelector<HTMLElement>(".login-terminos") : null;
      if (terminos) terminos.hidden = true;
      if (aPrueba) dlg.pie.append(aPrueba);
      if (o.otraVezLaLlave) {
        const otraVez = o.otraVezLaLlave;
        const probar = piloto ? botonPrincipal(txc("cuProbar")) : document.createElement("button");
        if (!piloto) {
          probar.type = "button";
          probar.className = "login-modo";
          probar.textContent = tx("inProbar");
        }
        probar.addEventListener("click", () => {
          probar.remove();
          aPrueba?.remove();
          if (terminos) terminos.hidden = false;
          if (tituloDeLaVentana) tituloDeLaVentana.textContent = txc("cuTitulo");
          if (piloto) linea.textContent = txc("cuLinea");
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
    // Probar de nuevo va con los botones, fuera de la línea que se anuncia, y uno solo.
    const otra = document.createElement("button");
    otra.type = "button";
    otra.className = "login-modo";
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
            }),
          ),
        ),
      alCambiar: (fase) => {
        if (fase === "confirmando") aviso.textContent = tx("inEntrando");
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
      },
      alFallar: (f) => {
        aviso.textContent = tx(f.motivo === "otra-persona" ? "inOtraCuenta" : "inNoSePudo");
        // Con su código si es nuestro, como en el ingreso de la llave. Lo de la persona (otra cuenta, mucho tiempo) no lleva.
        avisarError(CLAVE_DEL_AVISO[f.motivo] ?? "llErrServicio", "entrar", undefined, aviso);
        if (!f.rearmado && !otra.isConnected) dlg.pie.prepend(otra);
      },
    });
  }
}
