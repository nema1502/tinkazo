import "./pagina";
import "./version-nueva";
import { texto, textos } from "./idioma";
import { nocheALaVista, textosConLaNoche } from "./noche-bandera";

// El campo para pegar el enlace de un sorteo, que está solo en la cara nueva (`src/sitio/paginas/puertas.ts`). Su tecla nace apagada: si
// esto no baja queda así, y el aviso de la página ofrece recargar.
const pegar = document.getElementById("comprobar") as HTMLFormElement | null;
if (pegar) void import("./pegar-comprobante").then((m) => m.engancharPegar(pegar));

/**
 * La página Sorteo verificable: la página de lectura de siempre (`pagina.ts`) y lo que promete la noche completa a la vista
 * (`noche-bandera.ts`) en Qué no promete, que llega con `import()` (`noche-textos.ts`). Apagada con `?noche=0`, la página es la de
 * antes y no baja nada de la noche.
 *
 * Vive aparte de `pagina.ts` a propósito: ese archivo lo carga también la página del celular de quien se anota, que tiene
 * tope de peso.
 */
export const listo: Promise<void> = nocheALaVista()
  ? import("./noche-textos").then(({ sumarTextosDeLaNoche }) => {
      sumarTextosDeLaNoche(textos);
      textosConLaNoche(document, new Map([["verifN1", "verifN1Noche"]]), texto);
    })
  : Promise.resolve();
