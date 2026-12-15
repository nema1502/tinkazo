type Lienzo = CanvasRenderingContext2D;

export function estrella(r: number): [number, number][] {
  return Array.from({ length: 10 }, (_, i) => {
    const a = i * Math.PI / 5;
    const d = i % 2 ? r * 0.48 : r;
    return [Math.sin(a) * d, -Math.cos(a) * d];
  });
}

export function adornosDelAro() {
  return Array.from({ length: 25 }, (_, i) => {
    const giro = (i + 0.5) * 2 * Math.PI / 25;
    const tipo = i % 5 === 2 ? "estrella" : "rama";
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

export function guirnalda(c: Lienzo): void {
  c.scale(c.canvas.width / 200, c.canvas.height / 80);
  c.lineWidth = 3;
  c.lineJoin = "round";
  c.strokeStyle = "#191919";
  c.beginPath();
  c.moveTo(0, 3);
  c.quadraticCurveTo(100, 97, 200, 3);
  c.stroke();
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
