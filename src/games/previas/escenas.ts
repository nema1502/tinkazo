import { THEMES } from "../themes";
import type { ControlPrevia } from "../../ui/vistas-previas";

/**
 * Escenas pequeñas del selector, sin estadio, sonido ni datos del sorteo.
 * Son demostraciones dibujadas cuadro a cuadro, no capturas desplazadas: cada una muestra la acción de su juego.
 * La carrera reutiliza el dibujo de la llama del motor 2D. Las demás reducen su escena a la mecánica visible
 * (la argolla, los trompos, la ronda, los papelitos, las cabinas, las comparsas, el monte y las flores).
 * No simulan un sorteo real ni anuncian un resultado. El panel corta a los ocho segundos y devuelve la captura.
 */
type Context = CanvasRenderingContext2D;
type Scene = (c: Context, seconds: number, ink: string) => void;
const TAU = Math.PI * 2;
const COLORS = ["#8759d6", "#ef769c", "#26a89d", "#f4b544", "#df7948", "#72a2da"];
const color = (i: number): string => COLORS[i % COLORS.length]!;
const clamp = (n: number): number => Math.max(0, Math.min(1, n));

function oval(c: Context, x: number, y: number, rx: number, ry: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}
function line(c: Context, x: number, y: number, xx: number, yy: number, ink: string, width = 2): void {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(xx, yy);
  c.stroke();
}
function person(c: Context, x: number, y: number, i: number, step = 0): void {
  line(c, x - 3, y - 6, x - 5 - step, y + 3, "#483c38", 3);
  line(c, x + 3, y - 6, x + 5 + step, y + 3, "#483c38", 3);
  oval(c, x, y - 13, 9, 11, color(i));
  oval(c, x, y - 28, 7, 7, "#f4d7aa");
  oval(c, x - 2, y - 29, 1, 1, "#191919");
  oval(c, x + 2, y - 29, 1, 1, "#191919");
}

const scenes: Record<string, Scene> = {
  race(c, t, ink) {
    // Tres carriles, avance hacia la meta y patas del propio dibujo de la carrera.
    c.fillStyle = "#8e9b87";
    c.beginPath(); c.moveTo(0, 65); c.lineTo(65, 20); c.lineTo(115, 65);
    c.lineTo(185, 12); c.lineTo(260, 65); c.lineTo(320, 28); c.lineTo(320, 85); c.lineTo(0, 85); c.fill();
    for (let i = 0; i < 3; i++) {
      const y = 87 + i * 32;
      line(c, 15, y + 17, 305, y + 17, ink, 1);
      const x = 32 + Math.min(219, t * (24 + i * 2) + Math.sin(t * 2 + i) * 7);
      THEMES.andes.drawRunner(c, x, y, 0.65, color(i), t * 9 + i);
    }
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? "#ffffff" : "#191919";
      c.fillRect(292, 65 + i * 8, 8, 8);
    }
  },
  sapo(c, t, ink) {
    // La mesa con sus agujeros y la argolla que vuela, roza y entra.
    c.fillStyle = "#aa7044"; c.fillRect(55, 75, 210, 80);
    line(c, 65, 155, 65, 175, ink, 7); line(c, 255, 155, 255, 175, ink, 7);
    for (let i = 0; i < 6; i++) oval(c, 90 + (i % 3) * 70, 99 + Math.floor(i / 3) * 35, 15, 8, "#32291f");
    oval(c, 160, 73, 23, 17, "#429b76");
    oval(c, 149, 61, 5, 6, "#e9eaa0"); oval(c, 171, 61, 5, 6, "#e9eaa0");
    oval(c, 160, 78, 12, 6, "#182e25");
    const p = (t % 2.4) / 2.4;
    c.strokeStyle = "#ffdc6a"; c.lineWidth = 4;
    c.beginPath(); c.ellipse(35 + 195 * p, 159 - 60 * p - 90 * Math.sin(p * Math.PI), 11 * (1 - p * 0.35), 5, p * 4, 0, TAU); c.stroke();
  },
  trompo(c, t, ink) {
    oval(c, 160, 118, 125, 35, "#bb976d");
    for (let i = 0; i < 4; i++) {
      const a = t * (1.8 + i * 0.15) + i * TAU / 4;
      const x = 160 + Math.cos(a) * (70 - t * 3), y = 104 + Math.sin(a) * 22;
      c.save(); c.translate(x, y); c.rotate(Math.sin(t * 5 + i) * 0.15);
      c.fillStyle = color(i); c.beginPath(); c.moveTo(-17, 0); c.lineTo(0, 30); c.lineTo(17, 0); c.closePath(); c.fill();
      oval(c, 0, 0, 17, 7, color(i));
      line(c, Math.sin(t * 14 + i) * 12, -4, 0, 24, ink, 2);
      line(c, 0, -10, 0, -4, ink, 3); c.restore();
    }
  },
  chovena(c, t, ink) {
    // La ronda baila y, al detenerse, una figura descansa a un lado.
    oval(c, 160, 110, 100, 35, "#85b99c");
    for (let i = 0; i < 6; i++) {
      const a = Math.min(t, 4.5) * 0.65 + i * TAU / 6;
      const resting = i === 4 ? clamp((t - 4.5) * 2) : 0;
      const x = 160 + Math.cos(a) * 90 + resting * 25;
      const y = 110 + Math.sin(a) * 28;
      if (!resting) line(c, x, y - 14, 160 + Math.cos(a + TAU / 6) * 90, 96 + Math.sin(a + TAU / 6) * 28, ink);
      person(c, x, y + resting * 13, i, resting ? 0 : Math.sin(t * 9 + i) * 2);
    }
  },
  pinata(c, t, ink) {
    const x = 160 + Math.sin(t * 2.5) * 15;
    line(c, 160, 0, x, 55, ink);
    // La piñata se abre y suelta papelitos, no una miniatura que oscila entera.
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      c.fillStyle = color(i); c.beginPath(); c.moveTo(x, 75);
      c.lineTo(x + Math.cos(a - 0.3) * 24, 75 + Math.sin(a - 0.3) * 24);
      c.lineTo(x + Math.cos(a) * 44, 75 + Math.sin(a) * 44);
      c.lineTo(x + Math.cos(a + 0.3) * 24, 75 + Math.sin(a + 0.3) * 24); c.fill();
    }
    oval(c, x, 75, 23, 23, "#e66e98");
    for (let i = 0; i < 12; i++) {
      const fall = clamp((t - 1.5 - i * 0.15) / 3);
      if (!fall) continue;
      c.save(); c.translate(x + Math.sin(i * 4) * fall * 100, 85 + fall * 80); c.rotate(t + i);
      c.fillStyle = color(i); c.fillRect(-5, -3, 10, 6); c.restore();
    }
    line(c, 255, 135, x + 20 + Math.sin(t * 3) * 25, 95, "#9d714d", 6);
  },
  wheel(c, t, ink) {
    // Gajos que giran y frenan debajo de un puntero fijo.
    const rotation = 10 * (1 - Math.exp(-t * 0.5));
    for (let i = 0; i < 18; i++) {
      const a = rotation + i * TAU / 18;
      c.fillStyle = color(i); c.beginPath(); c.moveTo(160, 92); c.arc(160, 92, 73, a, a + TAU / 18); c.closePath(); c.fill();
      line(c, 160, 92, 160 + Math.cos(a) * 73, 92 + Math.sin(a) * 73, ink, 1);
    }
    oval(c, 160, 92, 10, 10, "#fff4d8");
    c.fillStyle = ink; c.beginPath(); c.moveTo(150, 9); c.lineTo(170, 9); c.lineTo(160, 34); c.fill();
  },
  teleferico(c, t, ink) {
    c.fillStyle = "#8f9fa0"; c.beginPath(); c.moveTo(0, 180); c.lineTo(85, 79); c.lineTo(145, 155); c.lineTo(242, 65); c.lineTo(320, 180); c.fill();
    line(c, 0, 32, 320, 72, ink, 3);
    for (let i = 0; i < 4; i++) {
      const x = ((i * 87 + t * 15) % 350) - 15, y = 32 + x / 8;
      line(c, x, y, x, y + 21, ink, 3);
      c.fillStyle = color(i); c.fillRect(x - 23, y + 21, 46, 39);
      c.fillStyle = "#dceeed"; c.fillRect(x - 18, y + 26, 36, 17);
      line(c, x, y + 26, x, y + 43, ink);
      oval(c, x, y + 52, 4, 4, "#fff4d8");
    }
  },
  oruro(c, t, ink) {
    // Comparsas que avanzan por la avenida, con máscaras y pasos alternados.
    line(c, 30, 170, 125, 20, ink); line(c, 290, 170, 195, 20, ink);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 3; i++) {
      const y = 75 + row * 35 + Math.sin(t * 2 + row) * 8;
      const x = 160 + (i - 1) * (32 + row * 13);
      person(c, x, y, row, Math.sin(t * 8 + row + i) * 3);
      c.fillStyle = color(row); c.fillRect(x - 10, y - 35, 20, 12);
      line(c, x - 8, y - 35, x - 12, y - 43, "#f4b544", 3);
      line(c, x + 8, y - 35, x + 12, y - 43, "#f4b544", 3);
      oval(c, x - 3, y - 30, 2, 2, "#fff4d8"); oval(c, x + 3, y - 30, 2, 2, "#fff4d8");
    }
  },
  guajojo(c, t) {
    c.fillStyle = "#233d40"; c.fillRect(0, 0, 320, 180);
    for (let i = 0; i < 6; i++) line(c, 22 + i * 55, 0, 12 + i * 55, 180, "#38594c", 12);
    line(c, 235, 55, 235, 145, "#78634b", 14);
    oval(c, 235, 49, 16, 27, "#85735d");
    const watching = t % 4 > 2.5;
    for (const x of [228, 242]) oval(c, x, 42, 5, watching ? 7 : 1.5, "#f8d35c");
    for (let i = 0; i < 4; i++) {
      const walk = Math.floor(t / 4) * 2.5 + Math.min(t % 4, 2.5);
      person(c, 55 + i * 42 + walk * 5, 150 - i * 7, i, watching ? 0 : Math.sin(t * 8 + i) * 3);
    }
  },
  toborochi(c, t, ink) {
    oval(c, 160, 133, 18, 41, "#9b7568");
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i + 0.5) * Math.PI / 7;
      const wind = Math.sin(t * 2) * 6;
      const x = 160 + Math.cos(a) * 101 + wind, y = 112 + Math.sin(a) * 75;
      line(c, 160, 128, x, y, "#9b7568", 4);
      const falling = i % 3 === 0 ? clamp((t - 2.5 - i * 0.2) / 3) : 0;
      const fx = x + falling * 22, fy = y + falling * 92;
      for (let petal = 0; petal < 5; petal++) oval(c, fx + Math.cos(petal * TAU / 5) * 7, fy + Math.sin(petal * TAU / 5) * 7, 6, 6, color(1));
      oval(c, fx, fy, 4, 4, "#ffda77");
    }
    // El colibrí visita las flores que siguen en la copa.
    const x = 150 + Math.sin(t * 1.4) * 70, y = 52 + Math.cos(t * 2) * 10;
    oval(c, x, y, 8, 4, "#26a89d");
    line(c, x + 6, y, x + 18, y - 2, ink, 1);
    oval(c, x - 3, y - 5, 4, 4 + Math.abs(Math.sin(t * 30)) * 6, "#8bcbb9");
  },
};

/** Un único reloj por escena, sin listeners ni recursos externos. Pausar no acumula tiempo fuera de vista. */
export function montar(game: string, canvas: HTMLCanvasElement): ControlPrevia {
  const draw = Object.hasOwn(scenes, game) ? scenes[game] : undefined;
  const c = canvas.getContext("2d");
  if (!draw || !c) throw new Error("Vista previa no disponible");
  let stopped = false;
  let paused = false;
  let frame = 0;
  let previous: number | undefined;
  let seconds = 0;
  const paint = (): void => {
    const theme = document.documentElement.dataset.theme;
    const dark = theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    c.save();
    c.scale(canvas.width / 320, canvas.height / 180);
    c.fillStyle = dark ? "#222b32" : "#fff4df";
    c.fillRect(0, 0, 320, 180);
    draw(c, seconds, dark ? "#f4e8d1" : "#393530");
    c.restore();
  };
  const tick = (now: number): void => {
    if (stopped || paused) return;
    if (previous !== undefined) seconds += Math.min(0.1, Math.max(0, (now - previous) / 1000));
    previous = now;
    paint();
    frame = requestAnimationFrame(tick);
  };
  paint();
  frame = requestAnimationFrame(tick);
  return {
    parar() { stopped = true; cancelAnimationFrame(frame); },
    pausar() { paused = true; previous = undefined; cancelAnimationFrame(frame); },
    reanudar() {
      if (stopped || !paused) return;
      paused = false;
      frame = requestAnimationFrame(tick);
    },
  };
}
