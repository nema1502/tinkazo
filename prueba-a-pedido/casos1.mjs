const J = ["wheel", "1", "sapo", "trompo", "pinata", "guajojo", "toborochi"], c = [];
for (const juego of J) {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    c.push({ juego, w, h, n: 12, motor: "2d", gana: 6 });
    c.push({ juego, w, h, n: 40, motor: "2d", gana: 80 });
    c.push({ juego, w, h, n: 12, motor: "3d", gana: 4 });
  }
}
c.unshift({ juego: "wheel", w: 844, h: 390, n: 12, motor: "2d", gana: 6 }, { juego: "wheel", w: 844, h: 390, n: 24, motor: "2d", gana: 46 }, { juego: "wheel", w: 844, h: 390, n: 8, motor: "3d", gana: 10 }, { juego: "wheel", w: 390, h: 844, n: 24, motor: "2d", gana: 46 });
for (const [w, h] of [[1440, 900], [390, 844], [844, 390]]) c.push({ juego: "trompo", w, h, n: 40, motor: "2d", gana: 296, nw: 3 });
process.env.CASOS = JSON.stringify(c.filter((x) => !process.argv[2] || (process.argv[2] === "carrera" ? "1" : process.argv[2]) === x.juego));
await import(new URL("../.tmp-agente/mirar.mjs", import.meta.url).href);
