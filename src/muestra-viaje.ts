import "./styles.css";
import "./ui/espera-viva/viaje/viaje.css";
import { DATOS } from "./ui/espera-viva/viaje/datos";
import { ESCENAS } from "./ui/espera-viva/viaje/escenas";
import { franjaHtml, iconosHtml, ponerColores, postalHtml } from "./ui/espera-viva/viaje/index";
import { HECHAS, type EscenaId } from "./ui/espera-viva/viaje/ruta";

/**
 * La hoja de contactos del viaje al juego (`muestras/viaje.html`, #626). Solo para desarrollo: el build del sitio no la
 * incluye. Muestra cada escena en todos sus lugares, al tamaño que tiene en la página de verdad, congelada en un segundo
 * (`t`) para mirarla y sacarle fotos. Mide, por franja, cuántas animaciones corren y si el rótulo toca al protagonista.
 *
 *   escena=carreton     una sola escena (sin esto, todas)
 *   fase=paso|llegada   solo el paseo o solo la llegada
 *   lugar=grande|celular|boton|cortina|linea|todos
 *   t=1                 el segundo en que se congela (por defecto 1)
 *   tira=0,0.25,0.5     varios cuadros de la misma franja, uno debajo del otro
 *   quieta=1, vivo=1, dato=1, theme=light|dark, lang=es|en
 */

const q = new URLSearchParams(location.search);
const tema = q.get("theme");
if (tema === "light" || tema === "dark") document.documentElement.dataset.theme = tema;
const lengua = q.get("lang") === "en" ? "en" : "es";
document.documentElement.lang = lengua;
const quieta = q.get("quieta") === "1";
const vivo = q.get("vivo") === "1";
const conDato = q.get("dato") === "1";
const soloEscena = q.get("escena") as EscenaId | null;
const soloFase = q.get("fase");
const soloLugar = q.get("lugar") ?? "todos";
const t = Number(q.get("t") ?? "1");
const tira = (q.get("tira") ?? "").split(",").filter(Boolean).map(Number);

type Lugar = "grande" | "celular" | "boton" | "cortina" | "linea";
/** Lo que mide cada lugar en la página de verdad: la frase grande en 1080, el celular de 390 x 844, el botón, la cortina y la línea de la tarjeta. */
const MEDIDAS: Record<Lugar, [number, number]> = { grande: [795, 156], celular: [358, 135], boton: [40, 40], cortina: [440, 110], linea: [104, 28] };

ponerColores();

const estilo = document.createElement("style");
estilo.textContent = `
  body { margin: 0; background: var(--paper); color: var(--ink); font-family: system-ui, sans-serif; }
  .muestra-viaje { padding: 16px; display: grid; gap: 18px; }
  .mv-escena { display: grid; gap: 10px; border-top: 3px solid var(--ink); padding-top: 10px; }
  .mv-escena h2 { margin: 0; font-size: 18px; }
  .mv-fila { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
  .mv-item { display: grid; gap: 4px; justify-items: start; }
  .mv-item > small { font-size: 12px; color: var(--ink2); }
  .mv-boton { display: inline-flex; align-items: center; gap: 0; padding: 12px 18px; border: 3px solid var(--ink); border-radius: 14px; background: var(--card); font: 800 18px system-ui; box-shadow: 3px 3px 0 var(--ink); }
  .mv-boton > .espera-viva { margin: -12px 10px -12px 0; }
  .mv-oscuro.gc-graba { position: static !important; inset: auto !important; transform: none !important; }
  .mv-oscuro { padding: 8px 10px; background: #191919; border-radius: 8px; color: #f6efe2; font: 700 14px system-ui; display: inline-flex; gap: 8px; align-items: center; }
  .mv-tira { display: grid; gap: 6px; }
  .mv-dato { margin: 0; font-size: 16px; color: var(--ink2); }
  .mv-medida { font-size: 12px; color: var(--ink2); }
  .mv-medida b.mal { color: var(--magenta-ink); }
`;
document.head.append(estilo);

const anim = (lugar: Lugar, fase: "momento" | "casi", adentro: string, extra = ""): string => {
  const [w, h] = MEDIDAS[lugar];
  const lugarReal = lugar === "boton" ? "boton" : lugar === "linea" || lugar === "cortina" ? "linea" : "reloj";
  return `<span class="espera-viva" data-version="viaje" data-fase="${fase}" data-lugar="${lugarReal}"${quieta ? " data-quieta" : ""} aria-hidden="true" style="display:inline-block;position:relative;width:${w}px;height:${h}px"${extra}><span class="ea-escena">${adentro}</span></span>`;
};

/** Una franja con una postal ya a la vista, en el paseo o en la llegada. */
function franja(id: EscenaId, rol: "paso" | "llegada", lugar: Lugar): string {
  const fase = rol === "llegada" ? "casi" : "momento";
  const hecha = lugar === "cortina" || lugar === "linea";
  let html = franjaHtml(fase, !quieta && !hecha).replace('class="v-franja"', `class="v-franja"${hecha ? " data-hecha" : ""}`);
  const postal = postalHtml(id, rol, lengua).replace('data-estado="prepara"', 'data-estado="ve" data-entrada="no"');
  html = html.replace('<span class="v-postales"></span>', `<span class="v-postales">${postal}</span>`);
  // Las parabas en el aire, como en un cambio de postal.
  html = html.replace('<span class="v-parabas">', '<span class="v-parabas" data-vuelo="a">');
  return anim(lugar, fase, html, ` data-icono="${id}"`);
}

function item(titulo: string, html: string): string {
  return `<div class="mv-item"><small>${titulo}</small>${html}<span class="mv-medida"></span></div>`;
}

function deLaEscena(id: EscenaId): string {
  const e = ESCENAS[id];
  if (!e) return "";
  const llega = !!e.llegada || !!e.ancho || !!e.icono;
  const piezas: string[] = [];
  const quiere = (lugar: Lugar): boolean => soloLugar === "todos" || soloLugar === lugar;
  const fases = (["paso", "llegada"] as const).filter((f) => (!soloFase || soloFase === f) && (f === "paso" || llega));
  for (const f of fases) {
    for (const lugar of ["grande", "celular"] as const) {
      if (!quiere(lugar)) continue;
      if (tira.length) piezas.push(item(`${lugar}, ${f}, t = ${tira.join(" / ")}`, `<div class="mv-tira">${tira.map((x) => `<div data-t="${x}">${franja(id, f, lugar)}</div>`).join("")}</div>`));
      else piezas.push(item(`${lugar}, ${f}`, franja(id, f, lugar)));
    }
  }
  if (llega && e.icono && quiere("boton") && !tira.length) {
    for (const fase of ["momento", "casi"] as const) {
      const texto = fase === "casi" ? (lengua === "en" ? "Almost there" : "Ya casi") : lengua === "en" ? "Just a moment" : "Falta un momento";
      piezas.push(item(`botón, ${fase}`, `<span class="mv-boton">${anim("boton", fase, iconosHtml(), ` data-icono="${id}"`)}<span>${texto}</span></span>`));
    }
  }
  if (llega && quiere("cortina") && !tira.length && (!soloFase || soloFase === "llegada")) piezas.push(item("cortina", franja(id, "llegada", "cortina")));
  if (llega && e.icono && quiere("linea") && !tira.length) {
    piezas.push(item("línea de la tarjeta", `<span class="mv-oscuro gc-graba"><span>${lengua === "en" ? "Almost there" : "Ya casi"}</span>${anim("linea", "casi", iconosHtml(), ` data-icono="${id}"`)}</span>`));
  }
  const dato = conDato ? `<p class="mv-dato">${DATOS[lengua][id] ?? ""}</p>` : "";
  return `<section class="mv-escena" data-escena="${id}"><h2>${id}</h2><div class="mv-fila">${piezas.join("")}</div>${dato}</section>`;
}

const escenas = soloEscena ? HECHAS.filter((x) => x === soloEscena) : HECHAS;
const main = document.getElementById("muestra") as HTMLElement;
main.innerHTML = escenas.map(deLaEscena).join("");

/** Congela cada franja en su segundo: todas las animaciones en pausa, en el mismo punto. */
function congelar(): void {
  for (const caja of Array.from(main.querySelectorAll<HTMLElement>(".espera-viva"))) {
    const tCaja = Number(caja.closest<HTMLElement>("[data-t]")?.dataset.t ?? t);
    for (const a of caja.getAnimations({ subtree: true })) {
      a.pause();
      a.currentTime = tCaja * 1000;
    }
  }
}

/** Por franja: cuántas animaciones corren y si el rótulo toca al protagonista. */
function medir(): void {
  for (const it of Array.from(main.querySelectorAll<HTMLElement>(".mv-item"))) {
    const caja = it.querySelector<HTMLElement>(".espera-viva");
    const salida = it.querySelector<HTMLElement>(".mv-medida");
    if (!caja || !salida) continue;
    const corren = caja.getAnimations({ subtree: true }).length;
    const rotulo = caja.querySelector<HTMLElement>(".v-postal[data-rol='paso'] .v-rotulo");
    const prota = caja.querySelector<HTMLElement>(".v-postal .v-prota > .v-p");
    let toca = "";
    if (rotulo && prota && rotulo.getBoundingClientRect().width > 0) {
      const r = rotulo.getBoundingClientRect();
      const p = Array.from(caja.querySelectorAll<HTMLElement>(".v-postal .v-prota .v-p")).map((x) => x.getBoundingClientRect()).filter((b) => b.width > 0);
      const choca = p.some((b) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top);
      toca = `, rótulo ${Math.round(r.width)} px, ${choca ? '<b class="mal">toca al protagonista</b>' : "libre"}`;
    }
    salida.innerHTML = `${corren} animaciones${toca}`;
  }
}

requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    if (!vivo) congelar();
    medir();
    document.body.dataset.lista = "1";
  }),
);
