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
import { conOido, perfilDelToken, type PerfilDeGoogle } from "./perfil";
import type { ClaveDelIngreso } from "./textos";
import { avisarError } from "../errores/aviso";
import type { FallaDelIngreso, IngresoListo } from "../llave/ingreso";
import type { ClientePortero } from "../llave/portero-llave";
import type { CorreoDeLaVentana } from "./ventana-cuenta";
import type { ClaveDeLaCuenta } from "./textos-cuenta";
import { piezasDelPiloto, textoConPiloto } from "./piloto-bajado";
import { VALOR_DEL_PILOTO_DE_LA_CUENTA } from "./piloto-cuenta";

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
  /**
   * Más formas de entrar: la ventana de siempre con el correo y la billetera. Con el piloto la abre Tengo una billetera.
   * `terminosALaVista`: si la línea de los términos se veía al tocarlo. Sin ella (Google no cargó) no se acepta nada acá.
   */
  otrasFormas: (terminosALaVista?: boolean) => void;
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
  /**
   * Con el piloto de la cuenta (#662), en la de entrar: Entrá con Google, la llama que saluda en su camino, Entrar con mi correo en
   * lugar de Más formas (con `correo`, en esta misma ventana), Tengo una billetera al lado (`otrasFormas`) y, si Google no carga, Seguir
   * en Prueba, gratis (`alPrueba`). En la de dentro de una app, solo Entrar con mi correo y Tengo una billetera en lugar de Más formas.
   */
  piloto?: boolean;
  correo?: CorreoDeLaVentana;
  alPrueba?: () => void;
  /** En la de la app: si hay entrada con el correo. Con correo, el segundo botón es Con mi correo, y lleva a las otras formas. */
  conCorreo?: boolean;
  /** En la de la app: el navegador para Abrir en el navegador. Solo las pruebas lo cambian. */
  entornoParaAbrir?: EntornoDeAbrir;
}

// Con el piloto de la cuenta (#662), sus palabras también en la otra forma de sellar y en la de renovar (`textoConPiloto`).
// `piloto`: si vale, cuando quien abre la ventana ya lo dijo. Por defecto, la marca de esta pestaña.
const tx = (clave: ClaveDelIngreso, piloto?: boolean): string => textoConPiloto(clave, getLang() === "en" ? "en" : "es", piloto);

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
  linea.textContent = preparar ? tx(preparar.aparato === "compu" ? "inProveedorOCompu" : "inProveedorOCelular", o.piloto) : t("conLaCuentaDelProveedor");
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
  const dePreparar = preparar ? boton(tx(preparar.aparato === "compu" ? "inTeclaCompu" : "inTeclaCelular", o.piloto), preparar.alTocar) : null;
  const delProveedor = boton(tx("inProveedorSeguir"), o.alProveedor);
  boton(tx("inAhoraNo"));
  (dePreparar ?? delProveedor).focus({ preventScroll: true });
}

/**
 * El enlace de esta página para abrirla en el navegador. Con el piloto de la cuenta (#662), con su marca: la dirección ya no la tiene
 * (vive en esta pestaña), y la del navegador es otra pestaña. Si la dirección ya trae otro piloto, queda como está. Con el ingreso
 * propio solo en piloto, sin la marca: ahí la de la cuenta vale solo con la del ingreso, que es de este navegador y no cabe en la
 * misma dirección (`?piloto=` lleva un valor).
 */
function enlaceParaElNavegador(piloto: boolean): string {
  if (!piloto || import.meta.env.VITE_INGRESO_PROPIO === "piloto") return location.href;
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has("piloto")) u.searchParams.set("piloto", VALOR_DEL_PILOTO_DE_LA_CUENTA);
    return u.toString();
  } catch {
    return location.href;
  }
}

/** Abre la ventana. Devuelve cómo cerrarla. */
export function abrirVentanaDeEntrar(o: OpcionesDeLaVentana): { cerrar: () => void } {
  const titulo: ClaveDelIngreso = o.modo === "app" ? "inAppTitulo" : o.modo === "renovar" ? "inRenovarTitulo" : o.modo === "proveedor" ? "inProveedorTitulo" : "inTitulo";
  /**
   * El piloto de la cuenta (#662): solo en la de entrar, y con lo del piloto ya bajado (`piloto-bajado.ts`, lo espera quien abre la
   * ventana). Sin eso, la ventana de siempre.
   */
  const pz = o.piloto === true && o.modo === "entrar" ? piezasDelPiloto() : null;
  const piloto = pz !== null;
  const txc = (clave: ClaveDeLaCuenta): string => pz?.textoDeLaCuenta(clave, getLang() === "en" ? "en" : "es") ?? "";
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
  linea.textContent = piloto ? txc("cuLinea") : tx(o.modo === "app" ? (o.conCorreo ? "inAppLineaCorreo" : "inAppLinea") : o.modo === "renovar" ? "inRenovarLinea" : "inLinea", o.piloto);
  dlg.cuerpo.append(linea);

  /** Con el piloto: el paso del correo está abierto, y Google falló mientras tanto (se dice al volver, sin pisar lo que se escribe). */
  let conElCorreo = false;
  let falloDeGoogleEnEspera = false;
  /** Con el piloto, se tocó Probar de nuevo y Google todavía no contestó: si vuelve a fallar, el título se anuncia otra vez. */
  let reintentando = false;
  /**
   * Lo del piloto para Entrar con mi correo y Tengo una billetera: en la de entrar y también en la de dentro de una app, donde Google no
   * deja entrar pero el correo sí. Así el piloto no muestra Más formas de entrar en ningún lado.
   */
  const pc = pz ?? (o.piloto === true && o.modo === "app" ? piezasDelPiloto() : null);
  // Con el piloto, Entrar con mi correo, en esta misma ventana. Sin cómo entrar con el correo acá, la ventana de siempre.
  const masFormas: HTMLButtonElement = pc
    ? pc.botonDelCorreo(() => {
        const tituloDeLaVentana = dlg.card.querySelector<HTMLElement>(".dlg-h");
        if (!o.correo || !tituloDeLaVentana) {
          const terminos = dlg.cuerpo.querySelector<HTMLElement>(".login-terminos");
          const aLaVista = terminos !== null && !terminos.hidden;
          dlg.cerrar();
          o.otrasFormas(aLaVista);
          return;
        }
        conElCorreo = true;
        pc.abrirElCorreo(
          {
            titulo: tituloDeLaVentana,
            linea,
            esconder: [...dlg.cuerpo.querySelectorAll<HTMLElement>(".in-google, .in-estado"), ...dlg.pie.querySelectorAll<HTMLElement>("button")],
            cerrar: dlg.cerrar,
            fondo: dlg.card.parentElement ?? dlg.card,
            volverA: masFormas,
            alSacar: () => {
              conElCorreo = false;
              if (!falloDeGoogleEnEspera) return;
              falloDeGoogleEnEspera = false;
              montarElBoton(null);
            },
          },
          o.correo,
        );
      })
    : document.createElement("button");
  if (!pc) {
    masFormas.type = "button";
    masFormas.className = "login-modo";
    masFormas.textContent = tx("inMasFormas");
    masFormas.addEventListener("click", () => {
      dlg.cerrar();
      o.otrasFormas();
    });
  }
  // Con el piloto, quien entra con una billetera de Stellar no se queda sin camino: Tengo una billetera, al lado de Entrar con mi correo,
  // abre la ventana de siempre con todas sus formas, como Más formas.
  // Si Google no cargó, la línea de los términos está escondida: no se dan por aceptados, y la ventana de siempre pinta la suya.
  const conLaBilletera = pc
    ? pc.botonDeLaBilletera(() => {
        const terminos = dlg.cuerpo.querySelector<HTMLElement>(".login-terminos");
        const aLaVista = terminos !== null && !terminos.hidden;
        dlg.cerrar();
        o.otrasFormas(aLaVista);
      })
    : null;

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
      enlace: () => enlaceParaElNavegador(o.piloto === true),
      tx: txDeAbrir,
      ...(o.entornoParaAbrir ? { entorno: o.entornoParaAbrir } : {}),
    });
    // Con el piloto, los términos se ven antes de aceptarlos: escondidos hasta que se entra con el correo (`abrirElCorreo` los muestra).
    if (conLaBilletera) {
      const terminos = lineaDeTerminos();
      terminos.hidden = true;
      dlg.cuerpo.append(terminos);
      const otras = document.createElement("div");
      otras.className = "cu-otras";
      otras.append(masFormas, conLaBilletera);
      dlg.pie.append(abrir, otras);
      return { cerrar: dlg.cerrar };
    }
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
  // La llama que saluda, arriba, en la primera parada del camino que sigue con la llave de acceso.
  if (pz) pz.llamaDeEntrar(dlg.cuerpo);
  if (o.modo === "renovar" && o.alSaltear) {
    const ahoraNo = document.createElement("button");
    ahoraNo.type = "button";
    ahoraNo.className = "login-modo";
    ahoraNo.textContent = tx("inAhoraNo");
    ahoraNo.addEventListener("click", () => dlg.cerrar());
    dlg.pie.append(ahoraNo);
  } else if (conLaBilletera) {
    // En una misma fila: no le suma alto al pie.
    const otras = document.createElement("div");
    otras.className = "cu-otras";
    otras.append(masFormas, conLaBilletera);
    dlg.pie.append(otras);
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

  /** El foco al título de la ventana: si ya estaba ahí, vuelve a llegar, para que el lector de pantalla lo lea otra vez. */
  function llevarElFocoAlTitulo(t: HTMLElement): void {
    if (!t.hasAttribute("tabindex")) t.tabIndex = -1;
    if (document.activeElement === t) t.blur();
    t.focus({ preventScroll: true });
  }

  /**
   * El botón de Google en su lugar, o que no se pudo si lo de la llave no llegó: con Probar de nuevo, que lo vuelve a pedir, y Más
   * formas como segunda salida.
   */
  function montarElBoton(llave: LlaveParaLaVentana | null): void {
    reintentando &&= !llave;
    if (!llave) {
      // Con el correo abierto, el fallo de Google no pisa lo que se escribe: se dice al volver.
      if (piloto && conElCorreo) {
        falloDeGoogleEnEspera = true;
        return;
      }
      // Con el piloto, el fallo dice qué pasó en el título y la línea, con Probar de nuevo, Entrar con mi correo y Seguir en Prueba.
      const tituloDeLaVentana = piloto ? dlg.card.querySelector<HTMLElement>(".dlg-h") : null;
      if (tituloDeLaVentana) tituloDeLaVentana.textContent = txc("cuSinGoogleTitulo");
      // Después de Probar de nuevo, el foco estaba en el título: vuelve a llegar, así el lector de pantalla dice que Google sigue sin abrir.
      if (tituloDeLaVentana && reintentando) {
        reintentando = false;
        llevarElFocoAlTitulo(tituloDeLaVentana);
      }
      if (piloto) linea.textContent = txc("cuSinGoogleLinea");
      else aviso.textContent = tx("inNoSePudo");
      avisarError("SITIO-04", "entrar", undefined, piloto ? linea : aviso);
      const aPrueba = pz && o.alPrueba ? pz.botonDePrueba(() => o.alPrueba?.()) : null;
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
          // El botón que tenía el foco ya no está: el foco va al título, no al cuerpo de la página.
          if (tituloDeLaVentana) {
            reintentando = true;
            llevarElFocoAlTitulo(tituloDeLaVentana);
          }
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
