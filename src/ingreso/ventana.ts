/**
 * Entrar con el Google de Tinkazo (#557): arma la ventana de entrar (`escena/ventana.ts`) con el botón que dibuja Google, y entrega la sesión
 * al seguir. Aceptar los términos es seguir: no hay otra pregunta después, ni al sellar.
 *
 * - En el navegador de una app, donde Google no deja entrar, la misma ventana dice cómo salir: Abrir en el navegador, en un toque. Enseguida
 *   va el correo, que ahí sí anda.
 * - Para renovar la sesión que vence pronto, al abrir la herramienta: Confirmá que sos vos, con Google y Ahora no.
 * - Al entrar, en un aparato que no guarda la llave o después de Ahora no: la cuenta para sellar de otra forma, en un diálogo aparte, con su
 *   propio botón y Ahora no. Así su ventana de Google sale de un toque al entrar, nunca del toque de Sellar. Un solo texto y el botón nombran
 *   al proveedor. Si este aparato se puede preparar, esa es la principal y la cuenta del proveedor va segunda (#694).
 *
 * El botón lo arma el ingreso de la llave (`montarIngreso`, propósito `entrar`), con el desafío del servicio como `nonce`. Lo que
 * entrega Google pasa también por `conOido`, que lee el nombre, la foto y el correo para mostrar la cuenta. El token no se guarda.
 */
import "./ingreso.css";
import { getLang, t } from "../i18n";
import { abrirDialogo, botonPrincipal } from "../ui/dialogo";
import type { EntornoDeAbrir } from "../ui/abrir-afuera";
import { traeUnCupon } from "../ui/cupon-paso";
import { network } from "../stellar/config";
import type { Clave } from "../personajes/clave";
import { abrirEntrada, type FormasDeEntrar, type VentanaDeEntrar } from "./escena/ventana";
import type { CartelDeLaHuella, RespuestaDeLaLlave } from "../entrar-con-la-huella/pedir";
import { conSuAncho, cuandoHayBoton } from "./boton-de-google";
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
  /** Con qué se entró. Sin decirlo, con Google. */
  con?: "google" | "email" | "key";
  /** Con la huella: lo que contestó la llave, para dejar listo un aparato nuevo (`adoptar-la-que-entro.ts`). */
  respuesta?: RespuestaDeLaLlave;
  /** Con la huella: el código de su Google, si abre la cuenta de un correo. */
  deGoogle?: string;
  /** Con la huella: el pase para ver los premios que la esperan. */
  premio?: string;
}

export interface OpcionesDeLaVentana {
  modo: ModoDeLaVentana;
  /**
   * El módulo de la llave, o null si no bajó: la ventana dice que no se pudo y deja Correo y Billetera. Si todavía baja (una promesa), la
   * ventana se abre igual, dice Un momento en el lugar del botón, y lo monta cuando llega.
   */
  llave: LlaveParaLaVentana | null | Promise<LlaveParaLaVentana | null>;
  alEntrar: (e: Entrada) => void;
  /** Con qué más se entra en este aparato: el correo y la billetera (`src/ui/wallet-ui.ts`). */
  formas?: FormasDeEntrar;
  /** Para qué se entra, el paso con que se abre y a dónde vuelve el foco. */
  motivo?: string;
  detalle?: string;
  paso?: "correo" | "billetera";
  /** Entra para usar el cupón que trajo un enlace: sin billetera, que no lo puede usar. */
  cupon?: boolean;
  /** La huella se pidió antes y no salió: qué se dice, en el lugar de los dibujitos. */
  cartel?: CartelDeLaHuella;
  volverA?: HTMLElement;
  /** Quién renueva: su personaje espera en el medio. */
  quien?: { de: Clave; nombre: string };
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

/** Abre la ventana. Devuelve cómo cerrarla (con `entro`, porque la persona ya está adentro) y cómo decir en ella que la huella no abrió. */
export function abrirVentanaDeEntrar(o: OpcionesDeLaVentana): { cerrar: (entro?: boolean) => void; decir?: (cartel: CartelDeLaHuella) => void } {
  if (o.modo === "proveedor") {
    const dlg = abrirDialogo({ titulo: tx("inProveedorTitulo") }), linea = document.createElement("p");
    dlg.cuerpo.classList.add("in-ventana");
    linea.className = "in-linea";
    dlg.cuerpo.append(linea);
    pintarOtraForma(dlg, linea, o);
    return { cerrar: () => dlg.cerrar() };
  }
  const { modo } = o;
  /** Se cerró: lo que llegue después no monta nada. */
  let cerrada = false;
  let montado: { sacar(): void; reintentar(): void } | null = null;
  let lugar: HTMLElement | null = null;
  let llave: LlaveParaLaVentana | null = null;
  /** Cuántas veces se pidió lo de la llave: lo que contesta un pedido viejo no cambia nada. */
  let pedido = 0;
  let dejarDeMirar: () => void = () => undefined;
  const v: VentanaDeEntrar = abrirEntrada({
    modo,
    formas: modo === "renovar" ? {} : (o.formas ?? {}),
    cupon: modo !== "renovar" && (o.cupon === true || (!o.paso && traeUnCupon(network.name))),
    ...(modo === "app" ? {} : { google: { montar: (l) => montar((lugar = l)), reintentar: () => reintentar() } }),
    ...(o.motivo ? { motivo: o.motivo } : {}),
    ...(o.detalle ? { detalle: o.detalle } : {}),
    ...(o.paso ? { paso: o.paso } : {}),
    ...(o.volverA ? { volverA: o.volverA } : {}),
    ...(o.quien ? { quien: o.quien } : {}),
    ...(o.entornoParaAbrir ? { entornoParaAbrir: o.entornoParaAbrir } : {}),
    alCerrar: (entro) => {
      cerrada = true;
      dejarDeMirar();
      montado?.sacar();
      // Al renovar, cerrarla de cualquier forma (Ahora no, la X, Esc o el fondo) es Ahora no: no se vuelve a ofrecer hasta mañana.
      if (modo === "renovar" && !entro) o.alSaltear?.();
      // Se cerró sin entrar: quien entre después por otro lado no entra para guardar el sorteo de antes (issue 740).
      if (modo !== "renovar" && !entro) olvidarQueEntraParaElAviso();
    },
  });
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && o.cartel) v.nota(o.cartel, true);
  return { cerrar: (entro = false) => v.cerrar(entro), ...((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") ? { decir: (cartel: CartelDeLaHuella) => void (cerrada || v.nota(cartel)) } : {}) };

  /** Su lugar ya se ve, y Correo y Billetera ya andan: lo de la llave puede estar bajando. */
  function montar(l: HTMLElement, de = o.llave): void {
    const este = ++pedido;
    avisarQueEspera();
    void Promise.resolve(de)
      .catch(() => null)
      .then((x) => {
        if (cerrada || este !== pedido) return;
        llave = x;
        if (x) return montarElBoton(l, x);
        v.fallo(reintentar, (linea) => avisarError("SITIO-04", "entrar", undefined, linea));
      });
  }
  /** Probar de nuevo: el botón otra vez, o si lo de la llave no había llegado, pedirla. */
  function reintentar(): void {
    if (montado) montado.reintentar();
    else if (lugar) montar(lugar, llave ?? o.otraVezLaLlave?.() ?? o.llave);
  }
  /** La ventana avisa que se ve el lugar de Google mientras se arma: ahí `v` todavía no está. */
  function avisarQueEspera(): void {
    queueMicrotask(() => cerrada || v.esperandoGoogle(true));
  }

  function montarElBoton(l: HTMLElement, x: LlaveParaLaVentana): void {
    /** El perfil del último token que entregó Google en esta ventana. */
    let perfil: PerfilDeGoogle | null = null;
    /** Ese token, solo hasta que entra: con él la sala dice si tiene un premio esperando (`src/ui/premio-esperando.ts`). */
    let recien: unknown = null;
    montado = x.montarIngreso(l, {
      proposito: "entrar",
      cliente: x.cliente,
      clienteDeGoogle: x.clienteDeGoogle,
      red: x.red,
      idioma: () => (getLang() === "en" ? "en" : "es"),
      // Claro siempre, también de noche: es el que se ve, y va sobre nuestra base.
      enGrande: true,
      ...(o.correoDeLaSesion ? { correoDeLaSesion: o.correoDeLaSesion } : {}),
      // Entró con la huella, sin correo (#557): se compara el código de la cuenta antes de mandar nada, así otro Google no llega al servicio.
      ...((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && o.sujetoDeLaSesion && !o.correoDeLaSesion ? { persona: () => `tk:${o.sujetoDeLaSesion}`, correoDeLaSesion: () => null } : {}),
      google: () =>
        import("../campana/google").then((m) =>
          m.cargarElGuionDeGoogle().then((g) =>
            conOido(conSuAncho(g), (token) => {
              perfil = perfilDelToken(token);
              if (import.meta.env.VITE_CUENTA_DEL_PREMIO === "1") recien = token;
            }),
          ),
        ),
      alCambiar: (fase) => {
        if (fase === "pidiendo") v.esperandoGoogle(true);
        // El ingreso avisa al pedir el botón, y Google tarda en dibujarlo: se espera hasta que de verdad se puede tocar.
        if (fase === "boton") {
          dejarDeMirar();
          dejarDeMirar = cuandoHayBoton(l, () => v.esperandoGoogle(false));
        }
        if (fase === "confirmando") v.entrando(cancelar);
      },
      // La ventana de Google no se abrió: qué hacer, con su botón a la vista para tocarlo otra vez. Con ese toque, el cartel se va.
      alNoAbrir: () => v.nota("noAbre"),
      alTocar: () => v.nota(null),
      alListo: (r: IngresoListo) => {
        if (r.tipo !== "sesion" || !r.sesion.sujeto) {
          // El servicio no devolvió una sesión completa: con su código, como las otras salidas de No pudimos entrar.
          return v.fallo(reintentar, (linea) => avisarError("llErrServicio", "entrar", undefined, linea));
        }
        // Al renovar, otra cuenta no entra: la ventana sigue abierta y deja elegir la misma.
        if (o.sujetoDeLaSesion && r.sesion.sujeto !== o.sujetoDeLaSesion) return otraCuenta();
        const datos: Entrada = {
          sesion: r.sesion.sesion,
          vence: r.sesion.vence,
          sujeto: r.sesion.sujeto,
          perfil: { nombre: perfil?.nombre || r.nombre || "", foto: perfil?.foto ?? "", correo: perfil?.correo ?? "" },
        };
        montado = null;
        v.cerrar(true);
        o.alEntrar(datos);
        if (import.meta.env.VITE_CUENTA_DEL_PREMIO === "1") {
          const token = recien;
          recien = null;
          void import("../ui/premio-esperando").then((m) => m.preguntarConGoogle(token, datos.sujeto)).catch(() => undefined);
        }
      },
      alFallar: (f) => {
        // Con su código si es nuestro, como en el ingreso de la llave. Lo de la persona (otra cuenta, mucho tiempo) no lleva.
        const avisar = (linea?: HTMLElement): void => void avisarError(CLAVE_DEL_AVISO[f.motivo] ?? "llErrServicio", "entrar", undefined, linea);
        if (f.motivo === "otra-persona") {
          otraCuenta(f.rearmado);
          return avisar();
        }
        if (!f.rearmado) return v.fallo(reintentar, avisar);
        // El botón de Google ya está armado otra vez: se dice, y se toca ese.
        v.volver();
        v.nota("noSalio");
        avisar();
      },
    });
  }
  function otraCuenta(rearmado = false): void {
    v.volver();
    v.nota("renovarOtra");
    if (!rearmado) montado?.reintentar();
  }
  /** Tardaba y la persona no quiso esperar: lo que conteste ya no entra, y el botón se arma otra vez. */
  function cancelar(): void {
    montado?.sacar();
    montado = null;
    if (lugar) montar(lugar, llave);
  }
}
