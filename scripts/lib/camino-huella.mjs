/** Las huellas del cerro del camino: la de su maqueta con su luz, y la de su imagen. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { huellaDelLugar } from "./lugares-huella.mjs";

export const IMAGEN = new URL("../../public/lugares/camino.webp", import.meta.url);
export const huellaDelCamino = (maqueta, luz) => huellaDelLugar({ luz, lejos: () => maqueta, medio: () => maqueta }, {});
export const huellaDeLaImagen = () => createHash("sha256").update(readFileSync(IMAGEN)).digest("hex").slice(0, 6);
