#!/usr/bin/env node
/**
 * La imagen del cerro del camino de la espera, `public/lugares/camino.webp`, sacada de su maqueta (`src/games/tres/lugares/camino.ts`) con el
 * mismo pintor que los lugares: sin navegador ni placa de video. Es una sola para todas las pantallas. Usa ffmpeg con libwebp.
 *
 *   node scripts/camino-a-imagen.mjs
 *
 * Escribe también `src/games/tres/lugares/camino.json`, con la huella de su maqueta (para la prueba que avisa si cambió y su imagen no) y la
 * de la imagen, que va en su dirección.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import "./lib/importar-ts.mjs";
import { huellaDelCamino, IMAGEN, huellaDeLaImagen } from "./lib/camino-huella.mjs";
import { pintar } from "./lib/pintor-de-maquetas.mjs";

const { camino, LADO, LUZ_DEL_CAMINO } = await import("../src/games/tres/lugares/camino.ts"), K = 6, TOPE = 34 * 1024, BORDES = 8, m = camino();
const { rgba, ancho, alto } = pintar(m, LUZ_DEL_CAMINO, K, { pasadas: 10, rayos: 16, ancho: LADO, alto: LADO, suelta: true });
for (let i = 3; i < rgba.length; i += 4) rgba[i] = Math.round((Math.round((rgba[i] / 255) * BORDES) / BORDES) * 255);
for (let calidad = 86; ; calidad -= 3) {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${ancho}x${alto}`, "-i", "-", "-frames:v", "1", "-c:v", "libwebp", "-quality", String(calidad), "-compression_level", "6", "-preset", "picture", "-f", "webp", "-"], { input: Buffer.from(rgba.buffer), maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
  if (r.stdout.length > TOPE) { if (calidad < 20) throw new Error("no baja del tope"); continue; }
  writeFileSync(IMAGEN, r.stdout);
  console.log(`camino: ${ancho} por ${alto}, ${(r.stdout.length / 1024).toFixed(1)} KB, calidad ${calidad}`);
  break;
}
writeFileSync(new URL("../src/games/tres/lugares/camino.json", import.meta.url), `${JSON.stringify({ maqueta: huellaDelCamino(m, LUZ_DEL_CAMINO), imagen: huellaDeLaImagen() }, null, 2)}\n`);
