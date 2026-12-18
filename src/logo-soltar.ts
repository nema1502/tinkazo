import { pedirVentana } from "./ui/logo-ficha";

/**
 * Soltar o pegar una imagen en cualquier parte de la página del sorteo abre la ventana Tu logo con esa imagen. Un texto o
 * un CSV siguen siendo la lista. Lo registra solo `main.ts`: armar una campaña es otra página, y una imagen pegada ahí no
 * abre el logo de la comunidad.
 *
 * Soltar va en la captura, antes que la zona de la lista: una imagen no le llega (antes la leía como CSV). Mientras se
 * arrastra, el cuadro Tu logo y el borde de la página se marcan en magenta, sin texto, y se apaga solo si la imagen sale
 * de la página o deja de moverse. Pegar: si el portapapeles trae texto, la lista manda (Excel, Sheets y Word ponen una
 * imagen de las celdas junto con el texto), salvo con la ventana abierta, donde vale la imagen.
 */

const html = document.documentElement;
const esImagen = (f: File): boolean => /^image\//.test(f.type) || /\.(svg|heic|heif|avif|webp)$/i.test(f.name);
/** La ventana marca la página mientras está abierta: así se sabe sin bajarla. */
const abierta = (): boolean => html.classList.contains("lv-abierta");

/** Si ahora se puede poner un logo: el cuadro Tu logo está en la página y ninguna pantalla en grande está delante. */
function sePuede(): boolean {
  if (abierta()) return true;
  const b = document.getElementById("logo-poner");
  if (!b || document.querySelector(".espera, .sala") || document.getElementById("stadium")?.style.display === "block") return false;
  for (let n: HTMLElement | null = b; n && n !== document.body; n = n.parentElement) if (n.hidden || getComputedStyle(n).display === "none") return false;
  return true;
}
const imagenDe = (d: DataTransfer | null): File | null => {
  const L = [...(d?.files ?? [])];
  return L.find(esImagen) ?? (abierta() ? (L[0] ?? null) : null);
};
/** ¿Lo que viene arrastrado es una imagen? Chrome lo dice antes de soltar. Donde no se sabe, se supone que sí. */
const traeImagen = (dt: DataTransfer | null): boolean => {
  const it = [...(dt?.items ?? [])].filter((i) => i.kind === "file");
  if (it.length) return it.some((i) => /^image\//.test(i.type) || (!i.type && abierta()));
  return [...(dt?.types ?? [])].includes("Files");
};

let sobre = 0;
function soltando(si: boolean): void {
  clearTimeout(sobre);
  html.classList.toggle("logo-soltando", si && !abierta());
  if (abierta()) void pedirVentana().then((m) => m.soltando(si));
  if (si) sobre = window.setTimeout(() => soltando(false), 450);
}
function traer(f: File): void {
  void pedirVentana().then((m) => m.traer(f));
}

export function iniciarSoltar(): void {
  addEventListener("dragenter", (e) => {
    if (!traeImagen(e.dataTransfer) || !sePuede()) return;
    // Se pide la ventana ya: cuando la imagen caiga, se abre al instante.
    void pedirVentana().catch(() => undefined);
    soltando(true);
  }, true);
  addEventListener("dragover", (e) => {
    if (!traeImagen(e.dataTransfer) || !sePuede()) return;
    e.preventDefault();
    soltando(true);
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
  addEventListener("paste", (e) => {
    if (e.defaultPrevented || !sePuede()) return;
    const d = e.clipboardData, f = imagenDe(d);
    if (!f || !d) return;
    // Vale también con una sola línea de texto (un pie de foto, un enlace): con la ventana cerrada, el texto gana.
    const texto = (d.getData("text/plain") + d.getData("text/html").replace(/<[^>]*>/g, "")).trim();
    if (texto && !abierta()) return;
    e.preventDefault();
    traer(f);
  });
}
