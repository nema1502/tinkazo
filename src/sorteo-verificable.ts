import "./pagina";
import "./version-nueva";
import { texto, textos } from "./idioma";
import { nocheALaVista, textosConLaNoche } from "./noche-bandera";

/**
 * La página Sorteo verificable: la página de lectura de siempre (`pagina.ts`) y, con la noche completa a la vista
 * (`?noche=1`, `noche-bandera.ts`), lo que promete la noche en Qué no promete. Sin la bandera, la página es la de siempre y
 * no baja nada de la noche: su texto llega con `import()` solo con la bandera prendida (`noche-textos.ts`).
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
