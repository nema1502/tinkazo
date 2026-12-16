import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * wheel.ts cannot be imported under Node (it pulls Pixi), so the camera rule is
 * pinned on its source: the shake is reserved for the single moment the real
 * winner is confirmed, and every camera effect goes through the schedule.
 */
const src = readFileSync(new URL("./wheel.ts", import.meta.url), "utf8");

describe("wheel camera guard", () => {
  it("has exactly one cam.shake call site, inside the beat helper", () => {
    const shakes = src.match(/\.shake\(/g) ?? [];
    expect(shakes).toHaveLength(1);
  });

  it("fires the crown beat from the crown, the only place the shake is reached", () => {
    expect(src).toContain('camBeat("crown")');
  });

  it("does not shake from the false stop or the lock directly", () => {
    // Those moments only go through camBeat, which never shakes for them.
    expect(src).not.toMatch(/cam\.shake\(\s*10/);
    expect(src).not.toMatch(/cam\.shake\(\s*9/);
    expect(src).not.toMatch(/cam\.shake\(\s*2\s*\*/);
  });
});

/**
 * Issue 424: con varios premios en un solo show la ruleta gira una vez por premio, y lo grande sale una sola vez, al
 * final. Estas guardas leen el código: lo que no se puede probar sin la placa de video, se fija en el texto.
 */
describe("la ruleta que gira una vez por premio", () => {
  const sinComentarios = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  /** El cuerpo de una función de wheel.ts, hasta su cierre con la sangría de dos espacios. */
  const cuerpo = (nombre: string): string => new RegExp(`function ${nombre}\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n  \\}`).exec(sinComentarios)?.[1] ?? "";

  it("la sacudida, la corona y la fanfarria salen una sola vez, desde crowned", () => {
    expect(sinComentarios.match(/camBeat\("crown"\)/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toContain('camBeat("crown")');
    expect(sinComentarios.match(/cWin\(/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toMatch(/cWin\([^;]*\), 1\);/);
    expect(sinComentarios.match(/fanfare\(\)/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toContain("fanfare()");
    expect(sinComentarios.match(/cam\.golpe\(/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toContain("cam.golpe(");
  });

  it("el respiro de la música va solo en la puerta de la corona: la del show de un premio y la del último giro", () => {
    const respiros = sinComentarios.split(/\r?\n/).filter((l) => l.includes("S.breath("));
    expect(respiros).toHaveLength(2);
    expect(respiros.some((l) => /if \(giros === 1\) S\.breath\(tAll, T_CROWN\);/.test(l))).toBe(true);
    expect(respiros.some((l) => /if \(giros > 1 && V\.k === giros - 1\) S\.breath\(hl, ti\.fin, f\);/.test(l))).toBe(true);
  });

  it("el largo del juego es el de un premio: el primer giro dura lo mismo con uno o con tres", () => {
    expect(sinComentarios.match(/setGameLength\(/g)).toHaveLength(1);
    expect(sinComentarios).toContain("setGameLength(T_CROWN, WINNER_HOLD);");
  });

  it("sin Math.random: el azar de cada giro sale de la ronda", () => {
    expect(sinComentarios).not.toContain("Math.random");
  });

  it("las marcas no llevan la tensión de la corona: la música no se queda en el remate", () => {
    const marcas = [...sinComentarios.matchAll(/cWheelPremio\([^;]*?\),\s*([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(marcas.length).toBeGreaterThan(0);
    for (const t of marcas) expect(t).toBeLessThan(0.99);
    // Y los anuncios del premio que sigue tampoco.
    expect(sinComentarios).toMatch(/cSapNext\(k, winners\.length\), k === 2 \? 0\.6 : 0\.7\)/);
  });

  it("el 3D sigue leyendo las mismas líneas del 2D", () => {
    expect(src).toContain("wheel.rotation = rot;");
    expect(src).toContain("ganan: tAll >= T_CROWN ? gananJ : null");
  });

  it("antes de cada marca nada visible depende de quién gana los premios que siguen", () => {
    // `numeroDe` trae a todos los ganadores desde el arranque. Lo que se dibuja con él (medallas, insignias) nace
    // escondido, y el lugar para la medalla se hace recién cuando sale: si no, una fila más angosta delata.
    const fila = sinComentarios.split(/\r?\n/).find((l) => /const maxW = colW - \(36 \* k/.test(l)) ?? "";
    expect(fila).not.toBe("");
    expect(fila).not.toMatch(/numero|hgt \* 0\.75/);
    expect(sinComentarios).toMatch(/fila\.nm\.scale\.set\(Math\.min\(1, \(gano \? fila\.maxWm : fila\.maxW\) \/ fila\.ancho\)\)/);
    expect(sinComentarios).toMatch(/panelRows\.push\(\{[^}]*maxW, maxWm: m \? maxW - rh \* 0\.8 : maxW/);
    expect(cuerpo("setPanel")).toContain("nombreEnCaja(formas[idx] as Formas, nivelPanel, pr.maxW, mide, piso)");
    expect(cuerpo("setPanel")).not.toContain("maxWm");
    expect(cuerpo("medallasDelPanel")).toMatch(/\(ve \? pr\.maxWm : pr\.maxW\)/);
    // Y el renglón apagado queda como con un premio hasta la primera medalla.
    expect(cuerpo("mediaLuz")).toMatch(/const opaco = conMarcas && \(anteriores\.length > 0 \|\| vueltas\.some\(\(W\) => W\.didMarca\)\);/);
    for (const linea of sinComentarios.split(/\r?\n/).filter((l) => /numeroDe\.get\(/.test(l))) {
      expect(linea).not.toMatch(/scale|maxW|width|position/);
    }
  });

  it("el relator nombra con las reglas de wheel-beats.ts, las mismas que mide la prueba de delatores del plan", () => {
    const decir = cuerpo("sayIfDue");
    expect(decir).toContain("const alEntrar = nombraAlEntrar(ti);");
    expect(decir.match(/sePuedeNombrar\(ti, hl, w\)/g)).toHaveLength(2);
    // Ni el 0,6 ni el 2,5 escritos a mano: si cambian, cambian para los dos.
    expect(decir).not.toMatch(/creep \+ 0\.6|w < 2\.5/);
  });

  it("encadena solo donde la sala también encadena: el celular sin la marca gira una vez", () => {
    expect(sinComentarios).toContain("const giros = hayCadenaEnElShow() ? girosDeLaRuleta(winners.length, n, enStand()) : 1;");
  });

  it("los sonidos de después se cancelan al cerrar el estadio", () => {
    expect(sinComentarios).not.toMatch(/(^|[^.\w])setTimeout\(\(\) =>/m);
    expect(sinComentarios).toContain("S.onCleanup(() => pendientes.forEach((x) => clearTimeout(x)));");
  });

  it("la parada falsa se destraba a la hora del plan, no a una supuesta fija", () => {
    // Con quien ya ganó, el plan acorta la parada si lo que se ve desde el señuelo lo pide (`paradaParaLaVista` en
    // wheel-motion.ts): el latido y la línea de que se movió van con `destraba`, y la línea nunca sale encima de la de la
    // parada. Las esperas del relator son las mismas que usa la parada más corta (`LINEA_TRAS_UN_NOMBRE` y
    // `lineaTrasElAmague`, de wheel-beats.ts), no números escritos a mano.
    expect(sinComentarios).not.toMatch(/ti\.hold \+ ti\.falsa/);
    expect(sinComentarios.match(/V\.plan\.mov\.destraba/g)).toHaveLength(3);
    expect(sinComentarios).toContain("hl < V.plan.mov.destraba - 0.15");
    expect(sinComentarios).toContain("if (V.plan.falsa && V.saidPeg && hl >= sueltaDesde && !V.saidLast)");
    expect(sinComentarios).toContain("Math.max(V.plan.mov.destraba, V.ultimaLinea + lineaTrasElAmague(ti))");
    expect(sinComentarios).toContain("hl >= V.ultimaLinea + LINEA_TRAS_UN_NOMBRE");
    expect(sinComentarios).not.toMatch(/ultimaLinea \+ 0\.[45]/);
  });
});

/**
 * Issue 507: en la corona, la cámara llega a la rueda entera en un segundo real y desde ahí la protege entera, con sus
 * medallas. Las cuentas están en `wheel-corona.ts` (con sus pruebas); estas guardas cuidan que `wheel.ts` las use.
 */
describe("la corona llega a la rueda entera en un segundo real", () => {
  const sinComentarios = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const cuerpo = (nombre: string): string => new RegExp(`function ${nombre}\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n  \\}`).exec(sinComentarios)?.[1] ?? "";

  it("el golpe de la corona se sostiene y vuelve en segundos reales, no en la hora del juego", () => {
    const corona = cuerpo("crowned");
    expect(corona).toContain("const golpe = golpeDeLaCorona(f || paceFactor());");
    expect(corona).toContain("const t0 = cam.golpe(amt, golpe.sosten, golpe.vuelta);");
    expect(corona).toContain("const amt = G.alto ? 0.55 : 0.3;");
    // La cámara sabe cuánto acerca el golpe en el cuadro que viene con lo mismo que se le pidió.
    expect(corona).toContain("golpeCorona = { t0, amt, hold: golpe.sosten, vuelta: golpe.vuelta };");
    expect(sinComentarios).not.toMatch(/cam\.golpe\([^)]*0\.6, 1\.1\)/);
  });

  it("en el cuadro del cartel la guardia del gajo es la de siempre: la franja del relator, no su techo de verdad", () => {
    expect(cuerpo("crowned")).toContain("coronaEn = tAll;");
    expect(cuerpo("crowned")).toContain("cam.proteger(gajoDeLaFlecha(G.R), zonaDelGajo());");
    expect(sinComentarios).toMatch(/const zonaDelGajo = \(\): Zona => \{\s*const u = G\.u;\s*return \{ x0: 8 \* u, y0: S\.placaBajo\(winners\.length\) \+ 12 \* u, x1: S\.sw\(\) - 8 \* u, y1: S\.sh\(\) - S\.bottom\(\) - 10 \* u \};/);
  });

  it("la toma es la rueda entera con su sombra, y la cámara llega con el ritmo de la corona, frenado desde el cuadro siguiente", () => {
    const dirige = cuerpo("direct");
    expect(dirige).toContain("const real = (tAll - tCorona) * fr;");
    expect(dirige).toContain("tomaDeLaCorona({ ...G, sw: S.sw(), sh: S.sh() }, cajaDeLaRueda(R, u, true, conMarcas), zona, G.alto ? 0.96 : 0.84)");
    expect(dirige).toContain("let ritmoCam = ritmoDeLaCorona(real, fr);");
    expect(dirige).toContain("if (tAll > coronaEn) ritmoCam = ritmoSinSaltos(ritmoCam, cam.zoom, c.z, escala, golpeCorona ? zoomDeEmocion(cam.tiempo + dt, null, golpeCorona) : 0, dt, fr);");
    expect(dirige).toContain("const escala = S.scene.scale.x;");
    expect(dirige).toContain("cam.lookAt(c.x, c.y, c.z, ritmoCam);");
    expect(sinComentarios).toContain("direct(dt);");
  });

  it("hasta que llega, el gajo en su zona y debajo del cartel que rebota; desde que llega, la rueda entera con sus medallas", () => {
    const dirige = cuerpo("direct");
    expect(dirige).toContain("const cartel = S.cartelBajo();");
    expect(dirige).toContain("const borde = cartelQueViene(cartelAntes, cartel, 8 * u);");
    expect(dirige).toContain("cartelAntes = cartel;");
    expect(dirige).toContain("if (real >= LLEGA_S) cam.proteger(cajaDeLaRueda(R, u, false, conMarcas), zona);");
    expect(dirige).toContain("cam.proteger(gajoDeLaFlecha(R), { ...gajo, y0: Math.max(gajo.y0, techoDelRebote(borde, escala, R, 2 * u)) });");
  });

  it("la zona de la rueda entera termina encima de la caja del relator de verdad, que con tres nombres crece hacia arriba", () => {
    expect(sinComentarios).toContain('const relator = document.getElementById("commentary");');
    expect(sinComentarios).toMatch(/const techo = relator\?\.textContent \? relator\.offsetTop - 4 : Infinity;/);
    expect(sinComentarios).toMatch(/return \{ \.\.\.zonaDelGajo\(\), y1: Math\.min\(S\.sh\(\) - S\.bottom\(\) - 10 \* G\.u, techo\) \};/);
  });

  it("las medallas se dibujan con el radio y en el lugar que cuenta la caja de la corona", () => {
    expect(sinComentarios).toContain("const radio = radioDeMedalla(R, u);");
    expect(sinComentarios).toContain("m.position.set(Math.cos(mid) * R * MEDALLA_EN, Math.sin(mid) * R * MEDALLA_EN);");
    expect(sinComentarios).not.toMatch(/Math\.max\(R \* 0\.07, 11 \* u, 9\)/);
    // El borde de la medalla: el que cuenta `cajaDeLaRueda`.
    expect(sinComentarios).toContain("const borde = Math.max(1.5, r * 0.14);");
  });

  it("la banda del gajo que cuida el rebote es la que mira el auditor de emoción", () => {
    expect(sinComentarios).toContain("const a = cam.toScreen(0, -G.R * BANDA_DEL_GAJO, sw, sh), b = cam.toScreen(0, -G.R * 0.4, sw, sh);");
  });
});
