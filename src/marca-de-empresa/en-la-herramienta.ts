import "./en-la-herramienta.css";
import { conSusEstilos } from "../carga-con-salida";
import { DIRECCION_DE_CREAR, conIdiomaYTema } from "./direcciones";
import { onLangChange } from "../idioma";
import { app } from "../state";
import { alCambiarElToqueDeSellar, sorteoSinTerminar } from "../ui/logo-a-tiempo";
import { alCambiarLaMarcha, sorteoEnMarcha } from "../ui/sorteo-en-marcha";
import { iniciarLaMarca, sortearConMiMarca, sortearSinMiMarca } from "./activa";
import { alCambiarLaMarca, avisoDeLaMarca, marcaActiva, marcaGuardada, ponerAvisoDeLaMarca, renovarActiva } from "./marca";
import { tx } from "./textos";

/**
 * La marca en la herramienta (docs/ux.md, "Tu marca"). Con una puesta, la cabecera lleva su logo: un toque abre Tu marca, para cambiarla o
 * para seguir sin ella. Una línea dice lo que cambió sin que nadie lo tocara: dónde vive ahora el logo de antes, o que la marca de ayer se
 * sacó sola. La ficha no responde desde el toque de Sellar hasta que sale quien gana, y la línea espera además a la lista siguiente: el
 * resultado y los premios que faltan se miran sin nada encima.
 */

const SVG = "http://www.w3.org/2000/svg";
let ficha: HTMLButtonElement | null = null;
let aviso: HTMLElement | null = null;
let estabaCallada = false;

/** El momento del sorteo: del toque de Sellar a que termina el show. */
const enElMomento = (): boolean => sorteoSinTerminar() || sorteoEnMarcha() || document.body.hasAttribute("data-show");

async function abrir(): Promise<void> {
  if (enElMomento()) return;
  ficha?.setAttribute("aria-busy", "true");
  try {
    const { abrirTuMarca } = await conSusEstilos(import("./ventana"));
    // Con el wifi lento la ventana puede bajar después de Sellar: ahí ya no se abre.
    if (enElMomento()) return;
    abrirTuMarca({
      sortear: () => void sortearConMiMarca(),
      campana: () => location.assign(conIdiomaYTema(DIRECCION_DE_CREAR, location.search)),
      sinMarca: sortearSinMiMarca,
    });
    // Con el logo puesto ya está todo dicho. Si espera, mirar no alcanza: la línea sigue hasta que se pone la marca o se cierra.
    if (avisoDeLaMarca() === "puesto") ponerAvisoDeLaMarca(null);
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
  ver.addEventListener("click", () => {
    if (avisoDeLaMarca() !== "vencida" || enElMomento()) return void abrir();
    sortearConMiMarca();
    ficha?.focus({ preventScroll: true });
  });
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
  const m = marcaActiva(), callada = enElMomento(), empieza = callada && !estabaCallada;
  estabaCallada = callada;
  if (empieza && m) renovarActiva();
  ficha.hidden = !m;
  ficha.disabled = callada;
  if (m) {
    const nombre = m.nombre.trim() || tx("titulo"), hay = ficha.querySelector("img"), src = m.logo ? `data:${m.logo.t};base64,${m.logo.b}` : "";
    if ((hay?.src ?? "") !== src || ficha.textContent !== nombre) {
      const dice = document.createElement("span");
      dice.textContent = nombre;
      ficha.replaceChildren(dice);
      if (m.logo) {
        // El logo guardado ya pasó por `validarLogo`: una imagen, que en una etiqueta de imagen no ejecuta nada.
        const i = document.createElement("img");
        i.alt = "";
        i.src = src;
        ficha.prepend(i);
      }
      ficha.classList.toggle("tm-con-logo", !!m.logo);
    }
    ficha.setAttribute("aria-label", ficha.classList.contains("tm-fallo") ? tx("noAbre") : tx("sorteasCon").replace("{marca}", m.nombre.trim() || tx("tuMarca")));
  }
  // Si Tu marca no bajó, se dice a la vista, también con la marca puesta: ahí lo que se tocó fue la ficha.
  const que = avisoDeLaMarca(), fallo = aviso.classList.contains("tm-fallo");
  aviso.hidden = callada || (!fallo && (!que || app.frozen !== null));
  const [dice, ver, x] = [...aviso.children];
  const linea = fallo ? tx("noAbre") : que === "vencida" ? tx("otraVezCon").replace("{marca}", () => marcaGuardada()?.nombre.trim() || tx("tuMarca")) : tx(que === "puesto" ? "siguePuesto" : "espera");
  escribir(dice, aviso.hidden ? "" : linea);
  escribir(ver, tx(fallo ? "deNuevo" : que === "vencida" ? "si" : "ver"));
  x?.setAttribute("aria-label", tx("cerrar"));
}

/** Al abrir la herramienta, antes del cuadro del logo: pone la marca que corresponde y la muestra. */
export function iniciarMarcaEnLaHerramienta(): void {
  iniciarLaMarca(sorteoSinTerminar);
  armar();
  pintar();
  alCambiarLaMarca(pintar);
  alCambiarElToqueDeSellar(pintar);
  alCambiarLaMarcha(pintar);
  document.addEventListener("tinkazo:cuenta", pintar);
  onLangChange(pintar);
  // El paso del sorteo (sellada, sorteando, con quien ganó) lo dice la página en sus marcas.
  new MutationObserver(pintar).observe(document.body, { attributes: true, attributeFilter: ["data-paso", "data-vista", "data-show", "data-mundo-sella", "data-mundo-sortea"] });
}
