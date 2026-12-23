import "./pagina";
import "./version-nueva";
import "./kit-organizador.css";
import { cargaOpcional } from "./carga-opcional";

// The cards and QR are already public, static HTML/SVG: printing never waits for
// canvas, account state, a remote QR service, or a dynamically imported library.
const resetPrint = (): void => { delete document.documentElement.dataset.kitPrint; };
window.addEventListener("afterprint", resetPrint);
const printWith = (mode: string | undefined): void => {
  document.documentElement.dataset.kitPrint = mode;
  try {
    window.print();
  } catch (error) {
    resetPrint();
    throw error;
  }
};
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-kit-print]")) {
  button.addEventListener("click", () => printWith(button.dataset.kitPrint));
}
// Con la cara nueva las tarjetas salen para leerse de lejos, y se suma la hoja de la puerta. Si no baja, se imprime lo de siempre.
if (import.meta.env.VITE_SITIO_NUEVO === "1") void cargaOpcional(import("./kit-de-lejos").then((m) => m.ponerLaHojaDeLaPuerta(printWith)));
