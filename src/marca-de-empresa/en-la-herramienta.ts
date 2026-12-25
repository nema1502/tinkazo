import "./en-la-herramienta.css";
import { conSusEstilos } from "../carga-con-salida";
import { apoyarElLogo } from "./apoyo";
import { DIRECCION_DE_CREAR, conIdiomaYTema } from "./direcciones";
import { onLangChange } from "../idioma";
import { seVaDeLaPagina } from "../se-va";
import { acomodarLoPendiente, iniciarLaMarca, sortearConMiMarca, sortearSinMiMarca, usarLaMarcaDeAca } from "./activa";
import { alCambiarLaMarca, avisoDeLaMarca, fijarLoOscuro, marcaActiva, ponerAvisoDeLaMarca, renovarActiva, type AvisoDeMarca } from "./marca";
import { alCambiarElTema, temaOscuro } from "./tema";
import { tx, type ClaveDeMarca } from "./textos";

/**
 * La marca en la herramienta (docs/ux.md, "Tu marca"). Con una puesta, la cabecera lleva su logo: un toque abre Tu marca, para cambiarla o
 * para seguir sin ella. Una línea dice lo que nadie tocó hoy: dónde vive ahora el logo de antes, o que la marca de otro día sigue puesta.
 * También cuando el logo se fue, con la vuelta en un toque: porque se tocó Sin mi marca, o porque entró otra cuenta.
 * La ficha no responde desde el toque de Sellar hasta que sale quien gana, y la línea espera además a la lista siguiente: el
 * resultado y los premios que faltan se miran sin nada encima.
 */

const SVG = "http://www.w3.org/2000/svg";
let ficha: HTMLButtonElement | null = null;
let aviso: HTMLElement | null = null;
let estabaCallada = false;
/** Cierra Tu marca y su editor, si ya bajaron. */
let cerrarVentana: (() => void) | null = null;

/** Lo que dice la línea y su botón. */
const DICE: Readonly<Record<AvisoDeMarca, readonly [ClaveDeMarca, ClaveDeMarca]>> = {
  puesto: ["siguePuesto", "ver"], espera: ["espera", "ver"], sigue: ["sigue", "ver"], ajena: ["ajena", "usarla"], sacada: ["sacada", "deshacer"],
};

/** Lo que hace falta saber del sorteo. Lo entrega `traer.ts`, que dice por qué. */
export interface LaMesa {
  /** Hay un sorteo sellado, o a medio sellar, sin quien gana. */
  sinTerminar(): boolean;
  /** El momento del sorteo: del toque de Sellar, también mientras espera para seguir solo, a que termina el show. */
  enElMomento(): boolean;
  sellada(): boolean;
  sorteada(): boolean;
  alCambiar(fn: () => void): void;
}
let mesa: LaMesa | null = null;
const enElMomento = (): boolean => mesa?.enElMomento() === true;

async function abrir(): Promise<void> {
  if (enElMomento()) return;
  ficha?.setAttribute("aria-busy", "true");
  try {
    const { abrirTuMarca, cerrarTuMarca } = await conSusEstilos(import("./ventana"));
    cerrarVentana = cerrarTuMarca;
    // Con el wifi lento la ventana puede bajar después de Sellar: ahí ya no se abre.
    if (enElMomento()) return;
    // La línea se va al abrir: el foco vuelve a la ficha, que se queda.
    if (ficha && !ficha.hidden && aviso?.contains(document.activeElement)) ficha.focus({ preventScroll: true });
    abrirTuMarca({
      sortear: () => void sortearConMiMarca(),
      campana: () => {
        seVaDeLaPagina();
        location.assign(conIdiomaYTema(DIRECCION_DE_CREAR, location.search));
      },
      sinMarca: seguirSinMarca,
    });
    // Con la marca puesta ya está todo dicho. Si espera, mirar no alcanza: la línea sigue hasta que se pone la marca o se cierra.
    if (avisoDeLaMarca() !== "espera") ponerAvisoDeLaMarca(null);
  } catch {
    // Sin conexión: el botón sigue ahí para tocarlo otra vez, y el nombre lo dice.
    ficha?.classList.add("tm-fallo");
    aviso?.classList.add("tm-fallo");
    pintar();
    return;
  } finally {
    ficha?.removeAttribute("aria-busy");
  }
  ficha?.classList.remove("tm-fallo");
  aviso?.classList.remove("tm-fallo");
  pintar();
}

/** Sin mi marca, tocado acá o en el editor del logo: el foco va a Deshacer, que queda hasta el sorteo siguiente. */
export function seguirSinMarca(): void {
  sortearSinMiMarca();
  if (aviso && !aviso.hidden) aviso.querySelector<HTMLElement>(".tm-ver")?.focus({ preventScroll: true });
}
/** El botón de la línea: la vuelta en un toque, o Tu marca. */
function atender(): void {
  const que = avisoDeLaMarca();
  if (enElMomento()) return;
  if (aviso?.classList.contains("tm-fallo") || (que !== "ajena" && que !== "sacada")) return void abrir();
  if (que === "ajena") usarLaMarcaDeAca();
  else sortearConMiMarca();
  ficha?.focus({ preventScroll: true });
}

function armar(): void {
  const elLogo = document.querySelector<HTMLElement>("header .bar .wordmark, header .wordmark");
  if (!elLogo || ficha) return;
  ficha = document.createElement("button");
  ficha.type = "button";
  ficha.id = "marca-puesta";
  ficha.className = "tm-ficha";
  ficha.setAttribute("aria-haspopup", "dialog");
  ficha.addEventListener("click", () => void abrir());
  elLogo.after(ficha);

  aviso = document.createElement("div");
  aviso.id = "marca-aviso";
  aviso.className = "tm-aviso";
  const dice = document.createElement("p"), ver = document.createElement("button"), x = document.createElement("button"), svg = document.createElementNS(SVG, "svg"), trazo = document.createElementNS(SVG, "path");
  dice.id = "marca-aviso-dice";
  dice.setAttribute("role", "status");
  ver.type = x.type = "button";
  ver.className = "tm-ver";
  ver.setAttribute("aria-describedby", dice.id);
  x.className = "tm-callar";
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  trazo.setAttribute("d", "M5 5l14 14M19 5L5 19");
  svg.append(trazo);
  x.append(svg);
  ver.addEventListener("click", atender);
  x.addEventListener("click", () => {
    aviso?.classList.remove("tm-fallo");
    ficha?.classList.remove("tm-fallo");
    ponerAvisoDeLaMarca(null);
    pintar();
  });
  aviso.append(dice, ver, x);
  aviso.hidden = true;
  document.body.append(aviso);
}

const escribir = (e: Element | null | undefined, dice: string): void => {
  if (e && e.textContent !== dice) e.textContent = dice;
};

function pintar(): void {
  if (!ficha || !aviso) return;
  const callada = enElMomento(), empieza = callada && !estabaCallada;
  estabaCallada = callada;
  if (!callada) acomodarLoPendiente();
  const m = marcaActiva();
  if (empieza && m) renovarActiva();
  // Lo que no bajó antes de sortear no se vuelve a decir sobre el resultado.
  if (empieza) for (const e of [ficha, aviso]) e.classList.remove("tm-fallo");
  // Lo que va sobre lo oscuro es lo que había al sellar. Ver otra vez un sorteo ya hecho no lo cambia.
  if (empieza && !mesa?.sorteada()) {
    fijarLoOscuro();
    // Lo que ya se leyó al armar la lista se dice una vez: la siguiente se arma con la gente delante.
    const dicho = avisoDeLaMarca();
    if (dicho === "sacada" || (!aviso.hidden && (dicho === "puesto" || dicho === "sigue"))) ponerAvisoDeLaMarca(null);
  }
  // Un toque que esperaba puede seguir solo con Tu marca abierta: el sorteo no nace debajo de ella.
  if (empieza) cerrarVentana?.();
  ficha.hidden = !m;
  ficha.disabled = callada;
  if (m) {
    const nombre = m.nombre.trim() || tx("titulo"), hay = ficha.querySelector("img"), logo = m.logo && ((temaOscuro() && m.oscuro) || m.logo), src = logo ? `data:${logo.t};base64,${logo.b}` : "";
    if ((hay?.src ?? "") !== src || ficha.textContent !== nombre) {
      const dice = document.createElement("span");
      dice.textContent = nombre;
      ficha.replaceChildren(dice);
      if (logo) {
        // El logo guardado ya pasó por `validarLogo`: una imagen, que en una etiqueta de imagen no ejecuta nada.
        const i = document.createElement("img");
        i.alt = "";
        i.src = src;
        ficha.prepend(i);
      }
      ficha.classList.toggle("tm-con-logo", !!logo);
    }
    // Uno blanco no se ve con el tema claro, y su nombre está escondido: ahí va sobre una placa.
    void apoyarElLogo(ficha.querySelector("img"), ficha);
    ficha.setAttribute("aria-label", ficha.classList.contains("tm-fallo") ? tx("noAbre") : tx("sorteasCon").replace("{marca}", m.nombre.trim() || tx("tuMarca")));
  }
  // Si Tu marca no bajó, se dice a la vista, también con la marca puesta: ahí lo que se tocó fue la ficha.
  const que = avisoDeLaMarca(), fallo = aviso.classList.contains("tm-fallo");
  aviso.hidden = callada || (!fallo && (!que || mesa?.sellada() === true));
  const [dice, ver, x] = [...aviso.children];
  const [clave, boton] = fallo ? (["noAbre", "deNuevo"] as const) : DICE[que ?? "espera"];
  const linea = tx(clave).replace("{marca}", () => m?.nombre.trim() || tx("tuMarca"));
  escribir(dice, aviso.hidden ? "" : linea);
  escribir(ver, tx(boton));
  x?.setAttribute("aria-label", tx("cerrar"));
}

/** Al abrir la herramienta, antes del cuadro del logo: pone la marca que corresponde y la muestra. */
export function iniciarMarcaEnLaHerramienta(laMesa: LaMesa): void {
  mesa = laMesa;
  iniciarLaMarca(laMesa.sinTerminar);
  // La puerta Soy una empresa de Tu cuenta. Sin conexión no está, y Tu cuenta abre igual. Sin el ingreso propio esa cuenta no existe, y el
  // armado borra estas líneas.
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") {
    void import("./en-la-cuenta").then((m) => m.ponerSoyUnaEmpresa()).catch(() => undefined);
  }
  armar();
  pintar();
  alCambiarLaMarca(pintar);
  laMesa.alCambiar(pintar);
  document.addEventListener("tinkazo:cuenta", pintar);
  onLangChange(pintar);
  alCambiarElTema(pintar);
  // El paso del sorteo (sellada, sorteando, con quien ganó) lo dice la página en sus marcas.
  new MutationObserver(pintar).observe(document.body, { attributes: true, attributeFilter: ["data-paso", "data-vista", "data-show", "data-mundo-sella", "data-mundo-sortea"] });
}
