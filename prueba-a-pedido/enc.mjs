// Enciende Bolillas en una copia que se tira: pone las fotos y la batería que falten, y corre el encendedor de verdad.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { encender } from "../scripts/lib/nuevo-juego.mjs";
for (const f of ["", "-light"].flatMap((s) => [`X${s}`, `selector/X${s}`, `portada/X${s}`, `portada/X-360${s}`])) {
  const [a, b] = ["guajojo", "bolillas"].map((j) => `public/juegos/${f.replace("X", j)}.webp`);
  if (!existsSync(b)) copyFileSync(a, b);
}
mkdirSync("docs/capturas/auditorias", { recursive: true });
if (!existsSync("docs/capturas/auditorias/bolillas.json")) writeFileSync("docs/capturas/auditorias/bolillas.json", '{"objetivo": "bolillas"}');
console.log(encender({ id: "bolillas" }).siguientes.join("\n"));
