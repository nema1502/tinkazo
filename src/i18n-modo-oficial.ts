import deployments from "./stellar/deployments.json";

/**
 * Los textos que cambian cuando existe el modo Oficial. Mientras `deployments.json` no tenga contrato en la red real
 * (`mainnet: null`, como antes del 11 de noviembre de 2026) el sitio dice lo que decía: no hay otro modo del cual distinguir "Prueba", y
 * "En el modo Prueba, guardá…" le haría pensar a quien lee que existe uno. `i18n.ts` los pone encima del diccionario
 * solo si hay modo Oficial; las claves de este archivo son las que ya existían, con el texto de hoy en `i18n.ts`.
 * La excepción es `cuentaPideGoogle`: `i18n.ts` la aplica solo con Oficial activo, porque en Prueba sigue valiendo la frase común.
 * Los textos que solo existen para el modo Oficial (la hoja, los avisos, la confirmación) están en `i18n.ts`.
 *
 * Cuando se agregue el contrato real, en el mismo commit, el texto del HTML de seis páginas pasa a ser el de este
 * archivo (es lo que se ve antes de que cargue el JavaScript y lo que leen los buscadores):
 * - `index.html`, la respuesta `data-i="faq3a"`;
 * - `precios.html`, el párrafo `data-i="nextBody"`;
 * - `terminos.html`, los puntos `data-i="tmMore3"`, `data-i="tmMore4"` y `data-i="tmPatrocinio"` y el párrafo
 *   `data-i="tmQ4B"`;
 * - `sorteo-verificable.html`, el punto `data-i="verifN3"`;
 * - `como-funciona.html`, el punto `data-i-html="cfDura3"`, el párrafo `data-i-html="cfCostoB"` y la celda
 *   `data-i="cfG4b"`;
 * - `seguridad.html`, el punto `data-i="sgLimit3"`.
 * Quién paga la comisión de la red cambia con el modo (`nextBody`, `faq3a`, `cfCostoB` y `tmPatrocinio`): en Prueba
 * la cubre Tinkazo; en Oficial, la cubre Tinkazo mientras te queden sorteos oficiales y quien entra con su propia
 * billetera la paga de su cuenta. Esas claves, `prNote` (`precios.html`) y `rulF3B` (`ruleta-de-nombres.html`) dicen
 * también el regalo de quien organiza: los primeros 3 sorteos oficiales son gratis y para más se usa un cupón, así que
 * nadie necesita un cupón para entrar a Oficial. `tmPatrocinio` dice además que el regalo es una vez por persona y que
 * vale 60 días, y `tmMore1` (`terminos.html`) qué guarda el servicio al darlo y al canjear un cupón, y qué no. El HTML
 * de esas páginas trae los mismos textos. Como los ve cualquiera que abra el sitio, la publicación de producción exige
 * el paso de la cuenta en el build (`VITE_ALTA=1`, ver `stellar/alta-build.ts`), y la que abre en Oficial no sale si
 * esas páginas vuelven a pedir el cupón de tu evento (`FRASES_CUPON_DE_ENTRADA` en `alta-textos-con-cobro.ts`).
 * `revision-textos.test.ts` falla hasta que estén, y dice cuál falta, pero solo mira `data-i`: el de `cfDura3`, que es
 * `data-i-html`, lo avisa `seo.test.ts`. Las claves de la ventana de entrar (`loginTestnet`, `cuentaPideGoogle` y las `guest…`) no están
 * en ningún HTML. Las pruebas que dependen de estos textos (`revision-textos.test.ts`, `i18n.test.ts`,
 * `ui/compartir.test.ts` y `evento-modo.test.ts`) ya los toman del diccionario o miran `HAY_MODO_OFICIAL`: no hay
 * que tocarlas.
 */

/**
 * Si la lista oficial ya tiene contrato en la red real. Es la misma regla que `hayModoOficial` de
 * `stellar/config.ts`, leída directo de la lista para que el diccionario no dependa de la configuración entera.
 */
export const HAY_MODO_OFICIAL: boolean = !!(deployments as unknown as { mainnet?: { contractId?: string } | null }).mainnet?.contractId;

export const TEXTOS_MODO_OFICIAL: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    tmMore4: "Vigentes desde el 16 de diciembre de 2026, cuando sumamos la pregunta de si confiaste en el resultado, después de comprobarlo. El 16 de diciembre de 2026 habíamos sumado el aviso que la página nos manda sola cuando algo falla. El 11 de noviembre de 2026 habíamos sumado el modo Oficial y, en ese modo, la llave de las cuentas que entran con Google pasó a protegerla Turnkey. Antes se habían sumado el servicio que cubre la comisión y cuenta los sellos de cada cuenta, el conteo sin saber quién es de los pasos del sorteo, el logo de la comunidad, el formulario para opinar y las rondas de ejemplo de los stands. Si cambian, cambia esta página, con su fecha.",
    netTest: "Prueba",
    netTestHint: "Para probar con calma. Funciona igual y se puede comprobar, pero Stellar borra esa red cada tanto.",
    netMainHint: "Para los sorteos que cuentan. El sello queda registrado en Stellar y cualquiera puede rehacer la cuenta con el comprobante.",
    fundTag: "Prueba",
    fundBody: "Para sellar hace falta un poco de saldo. En Prueba es dinero de prueba: pedila acá y seguís.",
    fundFoot: "No vale nada: solo sirve en Prueba, para probar.",
    nextBody: "Al cerrar la lista, se sella antes de que exista el número que decide, y cualquier cambio posterior se nota. El costo de sellar lo paga Tinkazo en el modo Prueba, y también en el modo Oficial mientras te queden sorteos oficiales. Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre. En el modo Oficial, quien entra con su propia billetera paga la comisión de la red, que es de centavos. En el modo Prueba, guardá el comprobante de tus sorteos, porque sirve para volver a comprobarlos aunque la red de prueba se borre, cosa que pasa cada tanto.",
    faq3a: "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre. Si organizás una campaña con premios en dólares digitales, pagás una comisión. Los precios están en la página Precios. En el modo Oficial, Tinkazo cubre la comisión de la red mientras te queden sorteos oficiales. En ese modo, quien entra con su propia billetera la paga de su cuenta.",
    cfCostoB: 'Grabar cada sorteo en la red tiene un costo. Lo cobra la red, no Tinkazo, y casi todo es renta de almacenamiento: cambia con el uso de la red. En el modo Prueba lo paga Tinkazo. En el modo Oficial lo paga Tinkazo mientras te queden sorteos oficiales, y quien entra con su propia billetera lo paga de su cuenta. Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre. Las cifras medidas, con su fecha, están en <a href="https://github.com/nema1502/tinkazo/blob/main/docs/deployments.md" target="_blank" rel="noopener">docs/deployments.md</a>.',
    tmPatrocinio: "En el modo Prueba, Tinkazo cubre la comisión que cobra la red por sellar y sortear. Puede haber un tope por cuenta y por mes. Si se agota, se puede pagar con la propia cuenta o esperar a que vuelva. Si hay tope, para llevar la cuenta el servicio guarda cuántos sellos y sorteos hizo cada cuenta, sin nombres ni listas. En el modo Oficial, Tinkazo cubre esa comisión mientras te queden sorteos oficiales. En ese modo, quien entra con su propia billetera la paga de su cuenta. Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre. Los 3 sorteos oficiales gratis se dan una sola vez por persona y valen 60 días desde que los recibís.",
    tmMore1: "No hay publicidad ni rastreadores que te sigan de un sitio a otro. En un sorteo común, la lista y los nombres que viajan cifrados con la clave del enlace no quedan en ninguna base que podamos leer. Si te anotás con tu cuenta de Google y la pantalla lo dice, guardamos tu correo, tu nombre y tu foto, como cuenta el recuadro Si te anotás con tu cuenta de Google, más arriba. Durante un sorteo el sitio pide afuera el número que publica un faro público y, si tenés cuenta, lo que hace falta de la red Stellar, de Pollar y de nuestro servicio que cubre la comisión, que corre en Cloudflare. Para cuidar el saldo con que Tinkazo la paga, ese servicio anota los sellos de cada cuenta, con la hora y la huella de la lista. No guarda la lista, nombres ni direcciones IP. Al compartir o mostrar en grande, se guarda en Cloudflare una copia cifrada del comprobante, que incluye la lista. La clave va solo en el enlace y no nos llega, así que no podemos leerla. En una campaña de empresa, lo que se guarda de cada persona (una huella, la cuenta y el nombre cifrado hasta que se cierran los premios) está en el recuadro Lo que se guarda en una campaña, más arriba, y Tinkazo cobra un costo del servicio, que paga la empresa antes de abrir la inscripción y que nunca sale de quien participa. Para darte tus 3 sorteos oficiales gratis una sola vez, ese servicio confirma tu sesión con Pollar y guarda el identificador que Pollar le da a tu cuenta, tu dirección pública, cuándo los recibiste y cuántos te quedan. No guarda tu correo ni tu nombre. Si canjeás un cupón de evento, ese servicio confirma tu sesión con Pollar y guarda el identificador que Pollar le da a tu cuenta, tu dirección pública, el evento y una huella del cupón, la hora del canje y cuántos sorteos oficiales te quedan. No guarda tu correo, tu nombre, la llave de tu sesión ni el código del cupón. Los topes por dirección IP se cuentan en memoria, y la dirección nunca se escribe en disco ni en registros.",
    prNote: "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre.",
    rulF3B:
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre. " +
      "Si organizás una campaña con premios en dólares digitales, pagás una comisión, como dice la página Precios.",
    verifN3: "En el modo Prueba, guardá el comprobante de tus sorteos: sirve para volver a comprobarlos aunque la red de prueba se borre, cosa que pasa cada tanto.",
    tmMore3: "Tinkazo es código abierto (MIT) y se ofrece tal cual, sin garantías. En el modo Prueba, guardá el comprobante de tus sorteos, que sirve para volver a comprobarlos aunque la red de prueba se borre, cosa que pasa cada tanto. Si algo falla a mitad de un sorteo, cualquiera lo rehace con la lista y el número del sorteo: para eso están las reglas, escritas paso a paso.",
    vFinishNoWallet: "Para finalizarlo hace falta Varial (antes Freighter) o la cuenta de prueba del modo Prueba.",
    vVerdictOkChainDetailTest: "Lo rehicimos acá y coincide con lo que quedó grabado en el contrato. Está en el modo Prueba, que se borra entero cada tanto: hasta que eso pase, cualquiera puede leer ese registro.",
    vVerdictMissingDetail: "Las cuentas cierran, pero el contrato no tiene registrado este sorteo. Puede ser un sorteo del modo Prueba ya borrado (ese modo se borra entero cada tanto), un registro archivado o un número que no existe. Para comprobarlo en el historial de Stellar hace falta el código de la transacción del sello, y los enlaces más antiguos no lo traen. Sin ese registro, nadie atestigua que esta sea la lista sellada.",
    vVerdictOkHistoryDetailTest: "{m}. Se comprobó con su historial público de Stellar: el sello es del {f} (código {c}) y el número público salió después. Lo rehicimos acá y da el mismo nombre, así que nadie pudo elegir el resultado. El número de sorteo que trae el enlace no se puede comprobar por este camino: el sorteo se reconoce por esa fecha y ese código. Está en el modo Prueba, que se borra entero cada tanto.",
    evDetalleOkTest: "Todos cuadran con lo que quedó sellado en Stellar: la lista, el número público y el ganador. Están en el modo Prueba, que se borra entero cada tanto.",
    fotoPrueba: "Prueba",
    acctNetTest: "Prueba",
    acctNetMain: "Oficial",
    cfDura3: "<b>El modo Prueba:</b> sus sorteos van a la red de prueba, que Stellar borra entera cada tanto, con los sellos y sus horas. Tu comprobante sigue sirviendo para rehacer la cuenta, pero nadie podrá confirmar la hora del sello. Los del modo Oficial van a la red principal, que Stellar no reinicia.",
    sgLimit3: "Lo que el contrato guarda tiene alquiler: si nadie lo extiende, la entrada se archiva y deja de leerse hasta que alguien la restaure pagando. Y los sorteos del modo Prueba están en la red de prueba, que Stellar borra entera cada tanto: ahí sí se pierde el registro y el veredicto deja de ser verde.",
    loginTestnet: "Prueba",
    cuentaPideGoogle: "Para sortear con tu lista, entrá con Google y dejá tu cuenta lista.",
    guestHint: "El navegador te arma una cuenta del modo Prueba y le pone fondos de prueba. No instalás nada.",
    guestReady: "Cuenta de prueba lista y con fondos de prueba.",
    guestTestnetOnly: "La cuenta de prueba solo funciona en el modo Prueba.",
    cfG4b: "Con Google, Pollar (en el modo Oficial, con Turnkey). Con Varial (antes Freighter), tu extensión. Con la cuenta de prueba, tu navegador",
    tmQ4B: "Si conectás una cuenta, su dirección pública queda registrada como la de quien organizó el sorteo: es pública a propósito, para que cada sorteo tenga dueño. Si entrás con Google, Pollar recibe tu nombre, tu correo y tu foto, y se ocupa de la llave de tu cuenta: en el modo Prueba la guarda Pollar, y en el Oficial la protege Turnkey, el servicio de llaves que usa Pollar. Tinkazo nunca la ve. En este navegador quedan tus preferencias, como el idioma, el sonido y el ritmo del show. También quedan el historial de tus sorteos con sus listas, que se borra desde el sitio, y la lista que estás armando, solo en esa pestaña y hasta que la sellás. Por último, quedan los enlaces cortos que armaste o abriste acá, tu logo, si subiste uno, la campaña que estás armando en la página para armar campañas, que se borra con Empezar de nuevo, la marca de qué sorteos ya respondiste en la pregunta de si confiaste en el resultado, sin tu respuesta, y la llave de la cuenta de prueba si la usás.",
  },
  en: {
    netTest: "Test",
    netTestHint: "For trying things calmly. Everything works the same and can be checked, but Stellar wipes that network from time to time.",
    netMainHint: "For the draws that count. The seal stays recorded on Stellar and anyone can redo the math with the receipt.",
    fundTag: "Test",
    fundBody: "Sealing costs a little. In Test it is test money: ask for it here and carry on.",
    tmMore4: "In effect since December 16, 2026, when we added the question about whether you trusted the result, after checking it. On December 16, 2026 we had added the report the page sends us by itself when something fails. On November 11, 2026 we had added Live mode and, in that mode, the key of accounts that sign in with Google became protected by Turnkey. Before that came the service that covers the network charge and counts each account's seals, counting the steps of a draw without knowing who takes them, the community logo, the feedback form and the sample rounds for booths. If they change, this page changes, with its date.",
    fundFoot: "It's worth nothing: it only works in Test, for trying things out.",
    nextBody: "When you close the list, it is sealed before the number that decides exists, and any later change shows up. Tinkazo pays the cost of sealing in Test mode, and in Live mode too while you have Live draws left. Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free. In Live mode, if you sign in with your own wallet, you pay the network's charge, which is a few cents. In Test mode, keep the receipts of your draws, because they let anyone check them again even if the test network gets wiped, which happens from time to time.",
    faq3a: "Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free. If you run a campaign with prizes in digital dollars, you pay a fee. The prices are on the Pricing page. In Live mode, Tinkazo covers the network's charge while you have Live draws left. In that mode, if you sign in with your own wallet, you pay it from your account.",
    cfCostoB: 'Recording each draw on the network has a cost. The network charges it, not Tinkazo, and almost all of it is storage rent: it changes with how much the network is used. In Test mode Tinkazo pays it. In Live mode Tinkazo pays it while you have Live draws left, and if you sign in with your own wallet, you pay it from your account. Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free. The measured figures, with their dates, are in <a href="https://github.com/nema1502/tinkazo/blob/main/docs/deployments.md" target="_blank" rel="noopener">docs/deployments.md</a>.',
    tmPatrocinio: "In Test mode, Tinkazo covers the charge the network makes for sealing and drawing. There may be a cap per account per month. If it runs out, you can pay with your own account or wait for it to come back. If there is a cap, to keep count the service stores how many seals and draws each account has made, with no names or lists. In Live mode, Tinkazo covers that charge while you have Live draws left. In that mode, if you sign in with your own wallet, you pay it from your account. Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free. The 3 free Live draws are given only once per person and last 60 days from when you get them.",
    tmMore1: "No ads and no trackers that follow you from site to site. In a regular draw, the list and the names that travel encrypted with the link's key are not kept in any database we can read. If you sign up with your Google account and the screen says so, we keep your email, name and photo, as the box If you sign up with your Google account above explains. During a draw the site fetches the number a public beacon publishes and, if you have an account, what it needs from the Stellar network, from Pollar and from our service that covers the network charge, which runs on Cloudflare. To protect the balance Tinkazo pays it from, that service records each account's seals, with the time and the fingerprint of the list. It doesn't store the list, names or IP addresses. When you share or show it big, an encrypted copy of the receipt, which includes the list, is stored on Cloudflare. The key travels only in the link and never reaches us, so we can't read it. In a company campaign, what is kept about each person (a fingerprint, the account and the name encrypted until the prizes are closed) is in the box What a campaign keeps above, and Tinkazo charges a service fee: the company pays it before sign-up opens and it never comes out of the people taking part. To give you your 3 free Live draws only once, that service checks your session with Pollar and stores the identifier Pollar gives your account, your public address, when you got them and how many you have left. It doesn't store your email or your name. If you redeem an event coupon, that service checks your session with Pollar and stores the identifier Pollar gives your account, your public address, the event and a fingerprint of the coupon, the time you redeemed it and how many Live draws you have left. It doesn't store your email, your name, your session key or the coupon code. The limits per IP address are counted in memory, and the address is never written to disk or to logs.",
    prNote: "Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free.",
    rulF3B:
      "Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free. " +
      "If you run a campaign with prizes in digital dollars, you pay a fee, as the Pricing page says.",
    verifN3: "In Test mode, keep the receipt of your draws: it lets anyone check them again even if the test network gets wiped, which happens from time to time.",
    tmMore3: "Tinkazo is open source (MIT) and provided as is, without warranty. In Test mode, keep the receipt of your draws, because it lets anyone check them again even if the test network gets wiped, which happens from time to time. If something breaks in the middle of a draw, anyone can run it again with the list and the draw number: that is what the written, step-by-step rules are for.",
    vFinishNoWallet: "Finishing it needs Varial (formerly Freighter), or the test account from Test mode.",
    vVerdictOkChainDetailTest: "We ran it again here and it matches what the contract recorded. It is in Test mode, which gets wiped from time to time: until that happens, anyone can read that record.",
    vVerdictMissingDetail: "The math adds up, but the contract has no record of this draw. It may be a draw from Test mode that was already wiped (that mode gets wiped from time to time), an archived record or a number that doesn't exist. To check it against Stellar's history you need the code of the seal transaction, and older links don't carry it. Without that record, nobody vouches that this is the sealed list.",
    vVerdictOkHistoryDetailTest: "{m}. It was checked against its public history on Stellar: the seal is from {f} (code {c}) and the public number came out after it. We ran it again here and got the same name, so nobody could pick the result. The draw number in the link can't be checked this way: the draw is recognized by that date and that code. It is in Test mode, which gets wiped from time to time.",
    evDetalleOkTest: "All of them match what was sealed on Stellar: the list, the public number and the winner. They are in Test mode, which gets wiped from time to time.",
    fotoPrueba: "Test",
    acctNetTest: "Test",
    acctNetMain: "Live",
    cfDura3: "<b>Test mode:</b> its draws go to the test network, which Stellar wipes from time to time, seals and their times included. Your receipt still lets anyone redo the math, but nobody will be able to confirm the seal time. Live mode draws go to the main network, which Stellar does not reset.",
    sgLimit3: "What the contract stores pays rent: if nobody extends it, the entry is archived and stops being readable until someone pays to restore it. And Test mode draws are on the test network, which Stellar wipes from time to time: there the record is lost and the verdict is no longer green.",
    loginTestnet: "Test",
    cuentaPideGoogle: "To draw with your list, sign in with Google and get your account ready.",
    guestHint: "The browser makes you a Test mode account and funds it with test money. Nothing to install.",
    guestReady: "Test account ready, with test money.",
    guestTestnetOnly: "The test account only works in Test mode.",
    cfG4b: "With Google, Pollar (in Live mode, through Turnkey). With Varial (formerly Freighter), your extension. With the test account, your browser",
    tmQ4B: "If you connect an account, its public address is recorded as the organizer of the draw: public on purpose, so every draw has an owner. If you sign in with Google, Pollar receives your name, email and photo, and takes care of your account's key: in Test mode Pollar holds it, and in Live mode it is protected by Turnkey, the key service Pollar uses. Tinkazo never sees it. This browser keeps your preferences, like language, sound and the show's pace. It also keeps the history of your draws with their lists, which you can delete from the site, and the list you're putting together, only in that tab and until you seal it. Finally, it keeps the short links you made or opened here, your logo, if you uploaded one, the campaign you are putting together on the campaign page, which is cleared with Start over, the mark of which draws you already answered in the question about whether you trusted the result, without your answer, and the key of the test account if you use it.",
  },
};
