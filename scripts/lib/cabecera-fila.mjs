// La cabecera de escritorio en una sola fila, para el auditor de interfaz (scripts/audit-ui.mjs).
// Entre 1101 y 1439 px la cabecera va en una línea: el logo, la fila de enlaces y, a la derecha, el grupo del idioma, la marca
// del modo y la cuenta (.header-lado). Con la marca Oficial, que es la más ancha, y cinco entradas en la fila, ese grupo cayó
// a una segunda fila, a la izquierda y debajo del logo, y ninguna comprobación lo avisó. Esta pieza mide las posiciones y
// decide, sin navegador, si el grupo quedó en la fila del logo. Su prueba es scripts/lib/cabecera-fila.test.mjs.
// Desde el issue 309 mide también una página de lectura, que lleva la misma entrada de las empresas: ahí el grupo de la
// derecha es el idioma y la cuenta (.pg-lado, lo arma src/pagina.ts), sin la marca del modo.

/** Cuántos píxeles de diferencia entre los centros todavía cuentan como la misma fila. */
export const MARGEN_FILA_PX = 6;

/**
 * El aire mínimo, en píxeles, entre el último enlace de la fila y el grupo de la derecha. Cero pasa por un píxel y a la primera
 * letra distinta se parte: pide un colchón para que un cambio chico de texto o de relleno avise antes de romper la fila.
 */
export const AIRE_MINIMO_PX = 16;

/**
 * La letra del peor caso. Las máquinas de GitHub dibujan con una letra más ancha que la de una compu de verdad (DejaVu Sans en
 * Linux) y ahí se vio el defecto, pero este auditor corre con el Chrome de quien lo lanza, que en Windows usa una letra mucho más
 * angosta (Segoe UI) y dejaba pasar la cabecera partida. Se fuerza una letra ancha en todo lo de la cabecera antes de medir:
 * DejaVu Sans donde está y Verdana, que mide casi igual y viene con Windows y con macOS. La monoespaciada de la marca del modo
 * y de los botones del idioma (Consolas en Windows es angosta) pasa a DejaVu Sans Mono o a Courier New.
 */
export const LETRA_ANCHA = '"DejaVu Sans", Verdana, sans-serif';
export const LETRA_MONO_ANCHA = '"DejaVu Sans Mono", "Courier New", monospace';

/**
 * Los anchos de escritorio que mira el auditor, en el modo Oficial (la dirección lleva ?red=oficial). Son los cuatro saltos de la
 * cabecera: 1101 px es el más angosto de la fila de una línea (el chip de la cuenta es solo la cara), 1200 px suma el nombre de
 * pila de a ocho letras, 1280 px lo deja de a trece y 1440 px, donde el enlace vuelve a decir Para empresas y el chip trae la
 * frase entera de la vía. Cada uno es el caso más ancho de su tramo.
 */
export const ANCHOS_CABECERA = [1101, 1200, 1280, 1440];

/** Cuántas entradas lleva la fila de escritorio con las campañas abiertas: Sortear, Mis sorteos, Juegos, Cómo funciona y Para empresas. */
export const ENTRADAS_ESCRITORIO = 5;

/** El ancho desde el que el enlace de las empresas dice el nombre largo. Por debajo dice el corto, que es la regla base. */
export const ANCHO_NOMBRE_LARGO_PX = 1440;
/** La consulta de la hoja que decide el nombre largo, escrita igual que en la hoja de estilos: la sonda pregunta por esa misma consulta. */
export const CONSULTA_NOMBRE_LARGO = "(min-width: 1440px)";

/**
 * La página de lectura que mide el auditor: la de Juegos sube a 16 px los botones del idioma (styles.css, la regla de
 * html[data-titulo-clave="titJuegos"]), que en las demás miden 14, así que su grupo de la derecha es el más ancho de todas.
 */
export const PAGINA_DE_LECTURA = "juegos.html";

/**
 * Se evalúa antes de que la página arranque: deja guardada una sesión de Google en la red de prueba, la de quien ya entró. Las
 * páginas de lectura no saben el nombre ni la foto (src/pagina.ts), así que su chip dice Mi cuenta y la vía, y es el más ancho
 * que pueden mostrar: sin la marca del modo, es su peor caso. Sin almacenamiento no hace nada y la página queda con Entrar.
 */
export const SESION_GUARDADA_JS =
  "(() => { try { localStorage.setItem('tinkazo.session.kind.testnet', 'google'); localStorage.setItem('tinkazo.pollar.intent', 'google'); } catch {} })()";

/**
 * Lo que se mide en la página. Las campañas se fuerzan abiertas (el atributo data-campanas del elemento html, que decide la
 * hoja de estilos): con ellas cerradas la fila lleva una entrada menos y la medida no sería la del peor caso. Devuelve el
 * texto JSON de las cajas del logo, de la fila de enlaces (hasta el último que se ve) y del grupo de la derecha, y de lo que dice
 * la consulta de ancho de la hoja (`largoPorCss`) para el nombre largo de Empresas. El grupo de la derecha es el de la portada
 * (.header-lado) y, en una página de lectura, el que arma src/pagina.ts (.pg-lado): ahí `lectura` es verdadero.
 */
export const SONDA_FILA_CABECERA = `JSON.stringify((() => {
  document.documentElement.setAttribute('data-campanas', '1');
  const caja = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { arriba: r.top, abajo: r.bottom, izquierda: r.left, derecha: r.right };
  };
  const visibles = [...document.querySelectorAll('header .topnav a')].filter((a) => a.getClientRects().length > 0);
  const ultimo = visibles[visibles.length - 1] || null;
  const herramienta = document.querySelector('header .header-lado');
  const lado = herramienta || document.querySelector('header .pg-lado');
  const visibleEmp = (sel) => { const e = document.querySelector(sel); return e ? e.getClientRects().length > 0 : null; };
  const largo = visibleEmp('header .topnav .nav-emp-l');
  const corto = visibleEmp('header .topnav .nav-emp-c');
  const empresas = largo === null || corto === null ? 'ausente' : largo && corto ? 'los dos' : largo ? 'largo' : corto ? 'corto' : 'ninguno';
  return {
    logo: caja(document.querySelector('header .wordmark')),
    ultimoEnlace: caja(ultimo),
    ultimoTexto: ultimo ? (ultimo.textContent || '').trim() : '',
    entradas: visibles.length,
    empresas,
    lado: caja(lado),
    lectura: !herramienta && !!lado,
    marca: !!document.querySelector('header .auth .netbadge'),
    ladoTexto: lado ? (lado.textContent || '').replace(/\\s+/g, ' ').trim() : '',
    ancho: document.documentElement.clientWidth,
    largoPorCss: matchMedia('${CONSULTA_NOMBRE_LARGO}').matches,
  };
})())`;

/**
 * Se evalúa en la página antes de medir: pone la letra ancha, con prioridad, en la cabecera y en todo lo que lleva. Una letra es
 * monoespaciada si la que tiene puesta nombra una monoespaciada (ui-monospace, Consolas, monospace). Devuelve cuántos elementos
 * cambió, para que quien llama compruebe que no fue cero.
 */
export const FORZAR_LETRA_ANCHA = `(() => {
  const ancha = ${JSON.stringify(LETRA_ANCHA)};
  const mono = ${JSON.stringify(LETRA_MONO_ANCHA)};
  const todos = [...document.querySelectorAll('header, header *')];
  for (const el of todos) {
    const f = getComputedStyle(el).fontFamily || '';
    el.style.setProperty('font-family', /mono|consolas/i.test(f) ? mono : ancha, 'important');
  }
  return todos.length;
})()`;

/**
 * La cuenta abierta, que es la de quien organiza y la más ancha. Sin una sesión de verdad (en modo Oficial no hay forma de abrirla
 * sin Google) se reemplaza el chip de Entrar por el de adentro, con el mismo marcado que dibuja src/ui/cuenta-chip.ts (la cara con
 * su letra y su visto, el nombre de pila y la frase de la vía) y un nombre de pila largo. Las frases son las de cuentaViaGoogle y
 * cuentaViaGoogleC de src/i18n.ts. Devuelve verdadero si encontró el chip para cambiarlo. Es una estimación del ancho, no una
 * sesión: la medida con una cuenta de verdad la hace scripts/audit-flujo.mjs.
 */
const VIA_GOOGLE = { es: ["Entraste con Google", "Google"], en: ["Signed in with Google", "Google"] };
export function cuentaAbiertaJs(idioma) {
  const [larga, corta] = VIA_GOOGLE[idioma] ?? VIA_GOOGLE.es;
  const marcado =
    '<span class="cc-cara"><span class="hello-face cc-letra" aria-hidden="true">M</span>' +
    '<i class="cc-ok" aria-hidden="true"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.4 6.4l2.3 2.3 4.9-5"/></svg></i></span>' +
    '<span class="cc-txt"><b class="cc-nombre">Maximiliano</b><small class="cc-via"><span class="cc-via-l">' + larga + '</span><span class="cc-via-c">' + corta + '</span></small></span>';
  return `(() => {
  const viejo = document.querySelector('#wallet-box .cuenta-chip');
  if (!viejo) return false;
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'cuenta-chip dentro hello mini';
  chip.dataset.estado = 'dentro';
  chip.innerHTML = ${JSON.stringify(marcado)};
  viejo.replaceWith(chip);
  return true;
})()`;
}

/** Cuántos píxeles de la pantalla tiene que dejar libres la flecha de Más en el celular. La fila deja 16 px de margen a cada lado. */
export const AIRE_BORDE_CELULAR_PX = 8;

/** El ancho desde el que Empresas sale a la fila del celular. Por debajo vive dentro de Más. */
export const ANCHO_EMPRESAS_EN_FILA_PX = 412;

/**
 * Los anchos del celular que mira el auditor. Por debajo de 412 px Empresas vive dentro de Más: se miran los anchos donde el
 * defecto que fijó el corte apareció (375, 390 y 400 px, con la flecha de Más pegada o cortada) y 360 px, un celular angosto de
 * hoy. Desde 412 px Empresas sale a la fila: 412 px es el corte, 414 px el del iPhone grande, 430 px el del iPhone más ancho y
 * 461 y 521 px los dos primeros anchos donde el relleno de las entradas cambia (de 7 a 11 px, y de 5 a 11 px): son los más
 * apretados de cada tramo.
 */
export const ANCHOS_CELULAR = [360, 375, 390, 400, 412, 414, 430, 461, 521];

/**
 * La letra del sistema agrandada: Android deja elegir el 110 %, el 120 % y más, y es común en quien lee de cerca. El auditor
 * mira el 120 % (lo común), el 130 % y el 150 % (donde la fila se apretaba y Empresas se cortaba o Más rozaba el borde).
 */
export const ESCALAS_LETRA_SISTEMA = [1.2, 1.3, 1.5];

/**
 * Se evalúa en la página: agranda la letra de la fila de enlaces a la escala pedida (16 px por el factor) con prioridad, sin
 * cambiar de familia. Es la letra del sistema agrandada y no la letra ancha: son dos peores casos distintos, y el auditor mira
 * los dos.
 */
export function agrandarLetra(escala = 1.2) {
  const px = String(Math.round(16 * escala * 10) / 10);
  return `(() => {
  const s = document.createElement('style');
  s.textContent = 'header .topnav a, header .topnav .mas-btn { font-size: ${px}px !important; }';
  document.head.appendChild(s);
  return true;
})()`;
}

/** La letra del sistema agrandada al 120 %, que es la escala de siempre. */
export const AGRANDAR_LETRA = agrandarLetra(1.2);

/**
 * Las letras con que el auditor mide la fila del celular, en cada ancho de ANCHOS_CELULAR: la letra ancha, la del sistema
 * agrandada y las dos juntas al 150 %. Con fuentes angostas, medir la letra ancha y el 150 % por separado no reproduce el
 * desborde de 431 px que se vio en un teléfono de 412 px: hace falta la combinación, y en todos los anchos.
 */
export const PREPARACIONES_DE_LETRA = [
  { nombre: "letra ancha", preparar: FORZAR_LETRA_ANCHA, marca: "ancha" },
  ...ESCALAS_LETRA_SISTEMA.map((escala) => ({
    nombre: `letra del sistema al ${Math.round(escala * 100)} %`,
    preparar: agrandarLetra(escala),
    marca: `x${Math.round(escala * 100)}`,
  })),
  { nombre: "letra ancha al 150 %", preparar: `${FORZAR_LETRA_ANCHA}; ${agrandarLetra(1.5)}`, marca: "ancha-x150" },
];

/**
 * Lo que se mide de la fila del celular, con las campañas forzadas abiertas: el ancho de la pantalla y lo que se recorre, las
 * cajas de la fila, del botón de Más y de Empresas (si está en la fila), y si Empresas está achicada con puntos suspensivos
 * (su contenido es más ancho que ella). Desde 412 px la fila lleva cuatro entradas con Empresas; por debajo, tres y Empresas
 * vive dentro de Más. Ahí la que cede es Mis sorteos, y `misCortada` dice si está achicada.
 */
export const SONDA_FILA_CELULAR = `JSON.stringify((() => {
  document.documentElement.setAttribute('data-campanas', '1');
  const caja = (el) => {
    if (!el || el.getClientRects().length === 0) return null;
    const r = el.getBoundingClientRect();
    return { arriba: r.top, abajo: r.bottom, izquierda: r.left, derecha: r.right };
  };
  const empresas = document.querySelector('header .topnav a.nav-empresas-cel');
  const mis = document.querySelector('header .topnav > a[data-i="navMis"]');
  // Las campañas se abrieron recién: la página mide de nuevo si Empresas entra entera en la fila o pasa a la lista de Más.
  if (document.defaultView) document.defaultView.dispatchEvent(new document.defaultView.Event('resize'));
  const enLista = document.querySelector('header .topnav .mas-lista a[data-campana-enlace]');
  const visibles = [...document.querySelectorAll('header .topnav > a, header .topnav .mas-btn')].filter((a) => a.getClientRects().length > 0);
  return {
    ancho: document.documentElement.clientWidth,
    scrollAncho: document.documentElement.scrollWidth,
    nav: caja(document.querySelector('header .topnav')),
    mas: caja(document.querySelector('header .topnav .mas-btn')),
    empresas: caja(empresas),
    empresasCortada: empresas ? empresas.scrollWidth > empresas.clientWidth : null,
    // Dos renglones de alto fraccionario dan hasta dos píxeles más de contenido que de caja: es el redondeo, no un corte.
    misCortada: mis ? mis.scrollWidth > mis.clientWidth || mis.scrollHeight > mis.clientHeight + 4 : null,
    empresasEnMas: document.documentElement.hasAttribute('data-empresas-en-mas'),
    empresasEnLista: !!enLista && getComputedStyle(enLista).display !== 'none',
    toqueChico: visibles.some((el) => el.offsetWidth < 44 || el.offsetHeight < 44),
    entradas: visibles.length,
  };
})())`;

/**
 * Evalúa la fila del celular. Falla, con el motivo en claro, si falta la medida o el botón de Más, si desde 412 px Empresas no
 * está en la fila (no se midió el caso de las cuatro entradas), si la página se recorre de costado o si la flecha de Más queda a
 * menos de "aire" píxeles del borde de la pantalla. Por debajo de 412 px Empresas vive dentro de Más y no se la exige. Empresas
 * (desde 412 px) o Mis sorteos (por debajo) pueden estar achicadas con puntos suspensivos: es lo que la fila hace cuando no hay
 * lugar, y se dice en el detalle.
 * @returns {{ ok: boolean, detalle: string }}
 */
export function evaluarFilaCelular(m, aire = AIRE_BORDE_CELULAR_PX) {
  if (!m || !m.mas) return { ok: false, detalle: "no se encontró el botón de Más en la fila del celular" };
  // Desde el corte, Empresas va en la fila y son cuatro entradas. Por debajo vive dentro de Más y no se la exige: lo que se
  // cuida ahí es que la flecha de Más no quede pegada al borde ni la página se recorra de costado.
  const empresasEnLaFila = m.ancho >= ANCHO_EMPRESAS_EN_FILA_PX;
  // Con la letra grande la palabra no entra entera: la página la pasa a la lista de Más y ahí tiene que estar, a la vista.
  const empresasEnLista = empresasEnLaFila && !m.empresas && m.empresasEnMas === true;
  if (empresasEnLista && !m.empresasEnLista) {
    return { ok: false, detalle: `Empresas salió de la fila con ${m.ancho} px de ancho pero no aparece en la lista de Más: no queda ninguna entrada a las empresas` };
  }
  if (empresasEnLaFila && !m.empresas && !empresasEnLista) {
    return { ok: false, detalle: `Empresas no está en la fila con ${m.ancho} px de ancho (${m.entradas} entradas a la vista): no se midió el caso de las cuatro entradas` };
  }
  if (m.scrollAncho > m.ancho + 1) {
    return { ok: false, detalle: `la página se recorre de costado: mide ${m.scrollAncho} px de ancho con una pantalla de ${m.ancho} px` };
  }
  const aSobra = Math.round(m.ancho - m.mas.derecha);
  if (aSobra < aire) {
    return {
      ok: false,
      detalle: `Más termina a ${aSobra} px del borde con ${m.ancho} px de ancho (el mínimo es de ${aire} px): la flecha queda pegada o fuera de la pantalla`,
    };
  }
  if (empresasEnLaFila && !empresasEnLista && m.misCortada) return { ok: false, detalle: "Mis sorteos queda cortado junto a Empresas" };
  if (m.toqueChico) return { ok: false, detalle: "hay un blanco de toque menor de 44 × 44 px" };
  const estado = !empresasEnLaFila || empresasEnLista
    ? "Empresas dentro de Más"
    : m.empresasCortada
      ? "Empresas achicada con puntos suspensivos"
      : "Empresas entera";
  const mis = m.misCortada ? ", Mis sorteos achicada con puntos suspensivos" : "";
  return { ok: true, detalle: `Más termina a ${aSobra} px del borde con ${m.ancho} px de ancho, ${estado}${mis} (${m.entradas} entradas)` };
}

/**
 * Los anchos del celular por debajo del corte de 412 px, donde la fila no tiene lugar para Empresas y la entrada sigue dentro de
 * Más: 390 px, el de un teléfono de todos los días, y 411 px, el último antes del corte.
 */
export const ANCHOS_CELULAR_SIN_FILA = [390, 411];

/**
 * Se evalúa en la página, con las campañas forzadas abiertas: abre Más con un toque y mide si Empresas quedó fuera de la fila y
 * dentro de la lista, con un solo nombre a la vista (el corto: el largo entra solo desde 1440 px) y su alto. También el ancho de
 * la pantalla, lo que se recorre y dónde termina el botón de Más.
 */
export const SONDA_EMPRESAS_EN_MAS = `JSON.stringify((() => {
  document.documentElement.setAttribute('data-campanas', '1');
  const ve = (el) => !!el && el.getClientRects().length > 0;
  const fila = document.querySelector('header .topnav a.nav-empresas-cel');
  const mas = document.querySelector('header .topnav .mas');
  const boton = document.querySelector('header .topnav .mas-btn');
  if (boton && boton.getAttribute('aria-expanded') !== 'true') boton.click();
  const dentro = document.querySelector('header .topnav .mas-lista a[data-campana-enlace]');
  return {
    ancho: document.documentElement.clientWidth,
    scrollAncho: document.documentElement.scrollWidth,
    enFila: ve(fila),
    abierta: !!(mas && mas.classList.contains('abierto')),
    enMas: ve(dentro),
    nombresEnMas: dentro ? [...dentro.querySelectorAll('span')].filter(ve).map((s) => (s.textContent || '').trim()) : [],
    altoEnMas: ve(dentro) ? dentro.getBoundingClientRect().height : 0,
    masDerecha: ve(boton) ? boton.getBoundingClientRect().right : null,
  };
})())`;

/**
 * Evalúa la entrada por debajo de 412 px. Falla, con el motivo en claro, si no está el botón de Más, si Empresas entró a la fila,
 * si la página se recorre de costado, si Más queda a menos de "aire" píxeles del borde, si la lista no se abrió, si la entrada
 * no está adentro, si se ve más de un nombre o ninguno, o si el renglón mide menos de 44 px de alto.
 * @returns {{ ok: boolean, detalle: string }}
 */
export function evaluarEmpresasEnMas(m, aire = AIRE_BORDE_CELULAR_PX) {
  if (!m || m.masDerecha === null || m.masDerecha === undefined) return { ok: false, detalle: "no se encontró el botón de Más en la fila del celular" };
  if (m.enFila) return { ok: false, detalle: `Empresas está en la fila con ${m.ancho} px de ancho: por debajo de 412 px va dentro de Más` };
  if (m.scrollAncho > m.ancho + 1) {
    return { ok: false, detalle: `la página se recorre de costado: mide ${m.scrollAncho} px de ancho con una pantalla de ${m.ancho} px` };
  }
  const aSobra = Math.round(m.ancho - m.masDerecha);
  if (aSobra < aire) {
    return { ok: false, detalle: `Más termina a ${aSobra} px del borde con ${m.ancho} px de ancho (el mínimo es de ${aire} px)` };
  }
  if (!m.abierta) return { ok: false, detalle: `la lista de Más no se abrió con un toque al botón con ${m.ancho} px de ancho: no se midió` };
  if (!m.enMas) return { ok: false, detalle: `la entrada de las empresas no está dentro de Más con ${m.ancho} px de ancho` };
  if (m.nombresEnMas.length !== 1) {
    return { ok: false, detalle: `dentro de Más se ven ${m.nombresEnMas.length} nombres de la entrada (${m.nombresEnMas.join(" y ")}) con ${m.ancho} px de ancho: tiene que verse uno` };
  }
  if (m.altoEnMas < 43.5) {
    return { ok: false, detalle: `el renglón de ${m.nombresEnMas[0]} mide ${Math.round(m.altoEnMas)} px de alto dentro de Más (el mínimo es de 44 px)` };
  }
  return { ok: true, detalle: `${m.nombresEnMas[0]} va dentro de Más con ${m.ancho} px de ancho, y Más termina a ${aSobra} px del borde` };
}

const centro = (c) => (c.arriba + c.abajo) / 2;

/**
 * Evalúa lo medido. Falla, con el motivo en claro, si falta una pieza, si el grupo de la derecha no está en la misma fila que el
 * logo (el centro a más de `margen` píxeles), si la fila de enlaces llega hasta pisarlo o si deja menos de `aireMinimo` píxeles de
 * aire, si la fila no lleva cinco entradas o si Empresas muestra el nombre que no corresponde al ancho. La marca del modo se
 * pide solo en la portada: las páginas de lectura no la tienen (`lectura` en la medida).
 * @returns {{ ok: boolean, detalle: string }}
 */
export function evaluarFilaCabecera(m, margen = MARGEN_FILA_PX, aireMinimo = AIRE_MINIMO_PX) {
  if (!m || !m.logo || !m.lado) {
    return { ok: false, detalle: "no se encontró el logo o el grupo de la derecha (.header-lado o .pg-lado) en la cabecera" };
  }
  if (m.marca === false && !m.lectura) {
    return { ok: false, detalle: "la marca del modo no aparece en la cabecera: la medida no es la del modo Oficial, que es el caso más ancho" };
  }
  const grupo = m.lectura ? "idioma y cuenta" : "idioma, marca y cuenta";
  if (m.entradas !== ENTRADAS_ESCRITORIO) {
    return {
      ok: false,
      detalle:
        `la fila de enlaces lleva ${m.entradas} entradas con ${m.ancho} px de ancho y debería llevar ${ENTRADAS_ESCRITORIO} ` +
        `(Sortear, Mis sorteos, Juegos, Cómo funciona y Para empresas): no se midió el caso de cinco entradas`,
    };
  }
  // Lo que decide qué nombre se esperaba es la misma consulta de la hoja, que mide el ancho de la ventana con su barra de
  // desplazamiento. `ancho` (clientWidth) no la cuenta y solo se informa.
  const esperado = m.largoPorCss ? "largo" : "corto";
  if (m.empresas !== esperado) {
    if (m.empresas === "ausente" || m.empresas === undefined) {
      return { ok: false, detalle: `el enlace de las empresas no está en la cabecera con ${m.ancho} px de ancho: no se midió el nombre` };
    }
    return {
      ok: false,
      detalle:
        `el enlace de las empresas muestra el nombre "${m.empresas}" con ${m.ancho} px de ancho y debería mostrar el "${esperado}" ` +
        `(el largo, Para empresas, desde ${ANCHO_NOMBRE_LARGO_PX} px y el corto, Empresas, por debajo)`,
    };
  }
  const caida = Math.round(centro(m.lado) - centro(m.logo));
  if (Math.abs(caida) > margen) {
    return {
      ok: false,
      detalle:
        `el grupo de la derecha (${grupo}) cayó a otra fila: su centro está ${caida} px ${caida > 0 ? "debajo" : "arriba"} del logo ` +
        `(el margen es de ${margen} px) con ${m.ancho} px de ancho. La fila de enlaces no entra`,
    };
  }
  if (m.ultimoEnlace && m.ultimoEnlace.derecha > m.lado.izquierda + 1) {
    const pisa = Math.round(m.ultimoEnlace.derecha - m.lado.izquierda);
    return {
      ok: false,
      detalle: `la fila de enlaces llega hasta "${m.ultimoTexto}" y pisa ${pisa} px al grupo de la derecha con ${m.ancho} px de ancho`,
    };
  }
  const aire = m.ultimoEnlace ? Math.round(m.lado.izquierda - m.ultimoEnlace.derecha) : 0;
  if (m.ultimoEnlace && aire < aireMinimo) {
    return {
      ok: false,
      detalle:
        `la fila de enlaces llega hasta "${m.ultimoTexto}" y deja ${aire} px de aire al grupo de la derecha con ${m.ancho} px de ancho ` +
        `(el mínimo es de ${aireMinimo} px, medido con la letra ancha). Sigue en una fila, pero a la menor diferencia se parte`,
    };
  }
  return { ok: true, detalle: `el grupo de la derecha está en la fila del logo, con ${aire} px de aire (${m.entradas} entradas, hasta "${m.ultimoTexto}")` };
}

/** El relleno a cada lado de los renglones de la lista que abre Más en el celular (styles.css, .topnav .mas-lista a). */
export const RELLENO_LISTA_MAS_PX = 16;

/**
 * Se evalúa en la página: abre Más con un toque, como lo haría la persona, y mide el relleno de cada renglón que se ve. Con las
 * campañas forzadas abiertas, que es cuando la fila del celular aprieta su relleno y una regla mal acotada alcanzó a la lista.
 * Devuelve el texto JSON del ancho de la pantalla, si la lista quedó abierta y el relleno izquierdo y derecho de cada renglón.
 */
export const SONDA_LISTA_MAS = `JSON.stringify((() => {
  document.documentElement.setAttribute('data-campanas', '1');
  const mas = document.querySelector('header .topnav .mas');
  const boton = document.querySelector('header .topnav .mas-btn');
  if (boton && boton.getAttribute('aria-expanded') !== 'true') boton.click();
  const items = [...document.querySelectorAll('header .topnav .mas-lista a')]
    .filter((a) => a.getClientRects().length > 0)
    .map((a) => {
      const e = getComputedStyle(a);
      return { texto: (a.textContent || '').trim(), izquierda: parseFloat(e.paddingLeft), derecha: parseFloat(e.paddingRight) };
    });
  return { ancho: document.documentElement.clientWidth, abierta: !!(mas && mas.classList.contains('abierto')), items };
})())`;

/**
 * Evalúa la lista de Más. Falla, con el motivo en claro, si no hay medida, si la lista no se abrió, si no hay renglones a la
 * vista o si alguno tiene menos de "minimo" píxeles de relleno a cualquiera de los dos lados: el texto queda pegado al borde de
 * la caja y el resalte del toque, sin aire.
 * @returns {{ ok: boolean, detalle: string }}
 */
export function evaluarListaMas(m, minimo = RELLENO_LISTA_MAS_PX) {
  if (!m) return { ok: false, detalle: "no hay medida de la lista de Más" };
  if (!m.abierta) return { ok: false, detalle: `la lista de Más no se abrió con un toque al botón con ${m.ancho} px de ancho: no se midió` };
  if (!m.items || m.items.length === 0) return { ok: false, detalle: `la lista de Más no tiene renglones a la vista con ${m.ancho} px de ancho` };
  const flojos = m.items.filter((i) => Math.min(i.izquierda, i.derecha) < minimo);
  if (flojos.length > 0) {
    const lista = flojos.map((i) => `"${i.texto}" (${Math.min(i.izquierda, i.derecha)} px)`).join(", ");
    return {
      ok: false,
      detalle: `en la lista de Más, ${lista} con menos de ${minimo} px de relleno con ${m.ancho} px de ancho: el texto queda pegado al borde de la caja`,
    };
  }
  return { ok: true, detalle: `la lista de Más conserva ${minimo} px de relleno en sus ${m.items.length} renglones con ${m.ancho} px de ancho` };
}

/**
 * Los anchos que se miran de la cabecera del sitio nuevo: los celulares de 320 a 430 px (por debajo de 375 px el logo va sin su
 * palabra), la tableta, y la compu a los dos lados de 1280 px, donde los enlaces salen de Más a la fila.
 */
export const ANCHOS_CABECERA_NUEVA = [320, 360, 390, 430, 768, 1101, 1279, 1280, 1366, 1500];

/** Las letras del peor caso en la cabecera nueva: la ancha y la del sistema agrandada al 130 %, en todo lo que se toca. */
export const PREPARACIONES_CABECERA_NUEVA = [
  { nombre: "letra ancha", preparar: FORZAR_LETRA_ANCHA, marca: "ancha" },
  {
    nombre: "letra del sistema al 130 %",
    preparar: `(() => {
  const todos = [...document.querySelectorAll('header.s-cab a, header.s-cab button')];
  const medidas = todos.map((el) => parseFloat(getComputedStyle(el).fontSize) || 16);
  todos.forEach((el, i) => el.style.setProperty('font-size', medidas[i] * 1.3 + 'px', 'important'));
  return todos.length;
})()`,
    marca: "x130",
  },
];

/**
 * Lo que se mide de la cabecera nueva: cada cosa que se ve y se toca en la fila (el logo, los enlaces o el botón de Más, el idioma,
 * la marca del modo y la cuenta), con su caja y su nombre. Si está el botón de Más, después lo abre con un toque y mide sus renglones.
 */
export const SONDA_CABECERA_NUEVA = `JSON.stringify((() => {
  const cab = document.querySelector('header.s-cab');
  if (!cab) return null;
  const ve = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const caja = (el) => {
    const r = el.getBoundingClientRect();
    return { nombre: ((el.textContent || '').replace(/\\s+/g, ' ').trim() || el.getAttribute('aria-label') || el.className || '').slice(0, 40), arriba: r.top, abajo: r.bottom, izquierda: r.left, derecha: r.right };
  };
  const boton = cab.querySelector('.mas-btn');
  const conMas = !!boton && ve(boton);
  const fila = [...cab.querySelectorAll('a, button')].filter((el) => ve(el) && !(conMas && el.closest('.mas-lista'))).map(caja);
  const ancho = document.documentElement.clientWidth;
  const scrollAncho = document.documentElement.scrollWidth;
  if (conMas && boton.getAttribute('aria-expanded') !== 'true') boton.click();
  const lista = conMas ? [...cab.querySelectorAll('.mas-lista a')].filter(ve).map(caja) : [];
  return { ancho, scrollAncho, conMas, fila, lista, logo: !!cab.querySelector('.wordmark') && ve(cab.querySelector('.wordmark')), idioma: [...cab.querySelectorAll('.langs button')].some(ve), cuenta: [...cab.querySelectorAll('.cuenta-chip')].some(ve) };
})())`;

/**
 * Evalúa la cabecera nueva. Falla, con el motivo en claro, si falta el logo, el idioma o la cuenta, si algo cayó a otra fila, si dos
 * cosas se pisan, si algo se sale de la pantalla o la página se recorre de costado, o si algo de la fila o un renglón de Más mide
 * menos de 44 px para tocar.
 * @returns {{ ok: boolean, detalle: string }}
 */
export function evaluarCabeceraNueva(m, margen = MARGEN_FILA_PX) {
  if (!m) return { ok: false, detalle: "no se encontró la cabecera nueva" };
  for (const [cual, dicho] of [["logo", "el logo"], ["idioma", "el botón del idioma"], ["cuenta", "la cuenta"]]) {
    if (!m[cual]) return { ok: false, detalle: `falta ${dicho} en la cabecera con ${m.ancho} px de ancho` };
  }
  if (m.scrollAncho > m.ancho + 1) return { ok: false, detalle: `la página se recorre de costado: mide ${m.scrollAncho} px con una pantalla de ${m.ancho} px` };
  const orden = [...m.fila].sort((a, b) => a.izquierda - b.izquierda);
  const altura = centro(orden[0]);
  for (const [i, c] of orden.entries()) {
    if (Math.abs(centro(c) - altura) > margen) return { ok: false, detalle: `"${c.nombre}" cayó a otra fila con ${m.ancho} px de ancho` };
    if (c.izquierda < -0.5 || c.derecha > m.ancho + 0.5) return { ok: false, detalle: `"${c.nombre}" se sale de la pantalla de ${m.ancho} px (va de ${Math.round(c.izquierda)} a ${Math.round(c.derecha)})` };
    const [w, h] = [c.derecha - c.izquierda, c.abajo - c.arriba];
    if (w < 43.5 || h < 43.5) return { ok: false, detalle: `"${c.nombre}" mide ${Math.round(w)} x ${Math.round(h)} px con ${m.ancho} px de ancho (el mínimo es de 44)` };
    const antes = orden[i - 1];
    if (antes && antes.derecha > c.izquierda + 0.5) return { ok: false, detalle: `"${antes.nombre}" pisa ${Math.round(antes.derecha - c.izquierda)} px a "${c.nombre}" con ${m.ancho} px de ancho` };
  }
  if (m.conMas) {
    if (m.lista.length === 0) return { ok: false, detalle: `Más no mostró ningún renglón con un toque, con ${m.ancho} px de ancho` };
    const mal = m.lista.find((c) => c.abajo - c.arriba < 43.5 || c.izquierda < 0 || c.derecha > m.ancho);
    if (mal) return { ok: false, detalle: `en la lista de Más, "${mal.nombre}" mide menos de 44 px de alto o se sale de la pantalla de ${m.ancho} px` };
  }
  return { ok: true, detalle: `${orden.length} cosas en una fila con ${m.ancho} px de ancho${m.conMas ? ` y ${m.lista.length} renglones en Más` : ""}` };
}
