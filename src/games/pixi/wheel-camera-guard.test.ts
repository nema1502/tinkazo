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
 * Con varios premios en un solo show la ruleta gira una vez, con una flecha por premio, y lo grande sale una sola vez, al
 * final. Estas guardas leen el código: lo que no se puede probar sin la placa de video, se fija en el texto.
 */
describe("la ruleta con varios premios en un solo giro", () => {
  const sinComentarios = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  /** El cuerpo de una función de wheel.ts, hasta su cierre con la sangría de dos espacios. */
  const cuerpo = (nombre: string): string => new RegExp(`function ${nombre}\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n  \\}`).exec(sinComentarios)?.[1] ?? "";

  it("la sacudida, la corona y la fanfarria salen una sola vez, desde crowned", () => {
    expect(sinComentarios.match(/camBeat\("crown"\)/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toContain('camBeat("crown")');
    expect(sinComentarios.match(/cWheelWin\(/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toMatch(/cWheelWin\([^;]*\), 1\);/);
    expect(sinComentarios.match(/fanfare\(\)/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toContain("fanfare()");
    expect(sinComentarios.match(/cam\.golpe\(/g)).toHaveLength(1);
    expect(cuerpo("crowned")).toContain("cam.golpe(");
  });

  it("el respiro de la música va una sola vez, en la puerta de la corona", () => {
    const respiros = sinComentarios.split(/\r?\n/).filter((l) => l.includes("S.breath("));
    expect(respiros.map((l) => l.trim())).toEqual(["S.breath(tAll, tCorona);"]);
  });

  it("el largo del juego es el de un premio: el giro dura lo mismo con uno o con diez", () => {
    expect(sinComentarios.match(/setGameLength\(/g)).toHaveLength(1);
    expect(sinComentarios).toContain("setGameLength(T_CROWN, WINNER_HOLD);");
  });

  it("sin Math.random: el azar sale de la ronda, y el viento del principio no gasta el del estadio", () => {
    expect(sinComentarios).not.toContain("Math.random");
    expect(sinComentarios.match(/\bwind\(/g)).toHaveLength(1);
    expect(sinComentarios).toContain("wind(0.9, 0.02, 900, 240, semillaDe(beacon.randomness));");
  });

  it("los tinkazos no llevan la tensión de la corona: la música no se queda en el remate", () => {
    const marcas = [...sinComentarios.matchAll(/cWheelPremio\([^;]*?\),\s*([\d.]+)\);/g)].map((m) => Number(m[1]));
    expect(marcas.length).toBeGreaterThan(0);
    for (const t of marcas) expect(t).toBeLessThan(0.99);
  });

  it("el 3D sigue leyendo las mismas líneas del 2D", () => {
    expect(src).toContain("wheel.rotation = rot;");
    expect(src).toContain("ganan: tAll >= T_CROWN ? gananJ : null");
    // Quién gana le llega recién con la rueda trabada.
    expect(src).toContain("premiados: hl >= ti.lock ? premios : null");
  });

  it("antes de cada tinkazo nada visible depende de quién gana los premios que siguen", () => {
    // `numeroDe` trae a todos los ganadores desde el arranque. Lo que se dibuja con él (medallas, insignias) nace
    // escondido, y el lugar para la medalla se hace recién cuando sale: si no, una fila más angosta delata.
    const fila = sinComentarios.split(/\r?\n/).find((l) => /const maxW = colW - \(36 \* k/.test(l)) ?? "";
    expect(fila).not.toBe("");
    expect(fila).not.toMatch(/numero|hgt \* 0\.75/);
    expect(sinComentarios).toMatch(/fila\.nm\.scale\.set\(Math\.min\(1, \(gano \? fila\.maxWm : fila\.maxW\) \/ fila\.ancho\)\)/);
    expect(sinComentarios).toMatch(/panelRows\.push\(\{[^}]*maxW, maxWm: m \? maxW - rh \* 0\.8 : maxW/);
    expect(cuerpo("setPanel")).toContain("nombreEnCaja(formas[idx] as Formas, nivelPanel, pr.maxW, mide, piso");
    expect(cuerpo("setPanel")).not.toContain("maxWm");
    expect(cuerpo("medallasDelPanel")).toMatch(/\(ve \? pr\.maxWm : pr\.maxW\)/);
    // Y el renglón apagado queda como con un premio hasta la primera medalla.
    expect(cuerpo("mediaLuz")).toMatch(/const opaco = conMarcas && \(anteriores\.length > 0 \|\| premios\.some\(\(x\) => x\.dado\)\);/);
    for (const linea of sinComentarios.split(/\r?\n/).filter((l) => /numeroDe\.get\(/.test(l))) {
      expect(linea).not.toMatch(/scale|maxW|width|position/);
    }
  });

  it("el relator nombra con las reglas de wheel-beats.ts, las mismas que mide la prueba de delatores del plan", () => {
    const decir = cuerpo("sayIfDue");
    expect(decir.match(/sePuedeNombrar\(ti, hl, w\)/g)).toHaveLength(1);
    // Con más de una flecha no se nombra a nadie en el último tramo.
    expect(decir).toContain("if (!varios && !tomadaUnidad(cur)) S.say(T[getLang()].cWheelOn(etiqueta(cur)), 0.55);");
    expect(decir).toContain("V.plan.falsa && !varios ? T[getLang()].cWheelFalse(etiqueta(cur))");
    // Ni el 0,6 ni el 2,5 escritos a mano: si cambian, cambian para los dos.
    expect(decir).not.toMatch(/creep \+ 0\.6|w < 2\.5/);
  });

  it("trabada la rueda, el relator dice una vez que se queda, y nunca si ya hay un premio nombrado o el show se saltó", () => {
    const decir = cuerpo("sayIfDue"), linea = decir.indexOf("if (!varios && hl >= ti.lock && !V.dijoQueParo)");
    expect(linea).toBeGreaterThan(decir.indexOf("cWheelMoved"));
    expect(decir.slice(linea)).toMatch(/V\.dijoQueParo = true;\s*if \(!\(V\.plan\.falsa && V\.plan\.mov\.seQueda && V\.saidLast\)\) S\.say\(t\("cWheelStays"\), 0\.96\);/);
    expect(sinComentarios).toContain("V.didLock = V.saidPeg = V.saidLast = V.dijoQueParo = true;");
  });

  it("en el 3D entra con la toma de toda la gente, y los nombres le dejan su lugar a cada medalla que se ve", () => {
    expect(sinComentarios).toContain("if (v3) cam.cut(restView().x, restView().y, ENTRA_EN);");
    expect(sinComentarios).toContain("if (v3) cam.lookAt(rest.x, rest.y, ENTRA_EN + (1 - ENTRA_EN) * p, 3);");
    expect(sinComentarios).toContain("...medallasVisibles().map(");
    // Los nombres de la baranda se miden con la cámara derecha: en la entrada gira, y salían partidos.
    expect(sinComentarios).toContain("tAll >= T_WIND && !nombresAbajo.length && !sinNombresAbajo) armarNombresAbajo(gente);");
  });

  it("da todos los premios juntos solo donde la sala también: el celular que los ve de a uno lleva una flecha", () => {
    expect(sinComentarios).toContain("const flechas = hayCadenaEnElShow() ? flechasDeLaRuleta(winners.length, n, enStand()) : 1;");
  });

  it("en el 3D la plaza se arma antes de que corra el reloj, y si el estadio se cerró mientras tanto no arranca nada", () => {
    // Con la sala a una hora fija la espera tiene tope, así sigue a la par de los celulares.
    const arma = src.indexOf("v3.preparar?.("), espera = src.indexOf("await conTope(armada, topeDelArmado(horarioPedido()), undefined);"), corta = src.indexOf("if (cerrado) return;"), corre = src.indexOf("S.run((dt, now) =>");
    expect(arma).toBeGreaterThan(0);
    expect(espera).toBeGreaterThan(arma);
    expect(corta).toBeGreaterThan(espera);
    expect(corre).toBeGreaterThan(corta);
  });

  it("saltar el show no deja sonando el viento del apagón encima de la fanfarria", () => {
    const salta = /\n  skipFn = \(\): void => \{([\s\S]*?)\n  \};/.exec(sinComentarios)?.[1] ?? "";
    expect(salta.indexOf("didViento = true;")).toBeGreaterThan(0);
    expect(salta.indexOf("didViento = true;")).toBeLessThan(salta.indexOf("crowned();"));
  });

  it("los papelitos de la ciudad que se prende son uno solo: el estadio no suma los suyos", () => {
    expect(sinComentarios).toMatch(/S\.crown\([\s\S]{0,400}sinPapelitos: true/);
    const estadio = readFileSync(new URL("./stage.ts", import.meta.url), "utf8");
    expect(estadio).toMatch(/const n = cuantasTiras\(aj\.papeles, enLaEscena, opciones\);/);
  });

  it("la cuenta de quién vio su nombre mira también los cartelitos del 3D, que viven fuera de la escena", () => {
    const estadio = readFileSync(new URL("./stage.ts", import.meta.url), "utf8"), capa = readFileSync(new URL("./wheel-cartelitos.ts", import.meta.url), "utf8");
    const nombre = /capa\.label = "(\w+)"/.exec(capa)?.[1];
    expect(nombre).toBe("etiquetas");
    expect(estadio).toMatch(new RegExp(`ident\\.mirar\\(\\[[^\\n]*c\\.label === "${nombre}"`));
  });

  it("la caída del 3D se acerca según el tamaño de quien ganó, con el mismo golpe que da la corona", () => {
    expect(cuerpo("caerEnSuCara")).toContain("zoomALaCara(p.alto / z, sh, cerca ? PARTE_DE_QUIEN_GANO.cerca : PARTE_DE_QUIEN_GANO.ancha,");
    expect(cuerpo("crowned")).toContain("v3 ? GOLPE_3D :");
  });

  it("en un Siguiente premio, el cartelito de la luz no nombra a quien ya ganó, y en un celular la rueda le deja lugar a la gente", () => {
    expect(src).toContain("(grupos ? (grupos[k] ?? []) : [k]).filter((i) => !anterioresSet.has(i))");
    expect(src).toContain("...ruedaParada({ w: sw, h: sh, u, arriba: S.top(), abajo: pisoGente() }, publico.length)");
  });

  it("los nombres de la baranda se eligen con la gente al tamaño que queda, no al que tiene mientras la cámara entra", () => {
    expect(src).toMatch(/armarNombresAbajo\(enElCuadro[\s\S]{0,120}z = S\.scene\.scale\.x \|\| 1;[\s\S]{0,400}alto: p\.alto \/ z/);
  });

  it("los nombres de la baranda se cuelgan de la pantalla: con los textos sueltos, en un celular parado no se lee ninguno", () => {
    const arma = cuerpo("armarNombresAbajo");
    expect(arma).toMatch(/const debajo = nombresDebajo;[\s\S]*const tx = S\.text\(texto,[\s\S]*?debajo\.addChild\(tx\);\s+return tx;/);
    // Las dos capas, en ese orden: la placa de quien tiene la luz, encima de los nombres de los demás.
    expect(arma).toContain("S.hud.addChild(nombresDebajo, nombresEncima);");
    expect(arma).toContain("nombresEncima.addChild(resalte);");
    expect(sinComentarios).toContain("const capa = suCaja ? nombresEncima : nombresDebajo;");
  });

  it("los sonidos de después se cancelan al cerrar el estadio", () => {
    expect(sinComentarios).not.toMatch(/(^|[^.\w])setTimeout\(\(\) =>/m);
    expect(sinComentarios).toContain("S.onCleanup(() => pendientes.forEach((x) => clearTimeout(x)));");
  });

  it("la parada falsa se destraba a la hora del plan, no a una supuesta fija", () => {
    // Con quien ya ganó, el plan acorta la parada si lo que se ve desde el señuelo lo pide (`paradaParaLaVista` en
    // wheel-motion.ts): el latido y la línea de que se movió van con `destraba`, y la línea nunca sale encima de la de la
    // parada. La espera del relator es la misma que usa la parada más corta (`lineaTrasElAmague`, de wheel-beats.ts), no un
    // número escrito a mano.
    expect(sinComentarios).not.toMatch(/ti\.hold \+ ti\.falsa/);
    expect(sinComentarios.match(/V\.plan\.mov\.destraba/g)).toHaveLength(3);
    expect(sinComentarios).toContain("hl < V.plan.mov.destraba - 0.15");
    expect(sinComentarios).toContain("if (V.plan.falsa && V.saidPeg && hl >= sueltaDesde && !V.saidLast)");
    expect(sinComentarios).toContain("Math.max(V.plan.mov.destraba, V.ultimaLinea + lineaTrasElAmague(ti))");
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
    expect(corona).toContain("const amt = v3 ? GOLPE_3D : G.alto ? 0.55 : 0.3;");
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
