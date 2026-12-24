import { sorteoSinTerminar } from "./ui/logo-a-tiempo";
import { pedirVentana, traerImagen } from "./ui/logo-ficha";
import { TAPA_LA_SALA } from "./ui/tapa-la-sala";

/**
 * Con una marca puesta, soltar o pegar una imagen en cualquier parte de la página del sorteo abre la ventana Tu logo con esa
 * imagen. En un sorteo común no abre nada: el cuadro Tu logo no está (`sePuede`). Un texto o un CSV siguen siendo la lista. Lo registra solo `main.ts`: armar una campaña es otra página, y una imagen pegada ahí no
 * abre el logo de la comunidad.
 *
 * Soltar va en la captura, antes que la zona de la lista: una imagen no le llega (antes la leía como CSV). Mientras se
 * arrastra, el cuadro Tu logo y el borde de la página se marcan en magenta, sin texto, y se apaga solo si la imagen sale
 * de la página o deja de moverse. Pegar: si el portapapeles trae texto, la lista manda (Excel, Sheets y Word ponen una
 * imagen de las celdas junto con el texto), salvo con la ventana abierta, donde vale la imagen. Pegar en un campo (la lista
 * de nombres) es para ese campo.
 */

const html = document.documentElement;
const esImagen = (f: File): boolean => /^image\//.test(f.type) || /\.(svg|heic|heif|avif|webp)$/i.test(f.name);
/** La ventana marca la página mientras está abierta: así se sabe sin bajarla. */
const abierta = (): boolean => html.classList.contains("lv-abierta");

/** Lo que tapa la ficha: lo que tapa la sala (`TAPA_LA_SALA`, también con la pantalla grande en camino) y las ventanas. */
const TAPAS = `${TAPA_LA_SALA}, .modal-back, dialog[open]`;
/**
 * Si ahora se puede poner un logo: el cuadro Tu logo está en la página, nada lo tapa y el sorteo no está en marcha (se tocó
 * Sellar y todavía no salió quien gana: la espera y el show nacerían debajo de la ventana).
 */
function sePuede(): boolean {
  if (abierta()) return true;
  const b = document.getElementById("logo-poner");
  if (!b || sorteoSinTerminar() || document.querySelector(TAPAS) || document.getElementById("stadium")?.style.display === "block") return false;
  // En el mundo el cuadro de siempre está guardado y el logo se pone desde Detalles: ahí alcanza con que se ofrezca.
  if (document.body.hasAttribute("data-mundo-vivo")) return !b.hidden && html.dataset.modoLista !== "amigo";
  for (let n: HTMLElement | null = b; n && n !== document.body; n = n.parentElement) if (n.hidden || getComputedStyle(n).display === "none") return false;
  return true;
}
/**
 * La imagen que trae lo soltado o pegado. Con la ventana cerrada, solo si TODO es imagen: una imagen junto con una lista
 * (elegir todo en una carpeta) es para la lista, que la toma la zona de participantes. Con la ventana abierta, la primera
 * imagen, o lo primero que venga.
 */
const imagenDe = (d: DataTransfer | null): File | null => {
  const L = [...(d?.files ?? [])];
  if (abierta()) return L.find(esImagen) ?? L[0] ?? null;
  return L.length > 0 && L.every(esImagen) ? (L[0] ?? null) : null;
};
/**
 * ¿Lo que viene arrastrado es una imagen? Chrome lo dice antes de soltar, por el tipo: `si`. Un archivo sin tipo (un HEIC o un
 * AVIF en una computadora que no los conoce, pero también un CSV en una computadora sin planilla) puede serlo si viene solo:
 * `quizas`. Ese se atrapa igual, porque si no el navegador sale del sorteo para abrirlo, pero no marca la página ni baja la
 * ventana: se decide al soltar, con su nombre. Con la ventana cerrada, varios archivos son imagen solo si todos lo son.
 */
const traeImagen = (dt: DataTransfer | null): "si" | "quizas" | false => {
  const it = [...(dt?.items ?? [])].filter((i) => i.kind === "file");
  if (it.length) {
    const tipo = (i: DataTransferItem): "si" | "quizas" | false => (/^image\//.test(i.type) ? "si" : i.type ? false : "quizas");
    if (abierta()) return it.some((i) => tipo(i)) ? "si" : false;
    return it.length === 1 ? tipo(it[0]!) : it.every((i) => tipo(i) === "si") ? "si" : false;
  }
  return [...(dt?.types ?? [])].includes("Files") ? "quizas" : false;
};

let sobre = 0;
function soltando(si: boolean): void {
  clearTimeout(sobre);
  html.classList.toggle("logo-soltando", si && !abierta());
  if (abierta()) void pedirVentana().then((m) => m.soltando(si), () => undefined);
  if (si) sobre = window.setTimeout(() => soltando(false), 450);
}
/** Si la ventana no baja, el cuadro Tu logo dice Reintentar y la imagen queda para ese toque (`logo-ficha.ts`). */
const traer = (f: File): void => traerImagen(f);

export function iniciarSoltar(): void {
  addEventListener("dragenter", (e) => {
    if (traeImagen(e.dataTransfer) !== "si" || !sePuede()) return;
    // Se pide la ventana ya: cuando la imagen caiga, se abre al instante.
    void pedirVentana().catch(() => undefined);
    soltando(true);
  }, true);
  addEventListener("dragover", (e) => {
    const trae = traeImagen(e.dataTransfer);
    if (!trae || !sePuede()) return;
    e.preventDefault();
    if (trae === "si") soltando(true);
  }, true);
  addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) soltando(false);
  }, true);
  addEventListener("dragend", () => soltando(false), true);
  addEventListener("drop", (e) => {
    soltando(false);
    const f = imagenDe(e.dataTransfer);
    if (!f || !sePuede()) return;
    e.preventDefault();
    e.stopPropagation();
    traer(f);
  }, true);
  // Un archivo que nadie toma (soltado afuera de la lista, sobre la espera o el show, o con el sorteo en marcha): el
  // navegador lo abriría y saldría del sorteo. Se queda en la página, y el puntero dice antes de soltar que ahí no va. Corre
  // después de las zonas que sí lo aceptan y de Tu logo: lo que ya tomaron no se toca.
  addEventListener("dragover", (e) => {
    if (e.defaultPrevented || !e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "none";
  });
  addEventListener("drop", (e) => {
    if (!e.defaultPrevented && e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
  addEventListener("paste", (e) => {
    if (e.defaultPrevented || !sePuede()) return;
    // Pegar en la lista de nombres o en otro campo es para ese campo: una captura pegada ahí no abre Tu logo.
    if (!abierta() && e.target instanceof Element && e.target.closest("textarea, input, [contenteditable]:not([contenteditable='false'])")) return;
    const d = e.clipboardData, f = imagenDe(d);
    if (!f || !d) return;
    // Vale también con una sola línea de texto (un pie de foto, un enlace): con la ventana cerrada, el texto gana.
    const texto = (d.getData("text/plain") + d.getData("text/html").replace(/<[^>]*>/g, "")).trim();
    if (texto && !abierta()) return;
    e.preventDefault();
    traer(f);
  });
}
