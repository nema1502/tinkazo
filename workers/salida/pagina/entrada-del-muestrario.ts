/** Una página que muestra cualquier pantalla con datos de ejemplo, para sacarles fotos. La arma solo `prueba-local/muestrario.mjs`. */
import type { Camino } from "./camino";
import { lugarDePrueba, LUGAR_DE_VERDAD } from "./lugares";
import { montar, type Pantalla } from "./pantalla";
import type { Idioma } from "./textos";
import { TODAS } from "./todas-las-pantallas";

const raiz = document.getElementById("pagina");
let puesta: Pantalla | null = null;

Object.assign(window, {
  pantallas: Object.keys(TODAS),
  mostrar(nombre: string, idioma: Idioma, dePrueba: boolean): void {
    const e = TODAS[nombre];
    if (!raiz || !e) return;
    puesta?.irse();
    const nada = (): void => undefined, camino = new Proxy({ estado: e } as unknown as Camino, { get: (o, k) => (k === "estado" ? o.estado : nada) });
    puesta = montar({ raiz, lugar: dePrueba ? lugarDePrueba("", "http://localhost") : LUGAR_DE_VERDAD, camino, idioma, aparato: { compartir: null, copiar: () => Promise.resolve(), loCopiado: () => Promise.resolve(""), tieneElFoco: () => true } });
    puesta.pintar(e);
    // La salida de la huella aparece a los segundos: en la foto va a la vista.
    for (const b of raiz.querySelectorAll<HTMLElement>("main button[hidden]")) b.hidden = false;
  },
});
