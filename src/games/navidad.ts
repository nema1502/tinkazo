type Lienzo = CanvasRenderingContext2D;

/**
 * Las luces de colores: las del aro de la ruleta y las de las guirnaldas. En el aro el amarillo cae siempre debajo de un
 * adorno (`foquitoTapado`), así que ahí solo se ve amarillo cuando hay quien gana.
 */
const LUCES = [0xffc629, 0xff8fc4, 0xfff6e9, 0xb79bff] as const;
export const colorDeLuz = (i: number): number => LUCES[i % LUCES.length] as number;

/** Cada cuatro foquitos del aro hay un adorno encima: esos no se dibujan, para que ninguno asome por el borde de una hoja. */
export const foquitoTapado = (i: number): boolean => i % 4 === 0;

/**
 * El gorro de la llama del cubo, en la misma cuadrícula que la llama (cajas de x, y, ancho y alto). Deja libre la oreja de
 * adelante. Con él la llama baja `BAJA_CON_GORRO` para seguir en el medio del cubo.
 */
export const BAJA_CON_GORRO = 2;
export const GORRO_DEL_CUBO: readonly { color: number; cajas: readonly [number, number, number, number][] }[] = [
  { color: 0x17c3b2, cajas: [[13.5, -4.2, 5.5, 2.8], [11.6, -6.2, 5, 2]] },
  { color: 0xffc629, cajas: [[13, -1.6, 7, 2.1], [9.2, -5.6, 2.6, 2.6]] },
];

export function estrella(r: number): [number, number][] {
  return Array.from({ length: 10 }, (_, i) => {
    const a = i * Math.PI / 5;
    const d = i % 2 ? r * 0.48 : r;
    return [Math.sin(a) * d, -Math.cos(a) * d];
  });
}

export function adornosDelAro() {
  return Array.from({ length: 16 }, (_, i) => {
    const giro = i * Math.PI / 8;
    const tipo = i % 4 === 2 ? "estrella" : "rama";
    return { tipo, giro, x: Math.sin(giro) * 0.94, y: -Math.cos(giro) * 0.94, radio: 0.056 };
  });
}

function pintarEstrella(c: Lienzo, radio: number): void {
  c.beginPath();
  for (const [x, y] of estrella(radio)) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = "#ffc629";
  c.fill();
  c.stroke();
}

function rama(c: Lienzo): void {
  for (const lado of [-1, 1]) {
    c.beginPath();
    c.moveTo(14, 0);
    c.quadraticCurveTo(-2, -2 * lado, -17, 12 * lado);
    c.quadraticCurveTo(3, 20 * lado, 14, 0);
    c.fillStyle = lado < 0 ? "#17c3b2" : "#0b9389";
    c.fill();
    c.stroke();
  }
  c.beginPath();
  c.arc(14, 0, 6, 0, 2 * Math.PI);
  c.fillStyle = "#ff429c";
  c.fill();
  c.stroke();
}

export function coronaDeRamas(c: Lienzo): void {
  const r = c.canvas.width / 2;
  c.translate(r, r);
  c.scale(r, r);
  c.strokeStyle = "#075f56";
  c.lineWidth = 0.106;
  c.beginPath();
  c.arc(0, 0, 0.94, 0, 2 * Math.PI);
  c.stroke();
  c.strokeStyle = "#191919";
  c.lineJoin = "round";
  for (const p of adornosDelAro()) {
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.giro);
    c.scale(p.radio / 22, p.radio / 22);
    c.lineWidth = 2.7;
    if (p.tipo === "estrella") pintarEstrella(c, 20);
    else rama(c);
    c.restore();
  }
}

/** Un tramo de guirnalda: el cordón que cuelga, dos ramas, una estrella al medio y cuatro luces. Empalma con el que sigue. */
export function guirnalda(c: Lienzo): void {
  c.scale(c.canvas.width / 200, c.canvas.height / 80);
  c.lineWidth = 3;
  c.lineJoin = "round";
  c.strokeStyle = "#191919";
  c.beginPath();
  c.moveTo(0, 3);
  c.quadraticCurveTo(100, 97, 200, 3);
  c.stroke();
  [0.08, 0.34, 0.66, 0.92].forEach((t, i) => {
    c.beginPath();
    c.arc(200 * t, 9 + 188 * t * (1 - t), 6.5, 0, 2 * Math.PI);
    c.fillStyle = "#" + colorDeLuz(i).toString(16).padStart(6, "0");
    c.fill();
    c.stroke();
  });
  for (const lado of [-1, 1]) {
    c.save();
    c.translate(100 - lado * 60, 32);
    c.scale(lado, 1);
    c.rotate(0.45);
    rama(c);
    c.restore();
  }
  c.translate(100, 50);
  pintarEstrella(c, 18);
}
