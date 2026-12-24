import { dolaresEnTexto, porcentajeEnTexto } from "../campana/comision-cuenta";
import { getLang, type Textos } from "../idioma";
import { comisionDelBuild } from "../stellar/comision-config";
import { costoDelPremio, hayCostoDelPremio, montoConMoneda } from "../stellar/costos-config";
import { costoDelRetiro } from "../stellar/retiro-config";
import { entornoDelBuild } from "../stellar/venta-piloto";
import { deEncima } from "./portada";

/**
 * El portugués de Brasil (#673).
 *
 * Vive aparte del diccionario grande y se baja solo cuando alguien lo elige o su navegador está en portugués: quien lee en
 * español o en inglés no carga nada de esto. `portada.ts` lo pone encima del español mientras la portada está a la vista, así que
 * una clave que falta acá se lee en español. La herramienta y las demás páginas, aunque usen la misma clave, siguen enteras en
 * español.
 *
 * Cómo se escribe está en docs/marca.md: sorteio, tratamiento de você y las mismas reglas del español y del inglés.
 */
export const PT: Readonly<Record<string, string>> = {
  // El botón del idioma. Lleva PT porque es lo que se ve: quien maneja la página con la voz dice lo que lee.
  langBtn: "Idioma: Português (PT)",

  // El buscador y la pestaña.
  titPortada: "Tinkazo: sorteio verificável para eventos e aulas",
  descPortada:
    "Faça o sorteio do seu evento ou da sua aula com roleta de nomes e outros jogos no telão. Qualquer pessoa confere o resultado. Participar é grátis, sempre.",

  // La cabecera, el menú y la cuenta.
  navSortear: "Sortear",
  navMis: "Meus sorteios",
  navEmpresas: "Para empresas",
  navEmpresasC: "Empresas",
  navMas: "Mais",
  navJuegos: "Jogos",
  navComo: "Como funciona",
  navComoUsa: "Como usar",
  navCuenta: "Minha conta",
  cuentaEntrar: "Entrar",
  cuentaEntrarAria: "Entrar com a sua conta",
  cuentaRetomando: "Voltando…",
  gateRetomando: "Voltando para a sua conta…",
  connecting: "Conectando…",
  loginTerminando: "Terminando de entrar…",
  cuentaViaGoogle: "Você entrou com o Google",
  cuentaViaCorreo: "Você entrou com o seu e-mail",
  cuentaViaCorreoC: "E-mail",
  cuentaViaPrueba: "Conta de teste",
  cuentaViaPruebaC: "Visitante",
  cuentaTuya: "Sua conta",
  cuentaCorreo: "E-mail",
  cuentaAria: "Sua conta: {n}. {v}. Abrir o painel da conta.",
  cuentaAriaSola: "Sua conta: {n}. Abrir o painel da conta.",

  // El modo, al lado de la cuenta.
  netTest: "Teste",
  netMain: "Oficial",
  netTestHint: "Em Teste o sorteio é igualmente justo, mas o registro é apagado de tempos em tempos.",
  netMainHint: "Em Oficial fica registrado e qualquer pessoa confere.",
  grifoOffTag: "sem saldo de teste",
  grifoOffHint: "O saldo de teste está desligado nesta sessão (?grifo=0): nenhuma conta recebe XLM de presente. Para ligar de novo, abra o site com ?grifo=1.",
  sealModeOtraRed: "A sua carteira está em outra rede: assim não dá para selar em {modo}.",

  // La primera pantalla.
  h1: 'Sorteios <span class="hl"><span class="hl-t">justos</span></span>, no telão.',
  lead: "Cole a sua lista e veja quem ganha.",
  ctaHero: "Entrar e sortear grátis",
  ctaGoogle: "Entrar com o Google e sortear grátis",
  ctaGo: "Ir para o sorteio",
  ctaOtras: "Outras formas de entrar",
  entrarTerminos: 'Ao entrar, você aceita os <a href="/terminos.html">termos</a>.',
  ctaJusto: "Como sei que é justo?",
  ctaDemo: "Ver uma demo",
  builtOn: "Feito com",

  // Las tres puertas.
  ptListaT: "Veja como é",
  ptListaB: "Um sorteio de exemplo no telão.",
  ctaEnsayo: "Testar com um exemplo",
  ptStandT: "Para o seu estande ou a sua feira",
  ptStandB: "As pessoas entram pelo celular e assistem à rodada.",
  ctaStand: "Testar no meu estande",
  peMarca: "Sua marca",
  peLugar: "Seu evento",
  peRotulo: "Exemplo",
  pePremioN: "3 prêmios de",
  pePremioM: "40 dólares digitais",
  peEstado: "Aberta",
  peGente: "Participar é grátis",
  ptEmpresaT: "Para a sua empresa",
  ptEmpresaB: "Um prêmio em dólares digitais para o seu público. Participar é grátis.",
  ptEmpresaA: "Montar uma campanha",

  // Los tres pasos.
  howTitle: "Como funciona?",
  s1t: "Traga a sua lista",
  s1c: "Cole os nomes ou envie a lista do Luma.",
  pasoMas: "Mais detalhes",
  s1b: "Você cola os nomes, ou envia o arquivo do Luma ou do Excel. Os participantes não instalam nada nem criam conta, e para conferir o resultado também não precisam de nada. Só é preciso entrar com o Google em dois casos: para cadastrar a sua equipe em um evento com cupom (o cupom vai para essa conta) e para participar da campanha de uma empresa (cada pessoa participa uma única vez).",
  s2t: "Sele a lista",
  s2b: "Ela fica fechada antes do sorteio: ninguém consegue mudar nada sem que se perceba.",
  s3t: "Escolha o jogo",
  s3b: "Oito jogos para o show: todos dão o mesmo ganhador.",

  // El show.
  pjKicker: "O show",
  pjT: "Oito jogos. Nenhum decide nada.",
  pjB: "Feitos na Bolívia. Toque em um e veja o sorteio com uma lista de exemplo, sem conta. Todos mostram o mesmo resultado: muda o show, não quem ganha.",
  pjVer: "Ver demo",
  gameRace: "Corrida de lhamas",
  gameSapo: "Sapo",
  gameTrompo: "Pião",
  gamePinata: "Pinhata",
  gameWheel: "Roleta",
  gameGuajojo: "Guajojó",
  gameToborochi: "O Toborochi",
  gameBolillas: "Bolillas",

  // Por qué creerle.
  confKicker: "Por que confiar",
  confT: "Não precisa acreditar em mim: cada passo pode ser conferido.",
  conf1t: "Qualquer pessoa pode conferir",
  conf1b: "A lista é fechada antes do sorteio e o ganhador sai de um número que nem quem organiza nem o Tinkazo podem escolher. Pelo celular, qualquer pessoa refaz o sorteio e tem que chegar ao mesmo ganhador.",
  confVideo: "A lhaminha explica em 39 segundos, em espanhol: como funciona e como você mesmo pode conferir.",
  confMas: "Como funciona, passo a passo",
  confReal: "Veja um sorteio real, já conferido",

  // Para quién.
  usosKicker: "Para quem",
  usosT: "Para quando alguém precisa sortear.",
  uso1t: "Meetups e comunidades",
  uso1b: "O sorteio do final, com o projetor e todo mundo olhando. Você envia a lista do Luma e sorteia só entre quem veio.",
  uso2t: "Aulas e oficinas",
  uso2b: "Quem apresenta primeiro, quem leva o livro. Sem ninguém dizer que você escolheu do seu jeito.",
  uso3t: "Equipes de trabalho",
  uso3b: "Sorteie o presente de fim de ano ou a ordem dos turnos, com um resultado que qualquer pessoa confere.",
  uso4t: "Feiras e eventos",
  uso4b: "Prêmios para quem veio, sem papelada nem desconfiança. Participar é grátis, sempre.",

  // Las preguntas. La del costo no está acá: ver FRASES_DEL_COSTO.
  faqKicker: "Perguntas",
  faqT: "O que todo mundo pergunta",
  faq1q: "Alguém paga para participar?",
  faq1a: "Não. Nunca cobramos de quem participa, e os termos proíbem usar o Tinkazo em sorteios com entrada paga.",
  faq2q: "Os participantes precisam instalar algo?",
  faq2a: "Não. Só quem organiza entra com uma conta, com o Google e em dois passos. No sorteio, os participantes não instalam nada nem se cadastram, e para conferir o resultado também não precisam de nada: basta o link. Só é preciso entrar com o Google em dois casos: para cadastrar a sua equipe em um evento com cupom (o cupom vai para essa conta) e para participar da campanha de uma empresa (cada pessoa participa uma única vez).",
  faq3q: "Quanto custa?",
  faq5q: "O que fica guardado e onde?",
  faq5a: 'Os nomes nunca são publicados: ficam no seu aparelho e no comprovante que você compartilha. De cada sorteio fica só um registro público, em nome da sua conta e sem nomes. <a href="/como-funciona.html#que-se-guarda">O que fica guardado, em Como funciona</a>.',

  // El final.
  finT: "Vamos usar no seu próximo evento?",
  ctaEmpresa: "Você é uma empresa? Monte a sua campanha",

  // El pie.
  footL: "Tinkazo",
  footR: "Feito com ♥ na Bolívia",
  navPrecios: "Preços",
  navTerminos: "Termos",
  navFeedback: "Conte o que podemos melhorar",
  navMasPaginas: "Mais páginas",
  navHistoria: "História",
  navMarca: "Marca",
  navSeguridad: "Segurança",
  navMeetup: "Sorteio para meetup",
  navClase: "Sorteio na aula",
  navVerif: "Sorteio verificável",
  navRuleta: "Roleta de nomes",
  navEventos: "Sorteio para eventos",
  navCodigo: "Código",
  navInstagram: "Instagram",
};

/**
 * La respuesta de cuánto cuesta (`faq3a`), frase por frase.
 *
 * Lo que dice en español cambia con lo que está prendido al construir (los sorteos gratis por mes, la comisión, el costo de
 * retirar). Por eso no se escribe entera: se traduce cada frase que se conoce y, si aparece una sola que no está acá (un
 * precio nuevo, por ejemplo), la respuesta entera queda en español. Un precio viejo en portugués no puede quedar a la vista.
 */
export const FRASES_DEL_COSTO: Readonly<Record<string, string>> = {
  "Hoy es gratis para todos.": "Hoje é grátis para todos.",
  "Muy pronto publicamos los precios para quien organiza, y te avisamos antes de cobrar.":
    "Muito em breve publicamos os preços para quem organiza, e avisamos antes de cobrar.",
  "Participar y comprobar son gratis siempre.": "Participar e conferir são grátis, sempre.",
  "Organizá tus primeros 3 sorteos oficiales gratis.": "Organize os seus primeiros 3 sorteios oficiais grátis.",
  "Organizá gratis 5 veces cada mes, mientras haya lugar.": "Organize grátis 5 vezes por mês, enquanto houver vaga.",
  "Para más, usá un cupón.": "Para fazer mais, use um cupom.",
  "Para más, pagás cada sorteo que organizás.": "Para fazer mais, você paga cada sorteio que organizar.",
  "Participar y comprobar es gratis, siempre.": "Participar e conferir é grátis, sempre.",
  "Si organizás una campaña con premios en dólares digitales, pagás una comisión.":
    "Se você organizar uma campanha com prêmios em dólares digitais, paga uma comissão.",
  "Los precios están en la página Precios.": "Os preços estão na página Preços.",
  "En el modo Oficial, Tinkazo cubre la comisión de la red mientras te queden usos en Oficial.":
    "No modo Oficial, o Tinkazo cobre a comissão da rede enquanto você tiver usos no Oficial.",
  "En ese modo, quien entra con su propia billetera la paga de su cuenta.": "Nesse modo, quem entra com a própria carteira paga essa comissão com o saldo da própria conta.",
  "Si tu empresa sortea premios en dólares digitales, paga 2 % de los premios, con un mínimo de 1,50 dólares digitales, y 50 centavos por cada premio que se manda desde Tinkazo a quien gana.":
    "Se a sua empresa sorteia prêmios em dólares digitais, paga 2% dos prêmios, com um mínimo de 1,50 dólares digitais, e 50 centavos por prêmio enviado pelo Tinkazo a quem ganha.",
  "Participar, comprobar y recibir un premio son gratis siempre.": "Participar, conferir e receber um prêmio são grátis, sempre.",
  "Retirar cuesta 50 centavos.": "Sacar custa 50 centavos.",
};

/**
 * Las dos frases que dicen los costos cuando mandar un premio tiene el suyo, con los números de la configuración: los mismos que arma
 * la respuesta en español (`costo-del-retiro-portada.ts`). Sin un costo propio para el premio, ninguna, y valen las de arriba.
 */
export function frasesDeLosDosCostos(env: Record<string, unknown>): Record<string, string> {
  const retiro = costoDelRetiro(env);
  const premio = costoDelPremio(env);
  if (!hayCostoDelPremio(env) || retiro === null || premio === null) return {};
  const r = montoConMoneda(retiro, "es");
  const p = montoConMoneda(premio, "es");
  const c = comisionDelBuild(env);
  const minimo = c === null ? "" : dolaresEnTexto(c.minimo, "es");
  return {
    [`Retirar cuesta ${r}.`]: `Sacar custa ${r}.`,
    ...(c === null
      ? {}
      : {
          [`Si tu empresa sortea premios en dólares digitales, paga ${porcentajeEnTexto(c.pb, "es")} de los premios, con un mínimo de ${minimo} dólares digitales, y ${p} por cada premio que se manda desde Tinkazo a quien gana.`]:
            `Se a sua empresa sorteia prêmios em dólares digitais, paga ${porcentajeEnTexto(c.pb, "en")} dos prêmios, com um mínimo de ${minimo} dólares digitais, e ${p} por prêmio enviado pelo Tinkazo a quem ganha.`,
        }),
  };
}

/** Cada frase por su traducción, o `null` si falta la de alguna. Un punto adentro de un número no corta la frase. */
export function porFrases(es: string, frases: Readonly<Record<string, string>>): string | null {
  // Sin mirar hacia atrás en la expresión ni `Object.hasOwn`: los Safari viejos no los traen y este archivo no cargaría.
  const salida = es
    .split(/\.\s+/u)
    .map((f, i, todas) => (i < todas.length - 1 ? `${f}.` : f))
    .map((f) => (Object.prototype.hasOwnProperty.call(frases, f) ? frases[f] : undefined));
  return salida.every((f) => f !== undefined) ? salida.join(" ") : null;
}

/** Los textos en portugués para la página, con la respuesta del costo si se puede decir entera. */
export function textosPt(es: Textos, env: Record<string, unknown> = entornoDelBuild()): Textos {
  const costo = typeof es.faq3a === "string" ? porFrases(es.faq3a, { ...FRASES_DEL_COSTO, ...frasesDeLosDosCostos(env) }) : null;
  return costo === null ? PT : { ...PT, faq3a: costo };
}

const PORTUGUES = "pt-BR";
/** Los atributos que dicen qué clave pinta el texto de un elemento. */
const PINTADOS = "[data-i], [data-i-html]";
/** Lo que se arma en español dentro de la portada: la herramienta, el show, la barra de lo que sigue y el aviso de una campaña a medio armar. */
const EN_ESPANOL = ".app-only, #stadium, #siguiente, #cuenta-aviso, .cpo-panel";
/** Los elementos a los que se les puso `lang` acá, para sacárselo al cambiar. */
const marcados = new Set<Element>();
let vigia: MutationObserver | null = null;

function poner(el: Element, idioma: string): void {
  if (el.hasAttribute("lang")) return;
  el.setAttribute("lang", idioma);
  marcados.add(el);
}

/**
 * Dice en qué idioma está cada parte de la portada, para que el lector de pantalla no lea portugués con voz española ni al
 * revés. La página es portuguesa y lo que quedó en español lleva su propio `lang`. Sin portugués (`encima` vacío) saca todo lo
 * que puso.
 */
export function marcarIdiomas(encima: Textos | undefined): void {
  for (const el of marcados) el.removeAttribute("lang");
  marcados.clear();
  vigia?.disconnect();
  vigia = null;
  document.documentElement.lang = encima ? PORTUGUES : getLang();
  if (!encima) return;
  document.querySelectorAll(EN_ESPANOL).forEach((el) => poner(el, "es"));
  document.querySelectorAll<HTMLElement>(PINTADOS).forEach((el) => {
    poner(el, deEncima(el.dataset.i ?? el.dataset.iHtml, el) === undefined ? "es" : PORTUGUES);
  });
  // Las ventanas que se abren desde la portada (entrar, tu cuenta) están en español y cuelgan de la página.
  vigia = new MutationObserver((cambios) => {
    for (const c of cambios) for (const n of c.addedNodes) if (n instanceof Element) poner(n, "es");
  });
  vigia.observe(document.body, { childList: true });
}
