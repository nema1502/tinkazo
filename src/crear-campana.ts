/** Entrada de crear-campana.html: la página donde quien organiza arma la campaña de su empresa por pasos. */

import "./pagina";
import "./version-nueva";
import "./campana/campana.css";
import "./campana/crear.css";
import "./iconos.css";
import { getLang, initialLang, onLangChange, setLang, texto, textos } from "./idioma";
import { campanasActivo } from "./campana/bandera";
import { CONSULTA_DE_LAPTOP, escalaDeLaCaja, montarCreador, type DepsDelCreador } from "./campana/crear/panel";
import { achicarLogo, depsDelNavegador } from "./campana/crear/logo";
import { zonaDelNavegador } from "./campana/crear/horas";
import { sufijoNuevo } from "./campana/crear/estado";
import { costoDelRetiroTexto } from "./costo-del-retiro";
import { guardarBorrador } from "./campana/borrador";
import { direccionDelPanel } from "./campana/direccion-del-panel";
import { comisionDelBuild, eventoDelBuild } from "./stellar/comision-config";
import { comisionDelArmado } from "./campana/crear/costo";
import { entornoDelBuild } from "./stellar/venta-piloto";
import { anotarseSinBilleteraActivo } from "./campana/persona-bandera";
import { campanasConGoogleActivo } from "./campana/con-google-bandera";
import { UNIDADES_POR_DOLAR } from "./campana/crear/constantes";
import { depsDelEvento, direccionesDeModo, pedidoDeModo } from "./campana/crear/modo";
import { HORAS_DEL_COMIENZO, crearArmadorDeEmpresa } from "./campana/crear/de-empresa";
import { empresaPropiaActiva } from "./campana/empresa-bandera";
import { network } from "./stellar/config";
import { marcaDelCreador } from "./marca-de-empresa/en-el-creador";
import { recorridoDelCreador } from "./campana/crear/cara";
import { frenarLoSoltado } from "./logo-soltado";
import { irAPagina } from "./se-va";

const raiz = document.querySelector<HTMLElement>("#ccp");
const aviso = document.querySelector<HTMLElement>("#ccp-aviso");
const parametros = new URLSearchParams(location.search);
const demo = parametros.get("demo") === "1";
/** Lo más pesado que se abre como campaña: una de verdad pesa menos de 100 KB. */
const MAXIMO_DEL_ARCHIVO_A_ABRIR = 400_000;
setLang(initialLang());

/** El almacenamiento local, o null si el navegador lo bloquea. */
function almacenLocal(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Baja un texto como archivo: un enlace con descarga que se suelta enseguida. */
function bajarTexto(nombre: string, contenido: string): void {
  const archivo = new Blob([contenido], { type: nombre.endsWith(".txt") ? "text/plain" : "application/json" });
  const direccion = URL.createObjectURL(archivo);
  const enlace = document.createElement("a");
  enlace.href = direccion;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(direccion), 10_000);
}

/** Compartir con la hoja del sistema, solo si el navegador sabe compartir archivos. */
function compartirConElSistema(): DepsDelCreador["compartir"] {
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return null;
  return {
    puede: (archivo) => navigator.canShare({ files: [archivo] }),
    enviar: async (archivo) => {
      await navigator.share({ files: [archivo] });
      return true;
    },
  };
}

/**
 * Deja la campaña como borrador (solo el JSON, nada personal) y lleva al panel de la portada en el modo oficial, que cobra,
 * activa y abre la inscripción. Si el navegador no deja guardar, no se va: la persona se queda y se le dice.
 */
function activarEnElPanel(texto: string): boolean {
  if (!guardarBorrador(almacenLocal(), texto)) return false;
  // El idioma y el tema de esta dirección viajan al panel: sin ellos abría con los de la memoria y el sistema.
  irAPagina(direccionDelPanel(location.search));
  return true;
}

function depsReales(): DepsDelCreador {
  // Lo que cobra Tinkazo, el mismo cobro que después pide el panel de la portada.
  const cobro = comisionDelBuild(entornoDelBuild());
  // Qué paga cada campaña lo decide el panel según lo que se arma o se abre, así que acá el cobro va siempre y no depende de la dirección.
  const persona = anotarseSinBilleteraActivo() && parametros.get("identidad") === "persona";
  // Las campañas con Google: con los dos interruptores del sitio, una campaña nueva con premio en dólares se arma de personas.
  const conGoogle = campanasConGoogleActivo();
  // La empresa que organiza con su cuenta de Tinkazo (#557). La demostración es la de siempre.
  const empresa = (import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && !demo && conGoogle && empresaPropiaActiva();
  return {
    tx: texto,
    dic: (idioma, clave) => String(textos(idioma)[clave] ?? clave),
    idioma: getLang,
    ahora: () => Date.now(),
    zona: zonaDelNavegador(),
    almacen: almacenLocal(),
    demo,
    sufijo: sufijoNuevo,
    achicar: (archivo, opciones) => achicarLogo(archivo, depsDelNavegador(), opciones),
    // Tu marca: la campaña empieza con ella, y el logo se edita en la misma ventana que en la herramienta.
    marca: marcaDelCreador({ demo }),
    leerArchivo: async (archivo) => {
      if (archivo.size > MAXIMO_DEL_ARCHIVO_A_ABRIR) throw new Error("grande");
      return archivo.text();
    },
    // El validador arrastra los dos lectores de la campaña: se baja recién cuando hay algo que bajar.
    validar: (campana, ahora) => import("./sala/validar-campana").then((m) => m.validarCampanaParaElFirmador(campana, ahora)),
    descargar: bajarTexto,
    compartir: compartirConElSistema(),
    // La foto para anunciarla y la pantalla de compartir: las dos se bajan recién cuando hacen falta.
    foto: {
      dibujar: (datos, forma) =>
        import("./campana/foto-de-campana").then((m) => m.fotoDeCampanaPng(datos, forma)).catch(() => null),
      abrir: async ({ titulo, alAbrir, ...listo }) =>
        (await import("./ui/pantalla-compartir")).abrirPantallaDeCompartir({ titulo, ...(alAbrir ? { alAbrir } : {}), preparar: () => Promise.resolve(listo) }, getLang()),
      // Traída antes del toque: la hoja del celular tiene que salir enseguida, y sin esto esperaría a que baje la pantalla.
      precargar: () => void import("./ui/pantalla-compartir").catch(() => undefined),
    },
    costo: costoDelRetiroTexto,
    // Activar solo se ofrece con lo que cobra Tinkazo configurado: es el mismo cobro que después pide el panel. Sin eso, la
    // página es la de siempre y solo baja la campaña.
    activar: cobro === null ? undefined : activarEnElPanel,
    // Tus campañas se ofrece solo si la sala de afuera la tiene: se le pregunta una vez, sin gastar nada. La demostración no la ofrece.
    tusDisponible: demo ? () => Promise.resolve(false) : () => import("./sala/campana-org").then((m) => m.salaTieneTusCampanas()),
    // El enlace a Tus campañas lleva el idioma y el tema de esta dirección, como Activar mi campaña.
    consulta: location.search,
    // Desde que se elige el premio se dice cuánto se pone en total y de qué se compone.
    comision: comisionDelArmado(cobro),
    origen: location.origin,
    tema: parametros.get("theme"),
    // Anotarse sin billetera: solo con el interruptor del sitio y el parámetro en la dirección. Sin los dos, la campaña de siempre.
    ...(persona ? { identidad: "persona" as const } : {}),
    // Con las campañas con Google el panel recibe qué pide la dirección (nada, o `identidad=persona` para el premio en mano: una
    // campaña nueva ya no se arma de cuentas) y lo que cuesta mandar cada premio (el suyo o, sin uno propio, el del retiro):
    // el mismo número que exige la sala al activar. Sin los dos interruptores estas dos claves no van y el panel es el de siempre.
    ...(conGoogle
      ? {
          modo: pedidoDeModo({ sinBilletera: anotarseSinBilleteraActivo(), conGoogle, identidad: parametros.get("identidad"), empresa }),
          envio: cobro === null ? null : Number(cobro.costoPremio ?? cobro.costo) / Number(UNIDADES_POR_DOLAR),
        }
      : {}),
    // Lo que paga cada sorteo, con hasta cuántas personas, y los enlaces para pasar de premio en dólares a premio en mano. Sin las variables
    // del cobro, o fuera de la red principal, no va ninguna de las dos claves.
    ...depsDelEvento(eventoDelBuild(entornoDelBuild()), { consulta: location.search, sinBilletera: anotarseSinBilleteraActivo(), demo, red: network.name }),
    ...((import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && empresa ? { empresa: { crear: crearArmadorDeEmpresa, comienzo: HORAS_DEL_COMIENZO }, pasarDeModo: direccionesDeModo(location.search, true) } : {}),
    cuadro: (f) => {
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => f());
      else window.setTimeout(f, 16);
    },
    esperar: (f, ms) => {
      const temporizador = window.setTimeout(f, ms);
      return () => window.clearTimeout(temporizador);
    },
    // La escala sale del alto de la caja y de un 40 % del ancho de la ventana, sin el borde del marco ni su sombra, y sin la
    // columna de pestañas del costado: el ancho de la caja sale de la escala. Se vuelve a medir cuando cambian la caja, las
    // pestañas (por el idioma), la ventana y las fuentes, que al cargar cambian lo que miden los rótulos.
    escala: (caja, alCambiar) => {
      const pestanas = caja.querySelector<HTMLElement>(".ccp-pestanas");
      // Sin matchMedia (un navegador muy viejo o un entorno de prueba) se mide como si no fuera laptop.
      const laptop = typeof window.matchMedia === "function" ? window.matchMedia(CONSULTA_DE_LAPTOP) : null;
      let vivo = true;
      const medir = (): void => {
        if (!vivo) return;
        alCambiar(escalaDeLaCaja(window.innerWidth, caja.clientHeight, laptop?.matches ? (pestanas?.offsetWidth ?? 0) : 0));
      };
      medir();
      void document.fonts?.ready.then(medir);
      laptop?.addEventListener("change", medir);
      window.addEventListener("resize", medir);
      const mirador = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
      mirador?.observe(caja);
      if (pestanas) mirador?.observe(pestanas);
      return () => {
        vivo = false;
        mirador?.disconnect();
        laptop?.removeEventListener("change", medir);
        window.removeEventListener("resize", medir);
      };
    },
  };
}

function abrir(): void {
  if (!raiz) return;
  // Sin la bandera de las campañas la página dice que todavía no están abiertas, salvo con la demostración.
  if (!campanasActivo() && !demo) {
    const decir = (): void => {
      if (aviso) aviso.textContent = texto("cpNoAbierta");
    };
    decir();
    onLangChange(decir);
    return;
  }
  if (demo) {
    const etiqueta = document.querySelector<HTMLElement>("#cmp-ejemplo");
    if (etiqueta) etiqueta.hidden = false;
  }
  // Se entra por el mapa de cuatro paradas, que guarda por dónde iba. La demostración sigue abriendo en el primer paso.
  const recorrido = demo ? null : recorridoDelCreador();
  const creador = recorrido ? recorrido({ raiz, deps: depsReales(), montar: montarCreador }) : montarCreador(raiz, depsReales());
  onLangChange(() => creador.pintar());
  // `?marca=1` llega derecho a Tu marca: es el enlace de quien quiere sortear ya con su logo.
  if (parametros.get("marca") === "1") creador.tuMarca();
}

abrir();
// Con Tu marca, la prueba y el editor a la vista, un logo soltado afuera de su lugar no se lleva a la persona de la página.
frenarLoSoltado();
