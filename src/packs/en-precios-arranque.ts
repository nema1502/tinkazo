/** Lo único de los packs que la página de precios baja al abrir (#486): lo demás baja aparte, y solo si esta pestaña los ve. */
import { packsALaVista } from "./bandera";

if (document.querySelector("[data-packs]") && packsALaVista()) void import("./en-precios").catch(() => undefined);
