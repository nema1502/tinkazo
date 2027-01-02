/**
 * La llama lanuda que acompaña, en sus cinco poses. Son las imágenes de siempre (`public/llama/`, docs/marca.md) y viajan adentro de la página,
 * que no pide nada de afuera.
 */
import anima from "../../../public/llama/anima.webp?inline";
import espera from "../../../public/llama/espera.webp?inline";
import festeja from "../../../public/llama/festeja.webp?inline";
import preocupa from "../../../public/llama/preocupa.webp?inline";
import saluda from "../../../public/llama/saluda.webp?inline";

/** Saluda al empezar, anima a tocar algo, espera mientras trabaja otro, festeja al terminar y se preocupa si algo no salió. */
export const LLAMAS = { saluda, anima, espera, festeja, preocupa } as const;
export type Pose = keyof typeof LLAMAS;
