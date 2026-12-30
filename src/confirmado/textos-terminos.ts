/**
 * Lo que dicen los Términos de verificar la cuenta (#849), aparte del diccionario grande de `i18n.ts`: ese lo baja toda la herramienta y este bloque sale
 * solo en `terminos.html` y solo prendido, así que sus claves no le suman nada a quien sortea. El armado los suma al diccionario con que arma las páginas
 * (`diccionarioConLaCuenta` en `en-el-build.ts`). Sin imports: lo lee también `vite.config.ts`.
 */
export const TEXTOS_DE_LOS_TERMINOS: Record<"es" | "en", Record<string, string>> = {
  es: {
    tmVerT: "Si verificás tu cuenta",
    tmVerA: "Si organizás sorteos podés verificar tu cuenta, con tu documento y una selfie. Es opcional y desde los 18 años. Nunca hace falta para sortear, anotarte, ganar ni comprobar.",
    tmVerB: "Lo revisa Didit, una empresa que se dedica a eso, en su propia página. Didit recibe la foto de tu documento, la selfie y datos de tu conexión y de tu aparato, como tu dirección IP. De Tinkazo recibe el nombre que escribiste, para compararlo, y no recibe tu cuenta ni tu correo. Apenas hay un resultado le pedimos que borre todo, y seguimos pidiéndolo hasta que contesta que ya no está.",
    tmVerC: "Tinkazo no descarga ni guarda tus fotos, el número de tu documento ni tu fecha de nacimiento. Guarda, junto a tu cuenta, que salió bien y qué día, el nombre que escribiste, cómo querés mostrarlo, y qué aceptaste y cuándo. Eso dura hasta que lo borrás.",
    tmVerD: "Tu nombre se ve solo si vos lo elegís. Con tu sí, y con el día desde el que tu cuenta está verificada, lo puede ver cualquiera que abra el comprobante de un sorteo tuyo, la página de tu evento o la de anotarse, o que tenga la dirección pública de tu cuenta. También sale en la imagen del sello, que manda o baja quien abre el comprobante.",
    tmVerE: "En Tu cuenta lo dejás de mostrar o lo borrás cuando quieras. Borrar tu nombre deja que salió bien y el día. Borrar todo saca también eso. Lo que ya se mandó o se bajó no se puede borrar. Si no podés entrar, escribinos a hola@tinkazo.app.",
    tmVerF: "Para que nadie verifique una cuenta con el nombre de otra persona, comparamos desde qué conexión entraste a Tinkazo y desde cuál se sacaron las fotos. De esas conexiones guardamos solo códigos. El de comparar se borra al terminar. El que frena abusos, al cambiar el día. Si no salió bien, borramos el nombre, y el motivo, por ejemplo que es desde los 18, queda junto a tu cuenta durante 30 días o hasta que borres todo. Aparte, hasta fin de mes queda un código que cuenta tus intentos, y ese no se va al borrar todo. Tu navegador recuerda si dijiste Ahora no y si ya volviste de Didit.",
    tmVerG: "Una cuenta verificada dice quién organiza. No es una garantía de Tinkazo sobre el premio ni sobre esa persona. Esto vale desde el {dia-de-verificar}.",
  },
  en: {
    tmVerT: "If you verify your account",
    tmVerA: "If you run draws you can verify your account, with your ID and a selfie. It's optional and for ages 18 and up. You never need it to run a draw, sign up, win or check a result.",
    tmVerB: "Didit, a company that does just that, checks it on its own page. Didit receives the photo of your ID, the selfie and data about your connection and your device, like your IP address. From Tinkazo it receives the name you typed, to compare it, and not your account or your email. As soon as there is a result we ask it to delete everything, and we keep asking until it answers that it's gone.",
    tmVerC: "Tinkazo doesn't download or keep your photos, your ID number or your date of birth. It keeps, next to your account, that it passed and on what day, the name you typed, how you want to show it, and what you agreed to and when. That stays until you delete it.",
    tmVerD: "Your name shows only if you choose so. With your yes, and with the day since your account is verified, it can be seen by anyone who opens the receipt of one of your draws, your event page or the sign-up page, or who has the public address of your account. It's also in the image of the seal, which anyone who opens the receipt can send or download.",
    tmVerE: "In Your account you can stop showing it or delete it whenever you want. Deleting your name leaves that it passed and the day. Deleting everything removes that too. What was already sent or downloaded can't be deleted. If you can't get in, write to us at hola@tinkazo.app.",
    tmVerF: "So nobody can verify an account with someone else's name, we compare the connection you used to enter Tinkazo with the one used to take the photos. We keep only codes for those connections. The one to compare is deleted when it's done. The one that stops abuse, when the day changes. If it didn't pass, we delete the name, and the reason, for example that it's for ages 18 and up, stays next to your account for 30 days or until you delete everything. Separately, a code that counts your attempts stays until the end of the month, and deleting everything doesn't remove it. Your browser remembers if you said Not now and if you already came back from Didit.",
    tmVerG: "A verified account says who runs the draw. It's not a guarantee from Tinkazo about the prize or about that person. This applies from {dia-de-verificar}.",
  },
};
