import { checkButton } from "./element";
import type { More } from "./more";

/** La huella del otro archivo. La pone el armado (`vite.config.ts`). */
declare const MORE_VERSION: string;

/**
 * El archivo que se pone en la página. Lo demás se busca a su lado, y recién cuando alguien toca. Se pide con su huella: así un botón
 * nuevo nunca usa el otro archivo viejo que quedó guardado en el navegador. Si no bajó, la vez siguiente se pide con otra dirección: hay
 * navegadores que se acuerdan de que un archivo falló y no lo vuelven a pedir.
 */
const bring = (failures: number): Promise<More> => import(/* @vite-ignore */ new URL(`tinkazo-check-more.js?${MORE_VERSION}${failures ? `-${failures}` : ""}`, import.meta.url).href) as Promise<More>;

// Puesto dos veces en la misma página, la segunda no hace nada.
if (!customElements.get("tinkazo-check")) customElements.define("tinkazo-check", checkButton(bring));
