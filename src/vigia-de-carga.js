// El vigía de la carga: lo que se ve cuando un archivo de la página no baja (issue 510).
//
// Va en línea en cada página armada, antes de las hojas de estilo y de los módulos (`vigiaDeCarga` en vite.config.ts), y
// no depende de ningún archivo: es justo lo que vigila. Viaja sin estos comentarios ni la sangría
// (`scripts/lib/vigia-de-carga.mjs`), y la política de `vercel.json` lleva el hash de ese texto: si se cambia algo acá, la
// prueba dice qué hash poner.
//
// - Mientras falte una hoja de estilos, el cuerpo no se ve: la página cruda no aparece ni un cuadro.
// - Una hoja que falla, o la última que tarda con la red quieta, se pide una vez más sola, y sin señal insiste tres segundos. Si son varias las que tardan, también, pero
//   más tarde: con una red lenta y sana terminan juntas. Si entra, la página sale bien y nadie se entera. Si tampoco llega, sale el
//   aviso con Recargar sobre un fondo limpio. La primera no se corta mientras la red se mueva: solo cuando la segunda ya entró, o con
//   el aviso y la red quieta del todo.
// - El módulo de la página que falla se pide una vez más, un segundo después, con otra etiqueta. Hay navegadores que recuerdan el fallo hasta
//   recargar: ahí vuelve a fallar en el acto y sale el aviso.
// - Lo que no falla ni llega se mide con la red quieta: segundos seguidos sin que termine de bajar ningún archivo y sin
//   que llegue un trozo de la hoja que se pidió de nuevo. Un archivo grande que baja despacio no se ve hasta que termina:
//   por eso, con la página a la vista, el aviso espera más y es una tarjeta abajo que no tapa nada. Un teléfono dormido no
//   suma segundos, y un navegador que no sabe mirar la red no avisa por tiempo, solo por un fallo.
// - La herramienta baja aparte, cuando la portada la pide (`portada-carga.ts`), y la cuida este mismo guion: la portada le avisa con
//   `tinkazo:baja` y la promesa de la descarga, y él vuelve a mirar la red aunque ya se hubiera apagado. El aviso es el mismo, abajo
//   mientras la portada se lee. En una dirección que va directo a ella la pide él, desde el primer momento, con los nombres que el
//   armado le deja en su etiqueta (`data-herramienta`): así no espera a que corra la entrada. Si algo de ella no baja, primero se cura sola
//   (`cura-de-la-carga.ts`, issue 999), y el vigía se entera recién si no pudo.
// - Un toque en Entrar, en Probar con un ejemplo o en Probarlo en mi stand antes de que baje el código queda guardado en el botón
//   (`data-tocado`, con su ruedita) y se dice a los lectores de pantalla. La página lo cumple al terminar de armarse (`ui/toque-temprano.ts`). Se olvida
//   si la persona tocó otra cosa o si algo falló. Que tarde no lo olvida.
// - Cuando al final llega todo, el aviso se va solo y el vigía se apaga. Nunca recarga por su cuenta.
// - Viaja en el HTML de cada página y tiene un tope de bytes: por eso los nombres se declaran de a varios.
// - Corre también en un navegador viejo, que es donde más hace falta: nada de sintaxis nueva (una prueba mira el texto armado).
(() => {
  // Lo que le falta a un navegador viejo, sin reemplazar lo suyo.
  const poner = (o, n, value) => o[n] || Object.defineProperty(o, n, { value, writable: 1 });
  // @noble/hashes lo llama al evaluar el módulo, antes de que corra la entrada.
  poner(Object, "hasOwn", (obj, key) => ({}).hasOwnProperty.call(obj, key));
  // Los juegos lo llaman en cada cuadro (Chrome lo trae desde la versión 92): sin esto el show se cortaba después de tocar Sortear.
  poner(Array.prototype, "at", function (i) {
    i |= 0;
    return this[i < 0 ? this.length + i : i];
  });
  const d = document,
    raiz = d.documentElement,
    // Una página de lectura sin su JavaScript se lee igual: ahí el aviso es una tarjeta abajo y no tapa nada.
    { herramienta, despues, lectura } = d.currentScript.dataset,
    HOJA = "link[rel=stylesheet]",
    GUION = "script[type=module][src]",
    crear = (que) => d.createElement(que),
    esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));
  // Segundos con la red quieta: a los primeros se vuelve a pedir la hoja que falta, a los segundos sale el aviso. Medido en un
  // celular justo (procesador seis veces más lento): el hueco más largo de una carga sana es de 1,1 s a 750 kb/s, de 3,2 s a
  // 400 kb/s y de 5,7 s a 200 kb/s. Con la página en blanco, el aviso espera el doble del peor. Con la página a la vista
  // puede faltar solo el trozo más grande de JavaScript, que tarda unos 15 s por su cuenta a 100 kb/s: la tarjeta espera más.
  const REPETIR = 6,
    REPETIR_VARIAS = 15,
    AVISAR = 12,
    AVISAR_LENTO = 25;

  // El tema y el idioma, con las mismas reglas que la página (`tema-forzado.ts` e `initialLang` en `idioma.ts`).
  const hash = location.hash,
    pide = new URLSearchParams(location.search),
    tema = pide.get("theme"),
    forzado = tema === "light" || tema === "dark";
  if (forzado) raiz.dataset.theme = tema;
  // Comprobar nace con un telón (`sitio/comprobar.css`). Quien entra sin un sorteo (`#z` o `#r`) no lo ve ni un cuadro.
  raiz.dataset.trae = hash[1];
  const oscuro = forzado ? tema === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  let lengua = pide.get("lang");
  const vale = () => /^(es|en|pt)$/.test(lengua);
  try {
    if (!vale()) lengua = localStorage.getItem("tinkazo.lang");
    if (!vale()) lengua = sessionStorage.getItem("tinkazo.lang");
  } catch {}
  // En portugués está solo la portada: lo demás, y este aviso, en español.
  lengua = lengua === "en" || (!vale() && /^en/i.test(navigator.language)) ? "en" : "es";
  const [FRASE, BOTON, CARGANDO] =
    lengua === "en" ? ["The page did not finish loading.", "Reload", "Loading..."] : ["La página no terminó de cargar.", "Recargar", "Cargando..."];

  // Quien llega directo a la herramienta (las mismas direcciones que `initVistas` y el stand en main.ts) no ve pasar la portada ni el pie:
  // ve tres cuadraditos (styles.css) y, si tarda, la palabra. Solo en su página: otras también llevan `?demo=`
  // (`/verificar.html?demo=1`), y ahí lo que hay ya se lee. Las reglas son las de `vaALaHerramienta` (`portada-carga.ts`).
  const directo =
    /\/(index\.html)?$/.test(location.pathname) &&
    (/^#(sortear|mis-sorteos|ta|como-se-usa(-fin)?|lista|mesa|premios|listo|(espectador|participante|juntos)=.*)$/.test(hash) ||
    ["demo", "pose", "instant", "equipos", "stand"].some((k) => pide.has(k)) ||
    /^(turnos|varias|amigo)$/i.test((pide.get("modo") || "").trim()));
  const [PAPEL, TINTA, PANEL] = oscuro ? ["#171126", "#f6efe2", "#221a33"] : ["#fff6e9", "#191919", "#fff"],
    estilo = crear("style");
  estilo.textContent = `
[data-carga]{background:${PAPEL}}
[data-carga=cruda],[data-carga=tapada]{overflow:hidden}
[data-carga=espera] body{opacity:0!important}
[data-carga=cruda] body{display:none!important}
body:not([data-vista]) .app-only,[data-directo] body:not([data-vista]) .portada-only{display:none!important}
[data-directo] body:not([data-vista])::after{content:"${CARGANDO}"}
#aviso-carga{position:fixed;inset:0;z-index:999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;background:${PAPEL};color:${TINTA};font:700 20px/1.4 system-ui,sans-serif;text-align:center}
#aviso-carga.abajo{inset:auto 12px 12px;max-width:560px;margin:auto;flex-flow:wrap;gap:12px 20px;padding:16px 16px 20px;font-size:16px;background:${PANEL};border:2px solid #0000;border-radius:20px;box-shadow:0 6px 30px #0006}
#aviso-carga p{margin:0}
#aviso-carga button{min-height:48px;padding:0 28px;font:800 18px system-ui,sans-serif;color:#191919;background:#ff5cb3;border:2px solid #0000;border-radius:16px;box-shadow:0 6px 0 #a52f6e;cursor:pointer}
#aviso-carga button:focus-visible{outline:3px solid ${TINTA};outline-offset:5px}
#aviso-carga button:disabled{opacity:.6}`;
  d.head.append(estilo);

  // Con una dirección que pide la herramienta, sus archivos salen ya. La regla es la de `laDireccionLaPide` (`portada-carga.ts`). Quien
  // va a usarla, y no a mirar un sorteo, necesita además lo que ella pide recién al arrancar (`data-despues`). Un turno después: las
  // hojas de la página, que están más abajo, van primero.
  if (
    herramienta &&
    ((hash && !/^#(portada|juegos|confiar|para-quien|preguntas)$/.test(hash)) ||
      [...pide.keys()].some((k) => !/^(lang|theme|o|nocontar|utm_.*|gclid|fbclid)$/.test(k)))
  )
    setTimeout(() =>
      (herramienta + (despues && directo && !/=/.test(hash) ? ` ${despues}` : "")).split(" ").forEach((nombre) => {
        const l = crear("link");
        const hoja = /\.css$/.test(nombre);
        l.rel = hoja ? "preload" : "modulepreload";
        if (hoja) l.as = "style";
        l.crossOrigin = "";
        l.href = `/assets/${encodeURIComponent(nombre)}`;
        d.head.append(l);
      }),
    );

  // Cómo va cada archivo, por su dirección: 1 llegó, 2 falló, 3 falló también la segunda vez.
  const va = {},
    pedidas = {};
  let quieta = 0,
    // Sin valor todavía: no.
    varias,
    aviso,
    cruda,
    fin,
    // Lo del HTML ya llegó entero. Y la herramienta que baja aparte: 1 en camino, 2 falló.
    armada,
    aparte = 0,
    // Los archivos de la página son los de su HTML: los que agrega después la herramienta no cuentan.
    hojas = [],
    guiones = [],
    contados;
  const todos = (q) => [...d.querySelectorAll(q)],
    entera = () => d.readyState !== "loading";
  const contar = () => {
    if (contados) return;
    hojas = todos(HOJA);
    guiones = todos(GUION);
    contados = entera();
  };
  const puesta = (l) => {
    if (va[l.href] === 1) return true;
    try {
      return l.sheet.cssRules.length > 0;
    } catch {
      return false;
    }
  };

  /** La segunda vez de una hoja, sin la caché. Entra en el lugar de la primera, para no cambiar qué regla gana. */
  const repetir = (l) => {
    const u = l.href;
    if (pedidas[u]) return;
    pedidas[u] = crear("style");
    l.after(pedidas[u]);
    // Sin señal se insiste, una vez por segundo. Una respuesta mala no se vuelve a pedir.
    const pedir = (n) =>
      fetch(u, { cache: "reload" }).catch((e) => {
        if (!n) throw e;
        return esperar(1000).then(() => pedir(n - 1));
      });
    pedir(3)
      .then((r) => {
        if (!r.ok || !/css/.test(r.headers.get("content-type"))) throw 0;
        // Cada trozo que llega es red que se mueve, aunque la hoja todavía no termine.
        const T = window.TransformStream;
        return r.body && T ? new Response(r.body.pipeThrough(new T({ transform: (c, s) => { quieta = 0; s.enqueue(c); } }))).text() : r.text();
      })
      .then((css) => {
        if (va[u] !== 1) {
          va[u] = 1;
          pedidas[u].textContent = css;
          soltar();
        }
      })
      .catch(() => {
        // Si la primera sigue en camino, todavía puede llegar.
        if (va[u] === 2) va[u] = 3;
        pedidas[u].fallo = true;
      })
      .then(paso);
  };
  /** La segunda vez del módulo de la página. Una etiqueta que ya corrió no vuelve a pedir: va una nueva. */
  const otroGuion = (g) => {
    const u = g.src;
    pedidas[u] = va[u] = 0;
    esperar(1000).then(() => {
      const otro = crear("script");
      otro.type = "module";
      otro.crossOrigin = "";
      otro.src = u;
      g.replaceWith(otro);
      guiones = todos(GUION);
    });
  };
  /** Una hoja colgada no deja pintar nada: se cambia por su etiqueta apagada, que no se pide ni frena. Una que avanza, no. */
  const soltar = () => {
    hojas = hojas.map((l) => {
      const v = va[l.href];
      const pendiente = !l.sheet && !l.hasAttribute("disabled") && v !== 2 && v !== 3;
      if (!pendiente || (v !== 1 && !(aviso && quieta >= AVISAR))) return l;
      const apagada = l.cloneNode();
      apagada.setAttribute("disabled", "");
      l.replaceWith(apagada);
      return apagada;
    });
  };

  const recargar = (e) => {
    e.target.disabled = true;
    // Un archivo que dio 404 queda guardado un año con ese error (las cabeceras de /assets/ valen también para el 404), y
    // recargar lo volvería a leer de la caché. Antes de recargar se vuelven a pedir los que quedaron guardados así.
    const limpiar = todos(`link[rel=modulepreload],${HOJA},${GUION}`).map((e) => {
      const u = e.href || e.src;
      return fetch(u, { cache: "only-if-cached", mode: "same-origin" })
        .then((r) => r.ok || fetch(u, { cache: "reload" }))
        .catch(() => 0);
    });
    Promise.race([Promise.all(limpiar), esperar(4000)]).then(() => location.reload());
  };

  // El toque que llegó antes que el código. Tocar otro botón o irse a otra parte lo olvida. Con la página armada, ya es de ella.
  const guardar = (b) => {
    const voz = d.getElementById("toque-aviso");
    if (!voz || d.body.dataset.vista) return;
    voz.lang = lengua;
    voz.textContent = "";
    todos("[data-entrar-ensayo],[data-cta-entrar],[data-entrar-stand]").forEach((x) => x.toggleAttribute("data-tocado", x === b) && (voz.textContent = CARGANDO));
  };

  // Un módulo descargado puede emitir error en la ventana y después load en su etiqueta.
  // No basta un TypeError ni una versión vieja: el método nombrado tiene que faltar de verdad.
  let incompatible;
  // Safari sigue la frase con el detalle: "X is not a function. (In 'X(8000)', 'X' is undefined)".
  const mirarElError = (error) => {
    if (!(error instanceof TypeError)) return;
    const metodo = /^(Object\.hasOwn|AbortSignal\.timeout|Object\.fromEntries|Promise\.allSettled|Array\.fromAsync|Intl\.Segmenter) is not a (?:function|constructor)(?:$|\.)/.exec(error.message);
    if (!metodo) return;
    const [tipo, nombre] = metodo[1].split(".");
    incompatible = !window[tipo] || typeof window[tipo][nombre] !== "function";
  };
  const errorDeGuion = ({ error, filename }) => {
    const de = new URL(filename, location.href);
    if (de.origin === location.origin && /^\/assets\//.test(de.pathname)) mirarElError(error);
  };
  addEventListener("error", errorDeGuion);

  const avisar = (actualizar) => {
    if (aviso && (!actualizar || !aviso.querySelector("button"))) return;
    if (aviso) aviso.remove();
    aviso = crear("div");
    aviso.id = "aviso-carga";
    aviso.lang = lengua;
    aviso.setAttribute("role", "alert");
    if (actualizar) {
      aviso.textContent = lengua === "en" ? "Update your browser to open this page." : "Actualizá tu navegador para abrir esta página.";
    } else {
      aviso.innerHTML = `<p>${FRASE}</p><button>${BOTON}</button>`;
      aviso.lastChild.onclick = recargar;
    }
    raiz.insertBefore(aviso, d.body);
  };

  const paso = () => {
    if (fin) return;
    contar();
    const vestida = armada || (!!d.body && hojas.every(puesta)),
      corrio = armada || (entera() && guiones.every((g) => va[g.src] === 1)),
      // La herramienta corrió pero no llegó a elegir qué mostrar: se cortó a mitad de camino.
      trunca = corrio && d.querySelector(".app-only") && !d.body.dataset.vista;
    if (vestida && corrio && !trunca) {
      armada = true;
      if (!aparte) return cerrar();
    }
    // Un fallo avisa en el acto. Lo que solo tarda espera la red quieta, y más si la página ya se ve.
    const grave = trunca || aparte === 2 || hojas.some((l) => va[l.href] === 3) || guiones.some((g) => va[g.src] === 2);
    if (grave) guardar();
    if (grave || quieta >= (vestida || varias ? AVISAR_LENTO : AVISAR)) avisar((trunca || aparte === 2) && incompatible);
    // Tapa si no hay nada que mirar, o si la página ya no va a arrancar. Si solo tarda, o si falló lo que baja aparte y la portada se
    // lee, es una tarjeta abajo.
    const seLee = lectura === "" || !grave || (armada && /^(portada|app)$/.test(d.body.dataset.vista));
    const tapa = aviso && !(vestida && seLee);
    if (aviso) {
      soltar();
      aviso.className = tapa ? "" : "abajo";
      if (d.body) d.body.inert = tapa;
    }
    const falta = aviso || hojas.some((l) => va[l.href] > 1);
    const estado = vestida ? (tapa ? "tapada" : "") : falta ? "cruda" : "espera";
    cruda = cruda || estado === "cruda";
    if (estado) raiz.dataset.carga = estado;
    else delete raiz.dataset.carga;
  };

  const oir = (e) => {
    const t = e.target;
    if (!t.matches || !t.matches(`${HOJA},${GUION}`)) return;
    const u = t.href || t.src;
    contar();
    if (!hojas.includes(t) && !guiones.includes(t)) return;
    if (e.type === "load") {
      va[u] = 1;
      quieta = 0;
    } else if (va[u] !== 1) {
      va[u] = pedidas[u] && pedidas[u].fallo ? 3 : 2;
      if (hojas.includes(t)) repetir(t);
      else if (!(u in pedidas)) otroGuion(t);
    }
    paso();
  };
  // Sin forma de mirar la red, la cuenta no corre: avisa solo un fallo.
  let red, reloj;
  const vigilar = () => {
    fin = false;
    quieta = 0;
    try {
      red = new PerformanceObserver(() => {
        quieta = 0;
      });
      red.observe({ entryTypes: ["resource"] });
    } catch {
      red = null;
    }
    reloj = setInterval(() => {
      if (red) quieta++;
      contar();
      // Un link no informa los bytes que van llegando. Si varias hojas siguen abiertas,
      // seis segundos sin terminar un archivo no bastan para dar la red por quieta.
      if (!armada && quieta >= REPETIR) {
        const pendientes = hojas.filter((l) => !va[l.href] && !puesta(l));
        varias = pendientes.length > 1;
        if (!varias || quieta >= REPETIR_VARIAS) pendientes.forEach(repetir);
      }
      paso();
    }, 1000);
  };
  vigilar();
  // En el documento y no en la ventana, adonde el `load` de un archivo no llega.
  d.addEventListener("load", oir, 1);
  d.addEventListener("error", oir, 1);
  d.addEventListener("readystatechange", paso);
  d.addEventListener("click", (e) => {
    const b = e.target.closest("a,button,summary");
    if (b) guardar(b);
    // Entrar es un enlace a la herramienta: con el toque guardado no se va, porque primero se entra.
    if (b && "tocado" in b.dataset) e.preventDefault();
  });
  addEventListener("hashchange", guardar);
  // La portada pidió la herramienta. Queda escuchando aunque el vigía se haya apagado.
  d.addEventListener("tinkazo:baja", (e) => {
    aparte = 1;
    if (fin) vigilar();
    else quieta = 0;
    const como = (n) => (error) => {
      aparte = n;
      mirarElError(error);
      paso();
    };
    e.detail.then(como(0), como(2));
  });

  /** Llegó todo: el aviso se va, la página vuelve a medir lo suyo y acá no queda nada corriendo. */
  const cerrar = () => {
    fin = true;
    clearInterval(reloj);
    removeEventListener("error", errorDeGuion);
    if (red) red.disconnect();
    d.removeEventListener("load", oir, 1);
    d.removeEventListener("error", oir, 1);
    delete raiz.dataset.carga;
    delete raiz.dataset.directo;
    if (aviso) {
      aviso.remove();
      d.body.inert = false;
    }
    // Lo que se midió con el cuerpo escondido se vuelve a medir.
    if (aviso || cruda) dispatchEvent(new Event("resize"));
    aviso = cruda = 0;
  };

  // Desde acá, con todo escuchando, el cuerpo espera a sus hojas.
  if (directo) raiz.dataset.directo = "";
  raiz.dataset.carga = "espera";
  // Antes del primer cuadro que se pinta: con las hojas puestas, la página se muestra en ese mismo cuadro.
  const cuadro = () => {
    paso();
    if (raiz.dataset.carga === "espera") requestAnimationFrame(cuadro);
  };
  requestAnimationFrame(cuadro);
})();
