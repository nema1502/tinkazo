/**
 * La página del celular: `s.tinkazo.app/<id>#<clave>`.
 *
 * La sirve este mismo Worker, con su CSS y su JS adentro: abre rápido con mala
 * señal, no depende del sitio ni de Vercel y no necesita CORS. Mide menos de
 * 15 KB con compresión (se mide en `sala.test.ts`).
 *
 * Cifra el nombre en el celular con la clave del fragmento (AES-GCM, 16 bytes),
 * como los enlaces cortos: el fragmento no llega al servidor, así que el
 * servidor guarda bytes que no puede leer.
 *
 * Después de sumarse, el celular pregunta cada tanto qué dijo la pantalla (`src/ui/stand-avisa.ts` en el sitio): si la ronda empezó con
 * esta persona adentro o entra en la que sigue, si su nombre no está en la lista, y quién salió. También llega cifrado con esa clave, y
 * nunca antes que en la pantalla. Acá no se adivina nada: a quien no va a entrar lo nombra la pantalla (`no` en el anuncio).
 */

/** Las letras que no se ven y las que cambian el orden del texto: no entran en un nombre (`stripInvisiblesByLine` en el sitio). */
const INVISIBLES = "[\\\\u0000-\\\\u001f\\\\u007f-\\\\u009f\\\\u00ad\\\\u034f\\\\u061c\\\\u115f\\\\u1160\\\\u17b4\\\\u17b5\\\\u180b-\\\\u180f\\\\u200b-\\\\u200f\\\\u2028-\\\\u202f\\\\u205f-\\\\u206f\\\\u3164\\\\ufe00-\\\\ufe0f\\\\ufeff\\\\uffa0\\\\ufff9-\\\\ufffb]";

/**
 * El cifrado y la huella, en JavaScript plano: van dentro de la página y se prueban contra `src/sala/cifra.ts`.
 * Lo cifrado que se manda es `[1][IV de 12 bytes][cifrado]` en base64url. La huella es HMAC-SHA-256 del nombre
 * normalizado, con una llave derivada de la clave del QR, y se manda en base64url sin relleno.
 */
export const CIFRA_JS = `
function b64(u){var s="";for(var i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}
function deB64(s){var x=s.replace(/-/g,"+").replace(/_/g,"/");var bin=atob(x+"=".repeat((4-x.length%4)%4));var u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u}
async function cifrar(clave,texto){var raw=deB64(clave);if(raw.length!==16)throw new Error("clave");var k=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);var iv=crypto.getRandomValues(new Uint8Array(12));var ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:iv},k,new TextEncoder().encode(texto)));var out=new Uint8Array(13+ct.length);out[0]=1;out.set(iv,1);out.set(ct,13);return b64(out)}
async function descifrar(clave,dato){var u=deB64(dato);if(u[0]!==1||u.length<30)throw new Error("dato");var k=await crypto.subtle.importKey("raw",deB64(clave),"AES-GCM",false,["decrypt"]);return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:u.subarray(1,13)},k,u.subarray(13)))}
var INV_H=new RegExp("${INVISIBLES}","g");
function normalizarNombreParaHuella(s){return s.replace(INV_H,"").replace(/\\s+/g," ").trim().normalize("NFC").trim().toLowerCase()}
async function huellaNombre(clave,texto){var raw=deB64(clave);if(raw.length!==16)throw new Error("clave");var sep=new TextEncoder().encode("Tinkazo/sala/huella-de-nombre/v1");var material=new Uint8Array(sep.length+raw.length);material.set(sep);material.set(raw,sep.length);var derivada=new Uint8Array(await crypto.subtle.digest("SHA-256",material));var k=await crypto.subtle.importKey("raw",derivada,{name:"HMAC",hash:"SHA-256"},false,["sign"]);var h=await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(normalizarNombreParaHuella(texto)));return b64(new Uint8Array(h))}
`.trim();

/** Los textos, en los dos idiomas. «Sin tecnicismos»: nada de claves, cifrados ni servidores. */
export const TEXTOS = {
  es: {
    titulo: "Sumate a la ronda",
    guia: "Escribí tu nombre o apodo y aparece en la pantalla grande.",
    campo: "Tu nombre o apodo",
    boton: "Sumarme",
    entrando: "Entrando...",
    aviso: "Tu nombre se ve en la pantalla grande de este stand y, si salís, en el celular de los demás. Es una ronda de ejemplo, y se borra cuando cierran el QR o a las 10 horas. No hace falta cuenta ni aplicación.",
    terminos: "Términos",
    anotado: "Listo, te anotaste",
    listo: "Listo, ya estás en la ronda",
    listoB: "Dejá esta página abierta y mirá la pantalla grande. Si no te ves ahí, tocá Corregir mi nombre o avisale a quien atiende.",
    igual: "Ese nombre ya estaba en la lista. Si no sos vos, tocá Corregir mi nombre y sumá tu apellido.",
    corre: "Empezó tu ronda",
    cambioB: "El cambio vale desde la que sigue.",
    correB: "Mirá la pantalla grande y dejá esta página abierta. Cuando termine, acá dice quién salió.",
    sigue: "Entrás en la que sigue",
    sigueB: "Dejá esta página abierta y mirá la pantalla grande mientras tanto.",
    saliste: "Saliste vos",
    salisteB: "Avisale a quien atiende. Es una ronda de ejemplo.",
    salio: "Salió {quien}",
    salieron: "Salieron {quien}",
    salioB: "Si juegan otra, ya estás adentro. Dejá esta página abierta.",
    quizasT: "Empezó la ronda",
    quizasB: "Si tu nombre no está en la pantalla grande, avisale a quien atiende. Cuando termine, acá dice quién salió.",
    quizas: "Si sos vos, avisale a quien atiende.",
    yMas: "{n} más",
    nueva: "Ahora juega gente nueva",
    nuevaB: "Si querés jugar de nuevo, sumate otra vez.",
    otraVez: "Jugar otra vez",
    lugar: "Te estamos haciendo lugar",
    lugarB: "Dejá esta página abierta. En unos segundos entrás, sin tocar nada.",
    tardaT: "Todavía no entraste",
    tardaB: "Avisale a quien atiende, o probá otra vez.",
    llenaT: "No queda lugar en la sala",
    llenaB: "Avisale a quien atiende, y probá otra vez en un rato.",
    no: "Tu nombre no está en la lista",
    noB: "Tocá Corregir mi nombre o avisale a quien atiende.",
    seCerro: "El QR ya se cerró",
    seCerroB: "Lo que falta se ve en la pantalla grande.",
    sinSenal: "No hay señal. Mirá la pantalla grande.",
    hace: "Hacé el tuyo, gratis",
    ya: "Desde este celular te anotaste como {nombre}.",
    corregir: "Corregir mi nombre",
    cambiar: "Cambiar mi nombre",
    volver: "Volver sin cambiar nada",
    repetido: "Si ese nombre es el tuyo, ya estás en la ronda. Si es de otra persona, sumá tu apellido o un apodo.",
    correcciones: "Ya corregiste tu nombre varias veces. Pedile ayuda a quien atiende.",
    recuerda: "Este celular recuerda tu nombre hasta 12 horas para no anotarte dos veces.",
    sinRecuerdo: "Este celular no puede recordar tu nombre. Desde acá no vas a poder corregirlo después.",
    incompleto: "Este enlace está incompleto. Escaneá el QR de la pantalla otra vez.",
    cerrada: "Este QR ya se cerró. Pedí el nuevo en el stand.",
    llena: "La sala está llena. Avisale a quien atiende.",
    rapido: "Hay mucha gente sumándose. Esperá un momento y probá de nuevo.",
    red: "No hay conexión. Probá de nuevo en un momento.",
    vacio: "Escribí tu nombre o apodo, con dos letras o más.",
    enlace: "En la pantalla no se muestran enlaces. Escribí solo tu nombre.",
    tope: "Entran hasta 60 letras.",
    acortado: "Lo dejamos hasta la última palabra que entra. Tocá otra vez el botón para entrar así.",
    pesado: "Ese nombre no entra. Probá con uno más corto.",
    otroError: "No pudimos sumarte. Probá de nuevo.",
    lang: "es",
  },
  en: {
    titulo: "Join the round",
    guia: "Type your name or nickname and it shows up on the big screen.",
    campo: "Your name or nickname",
    boton: "Join",
    entrando: "Joining...",
    aviso: "Your name shows on the big screen of this booth and, if you are picked, on everyone else's phone. This is a sample round, and it is deleted when the QR is closed or after 10 hours. You need no account and no app.",
    terminos: "Terms",
    anotado: "Done, you have joined",
    listo: "Done, you are in the round",
    listoB: "Keep this page open and watch the big screen. If you don't see yourself there, tap Correct my name or tell whoever is running the booth.",
    igual: "That name was already on the list. If that is not you, tap Correct my name and add your last name.",
    corre: "Your round has started",
    cambioB: "The change counts from the next round.",
    correB: "Watch the big screen and keep this page open. When it ends, this page says who was picked.",
    sigue: "You are in the next round",
    sigueB: "Keep this page open and watch the big screen in the meantime.",
    saliste: "You were picked",
    salisteB: "Tell whoever is running the booth. This is a sample round.",
    salio: "{quien} was picked",
    salieron: "{quien} were picked",
    salioB: "If they play again, you are already in. Keep this page open.",
    quizasT: "The round has started",
    quizasB: "If your name is not on the big screen, tell whoever is running the booth. When it ends, this page says who was picked.",
    quizas: "If that is you, tell whoever is running the booth.",
    yMas: "{n} more",
    nueva: "New people are playing now",
    nuevaB: "If you want to play again, join once more.",
    otraVez: "Play again",
    lugar: "We are making room for you",
    lugarB: "Keep this page open. In a few seconds you are in, with nothing to tap.",
    tardaT: "You are not in yet",
    tardaB: "Tell whoever is running the booth, or try again.",
    llenaT: "There is no room left",
    llenaB: "Tell whoever is running the booth, and try again in a while.",
    no: "Your name is not on the list",
    noB: "Tap Correct my name or tell whoever is running the booth.",
    seCerro: "This QR is closed",
    seCerroB: "The rest shows on the big screen.",
    sinSenal: "There is no signal. Watch the big screen.",
    hace: "Make your own, free",
    ya: "From this phone, you joined as {nombre}.",
    corregir: "Correct my name",
    cambiar: "Change my name",
    volver: "Go back, change nothing",
    repetido: "If that name is yours, you are already in the round. If it belongs to someone else, add your last name or a nickname.",
    correcciones: "You've corrected your name several times. Ask whoever is running the booth for help.",
    recuerda: "This phone remembers your name for up to 12 hours so you don't join twice.",
    sinRecuerdo: "This phone cannot remember your name. You will not be able to correct it from here later.",
    incompleto: "This link is incomplete. Scan the QR on the screen again.",
    cerrada: "This QR is closed. Ask for the new one at the booth.",
    llena: "The room is full. Tell whoever is running the booth.",
    rapido: "Lots of people are joining. Wait a moment and try again.",
    red: "No connection. Try again in a moment.",
    vacio: "Type your name or nickname, two letters or more.",
    enlace: "Links are not shown on the screen. Type just your name.",
    tope: "Up to 60 letters fit.",
    acortado: "We kept every whole word that fits. Tap the button again to go in like this.",
    pesado: "That name does not fit. Try a shorter one.",
    otroError: "We couldn't add you. Try again.",
    lang: "en",
  },
} as const;

/** La página para una sala. El id solo se usa en el cliente, desde la dirección; no va escrito en el HTML. */
export function paginaCelular(): string {
  const t = JSON.stringify(TEXTOS).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<title>Tinkazo</title>
<style>
:root{--base:#fff6e9;--tinta:#191919;--tinta2:#4b4437;--campo:#fff;--suave:#f1e6d3;--canto:#cdbd9f;--mal:#b3261e;--zo:#c4287c}
@media(prefers-color-scheme:dark){
:root{--base:#171126;--tinta:#f6efe2;--tinta2:#d9d0bf;--campo:#221a33;--suave:#322843;--canto:#0f0a1c;--mal:#ff8a80;--zo:#ff5cb3}
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--base);color:var(--tinta);font:500 18px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
main{display:flex;flex-direction:column;width:100%;max-width:480px;min-height:100vh;min-height:100dvh;margin:0 auto;padding:max(16px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(20px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left))}
.marca{display:flex;align-items:center;gap:12px;margin:0 0 28px;font-weight:900;font-size:20px;letter-spacing:.06em;text-transform:uppercase}
.marca i{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:#ffc629;box-shadow:3px 3px 0 #ff5cb3;transform:rotate(-3deg)}
.marca svg{width:26px;height:26px;fill:#191919}
.marca b{color:var(--zo)}
h1{margin:0 0 12px;font-size:clamp(34px,11vw,48px);font-weight:900;line-height:1.02;letter-spacing:-.04em;text-wrap:balance;overflow-wrap:break-word}
h1:focus{outline:0}
h1.largo{font-size:clamp(24px,7.5vw,30px);line-height:1.12;letter-spacing:-.02em}
p{margin:0 0 14px}
label{display:block;font-weight:800;margin:18px 0 8px}
input{width:100%;min-height:68px;padding:12px 18px;border:3px solid var(--tinta);border-radius:20px;background:var(--campo);color:var(--tinta);box-shadow:0 6px 0 var(--canto);font:inherit;font-size:22px;font-weight:800}
button,.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:64px;margin-top:18px;padding:8px 18px 10px;border:0;border-radius:18px;background:#ff5cb3;color:#171126;box-shadow:0 7px 0 #a52f6e;font:inherit;font-weight:900;font-size:21px;line-height:1.15;text-align:center;text-decoration:none;cursor:pointer}
button:active,.btn:active{transform:translateY(5px);box-shadow:0 2px 0 #a52f6e}
button[disabled]{opacity:.6}
.suave{min-height:54px;background:var(--suave);color:var(--tinta);box-shadow:0 5px 0 var(--canto);font-size:18px;font-weight:800}
.suave:active{box-shadow:0 1px 0 var(--canto)}
.aviso{margin:20px 0 0;font-size:16px;color:var(--tinta2)}
#tm{display:inline-flex;align-items:center;min-width:48px;min-height:48px;color:var(--tinta);font-weight:800;text-decoration:none}
#msg{min-height:1.4em;margin:16px 0 0;font-weight:800}
#msg:empty{min-height:0;margin:0}
#msg.mal{color:var(--mal)}
#hy{font-weight:700;overflow-wrap:break-word}
#hecho[data-va=salio]:not(.nombre) #hy,#hecho[data-va=sigue]:not(.nombre) #hy,#hecho[data-va=corre]:not(.nombre) #hy{display:none}
#va{margin-bottom:10px}
#hecho{display:flex;flex-direction:column}
#hecho[data-va=saliste] #va{padding:20px 22px 12px;border-radius:22px;background:#ffd24d;color:#191919;box-shadow:0 8px 0 #a67c12}
#hecho[data-va=saliste] #hy{font-size:clamp(24px,8vw,34px);font-weight:900;line-height:1.1}
@media(prefers-reduced-motion:no-preference){#hecho[data-va=saliste] #va{animation:llega .5s cubic-bezier(.34,1.56,.64,1)}}
@keyframes llega{from{transform:scale(.8)}}
.oir{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
[hidden]{display:none!important}
:focus-visible{outline:3px solid var(--tinta);outline-offset:3px}
</style>
</head>
<body>
<main>
<p class="marca"><i aria-hidden="true"><svg viewBox="-1 -3 24 28" aria-hidden="true">
<rect x="2" y="11" width="16" height="7"/>
<rect x="15" y="3" width="4" height="10"/>
<rect x="14" y="0" width="8" height="4"/>
<rect x="20" y="-2" width="2" height="3"/>
<rect x="3" y="18" width="2.5" height="6"/>
<rect x="8" y="18" width="2.5" height="6"/>
<rect x="12.5" y="18" width="2.5" height="6"/>
<rect x="16" y="18" width="2.5" height="6"/>
<rect x="0" y="9" width="3" height="4"/>
</svg></i><span>Tinka<b>zo</b></span></p>
<section id="form">
<h1 id="t"></h1>
<p id="g"></p>
<form id="f" novalidate>
<label for="n" id="l"></label>
<input id="n" name="n" maxlength="200" autocapitalize="words" autocomplete="name" autocorrect="off" spellcheck="false" enterkeyhint="send">
<button id="b" type="submit"></button>
<button class="suave" id="v" type="button" hidden></button>
</form>
<p id="msg" role="status" aria-live="polite"></p>
<p class="aviso" id="a"></p>
<p class="aviso"><a id="tm" href="https://tinkazo.app/terminos.html" rel="noopener"></a></p>
</section>
<section id="hecho" hidden>
<div id="va">
<h1 id="ht" tabindex="-1"></h1>
<p id="hy"></p>
<p id="hb"></p>
</div>
<button class="suave" id="o" type="button"></button>
<a class="btn" id="h" href="https://tinkazo.app/" target="_blank" rel="noopener"></a>
</section>
<p class="aviso" id="sr" role="status" hidden></p>
<p class="oir" id="oir" role="status"></p>
</main>
<script>
(function(){
${CIFRA_JS}
var TX=${t};
var L=/^en/i.test((new URLSearchParams(location.search).get("lang")||navigator.language||"es"))?"en":"es";
var X=TX[L];
document.documentElement.lang=X.lang;
function $(i){return document.getElementById(i)}
$("t").textContent=X.titulo;$("g").textContent=X.guia;$("l").textContent=X.campo;$("b").textContent=X.boton;$("a").textContent=X.aviso+" "+X.recuerda;$("tm").textContent=X.terminos;
$("h").textContent=X.hace;$("o").textContent=X.corregir;$("v").textContent=X.volver;$("sr").textContent=X.sinRecuerdo;
var id=location.pathname.replace(/^\\/+|\\/+$/g,"");
var clave=location.hash.slice(1);
var INV=new RegExp("${INVISIBLES}","g");
function dec(m,mal){var e=$("msg");e.textContent=m;e.className=mal?"mal":""}
if(!/^[A-Za-z0-9_-]{22}$/.test(clave)||!/^[0-9A-Za-z]{8}$/.test(id)){dec(X.incompleto,1);$("n").disabled=true;$("b").disabled=true}
function limpiar(s){return s.replace(/[\\r\\n\\t,;]+/g," ").replace(INV,"").replace(/\\s+/g," ").trim()}
var SEG=typeof Intl!=="undefined"&&Intl.Segmenter?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
function letras(s){return SEG?Array.from(SEG.segment(s),function(x){return x.segment}):Array.from(s.normalize("NFC"))}
function entra(s){var l=letras(s);if(l.length>60||new TextEncoder().encode(s).length>227)return false;for(var i=0;i<l.length;i++)if(Array.from(l[i]).length>8)return false;return true}
function sobra(s){return letras(s).length>60?X.tope:X.pesado}
var CUELGAN="y e de del la las los el da do dos das di van von der den san santa santo viuda vda vda.".split(" ");
function acortar(s){if(entra(s))return s;var p=s.split(" "),c="";for(var i=0;i<p.length;i++){var n=c?c+" "+p[i]:p[i];if(!entra(n))break;c=n}if(c){p=c.split(" ");while(p.length>1&&CUELGAN.indexOf(p[p.length-1].toLowerCase())>=0)p.pop();return p.join(" ")}var l=letras(s);while(l.length&&!entra(l.join("")))l.pop();return l.join("").replace(/\\s+$/,"")}
if(!/[?&]t=60(&|$)/.test(location.search))$("n").maxLength=40;
function conEnlace(s){return /https?:|www\\.|\\w\\.(com|net|org|app|io|bo|me|ly|co)\\b|@\\w+\\.\\w/i.test(s)}
var CLAVE_LOCAL="tk-sala:"+id;
var recuerdo=null;
function sinGuardar(){$("sr").hidden=false;$("a").textContent=X.aviso}
function guardar(){try{localStorage.setItem(CLAVE_LOCAL,JSON.stringify(recuerdo))}catch(_){sinGuardar()}}
function limpiarRecuerdos(){try{for(var i=localStorage.length-1;i>=0;i--){var k=localStorage.key(i);if(!k||k.indexOf("tk-sala:")!==0)continue;try{var x=JSON.parse(localStorage.getItem(k)||"null");if(!x||typeof x.hora!=="number"||Date.now()-x.hora>43200000)localStorage.removeItem(k)}catch(_){localStorage.removeItem(k)}}}catch(_){sinGuardar()}}
function cargar(){try{var x=JSON.parse(localStorage.getItem(CLAVE_LOCAL)||"null");if(x&&typeof x.llave==="string"&&/^[A-Za-z0-9_-]{22}$/.test(x.llave)&&typeof x.nombre==="string"&&typeof x.hora==="number"&&Date.now()-x.hora<=43200000)return x}catch(_){}return null}
function asegurarLlave(){if(recuerdo)return recuerdo.llave;recuerdo={llave:b64(crypto.getRandomValues(new Uint8Array(16))),nombre:"",hora:Date.now()};guardar();return recuerdo.llave}
var aviso={},ultimo="",cerro=false,fallas=0,reloj=0,vueltas=0,cadena=0,pidio=false,insiste=false,pidioEn=0,corrige=false,otraGente=false,llena=false,pide=null,supo=false,cambio="";
// En qué está la pantalla. Lo que cambia entre medio, como quién quedó afuera, no es otra ronda.
function etapa(){return JSON.stringify([aviso.e,aviso.van])}
function numeros(l){return Array.isArray(l)?l.filter(function(n){return typeof n==="number"}):[]}
function mios(){return numeros(recuerdo&&recuerdo.ns)}
function estoy(l){var m=mios();return numeros(l).some(function(n){return m.indexOf(n)>=0})}
function quienes(){var d=Array.isArray(aviso.dicen)?aviso.dicen.map(String):[];var faltan=(Number(aviso.k)||0)-d.length;if(d.length&&faltan>0)d.push(X.yMas.replace("{n}",faltan));return typeof Intl!=="undefined"&&Intl.ListFormat?new Intl.ListFormat(X.lang,{type:"conjunction"}).format(d):d.join(", ")}
function poner(plantilla,quien){return plantilla.split("{quien}").join(quien)}
function pintarHecho(){
var m=mios(),mio=Math.max.apply(null,m.concat(0)),afuera=numeros(aviso.no).indexOf(mio)>=0,nueva=m.length&&Number(aviso.desde)>mio,igual=estoy(aviso.igual),cambiado=cambio===etapa(),va="listo",t=supo?X.listo:X.anotado,b=igual?X.igual:X.listoB,q=quienes(),nombre=recuerdo?recuerdo.nombre:"",y=X.ya.replace("{nombre}",function(){return nombre});
var salio=poner(Number(aviso.k)>1?X.salieron:X.salio,q);
otraGente=!!nueva;if(!nueva)pidio=false;
if(pidio&&Date.now()-pidioEn<60000){va="lugar";t=X.lugar;b=X.lugarB}
// La pantalla no le hizo lugar en un minuto (sin señal, o cerrada): se sigue probando, pero no se promete más, y hay algo para tocar.
else if(pidio){va="nueva";t=X.tardaT;b=X.tardaB}
else if(nueva&&llena){va="nueva";t=X.llenaT;b=X.llenaB}
else if(aviso.e==="salio"&&q&&estoy(aviso.salen)){va="saliste";t=X.saliste;y=nombre;b=X.salisteB+(Number(aviso.k)>1?" "+salio+".":"")}
else if(nueva){va="nueva";t=X.nueva;b=X.nuevaB}
else if(aviso.e==="corre"&&(!m.length||estoy(aviso.van))){va="corre";t=X.corre;b=X.correB}
else if(aviso.e==="salio"&&q&&(!m.length||estoy(aviso.van)||estoy(aviso.quizas))){va="salio";t=salio;b=afuera?X.no+". "+X.noB:estoy(aviso.quizas)?X.quizas:X.salioB}
else if(aviso.e==="corre"&&!afuera&&estoy(aviso.quizas)){va="corre";t=X.quizasT;b=X.quizasB}
else if(afuera){va="no";t=X.no;b=X.noB}
// Llegó con la ronda empezada, o recién terminada: quién salió no se lo cuenta un renglón a quien no la vio.
else if(aviso.e==="corre"||aviso.e==="salio"&&q&&(!aviso.desde||numeros(aviso.van).some(function(n){return n>=Number(aviso.desde)}))){va="sigue";t=X.sigue;b=igual?X.igual:X.sigueB}
// Recién cambió su nombre: se lo muestra en cualquier pantalla, y con la ronda andando dice desde cuándo vale.
if(cambiado&&va==="corre")y+=" "+X.cambioB;
if(va!=="saliste"&&va!=="salio"){if(cerro){va="cerro";t=X.seCerro;b=X.seCerroB}else if(fallas>1)b=X.sinSenal}
else if(cerro&&va==="salio")b=estoy(aviso.quizas)?X.quizas:"";
var falta=va==="no"||va==="nueva";
$("o").hidden=cerro||va==="lugar";$("o").className=falta?"":"suave";$("o").textContent=nueva?X.otraVez:X.corregir;$("h").className=cerro?"btn":"btn suave";$("h").target=cerro?"":"_blank";
$("hecho").setAttribute("data-va",va);$("hecho").className=cambiado||igual&&va==="sigue"?"nombre":"";
$("ht").className=t.length>34?"largo":"";$("ht").textContent=t;$("hy").textContent=y;$("hb").textContent=b;
return va==="saliste"?t+". "+y+". "+b:cambiado?t+". "+y+" "+b:b?t+". "+b:t+"."}
function contar(){
if(corrige){var antes=$("hecho").getAttribute("data-va");pintarHecho();if(antes!=="saliste"&&$("hecho").getAttribute("data-va")==="saliste")volver();return}
var d=pintarHecho();if($("oir").textContent!==d)$("oir").textContent=d}
function senal(hay){var no=fallas>1;fallas=hay?0:fallas+1;if(no!==fallas>1)contar()}
function mostrarHecho(){corrige=false;$("oir").textContent="";$("form").hidden=true;$("hecho").hidden=false;pintarHecho();vueltas=0;preguntar()}
// Un celular de antes, sin con qué cortar un pedido, se suma igual: ahí se deja de esperar, que para la persona es lo mismo.
function cortable(){var c=window.AbortController?new AbortController():null,no,tarde=new Promise(function(_,mal){no=mal});tarde.catch(function(){});return{o:c?{signal:c.signal}:{},tarde:tarde,abort:function(){no(new Error("corte"));if(c)c.abort()}}}
function preguntar(){
clearTimeout(reloj);if(pide)pide.abort();var esta=++cadena;
if(cerro||document.hidden||$("hecho").hidden&&!corrige)return;
var llego=false,corte=pide=cortable();
// Lo que no contesta se corta y cuenta como una falla más: si no, cada doce segundos salía otro pedido sin esperar más. El que sigue tiene más plazo: con la sala lenta, su respuesta sirve.
reloj=setTimeout(function(){corte.abort()},fallas?25000:12000);
Promise.race([corte.tarde,fetch("/v1/sala/"+id+"/anuncio",corte.o).then(async function(r){
if(r.status===404){if(esta===cadena){cerro=true;contar()}return}
if(r.status!==200)return;
var a=(await r.json()).a;
if(esta!==cadena)return;
llego=true;senal(true);
if(typeof a!=="string"||a===ultimo){if(!supo){supo=true;contar()}return}
var x=JSON.parse(await descifrar(clave,a));
if(esta!==cadena||!x||typeof x!=="object")return;
ultimo=a;aviso=x;supo=true;vueltas=0;contar();
})]).catch(function(){}).then(function(){if(esta!==cadena)return;clearTimeout(reloj);if(!cerro){if(llego)insistir();else senal(false);vueltas++;reloj=setTimeout(preguntar,vueltas<45?4000:vueltas<150?10000:30000)}});
}
// Con la red de un evento, el alta puede tardar y haber entrado igual. Si no se supo, se manda una vez más con la misma llave: la sala contesta que ya está.
async function alta(nombre){try{return await mandarAlta(nombre)}catch(_){return mandarAlta(nombre)}}
async function mandarAlta(nombre){
var corte=cortable(),plazo=setTimeout(function(){corte.abort()},20000);
try{
var llave=asegurarLlave();recuerdo.hora=Date.now();guardar();
var d=await cifrar(clave,nombre);var h=await huellaNombre(clave,nombre);
var r=await Promise.race([corte.tarde,fetch("/v1/sala/"+id,Object.assign({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({d:d,h:h,llave:llave})},corte.o))]);
return {s:r.status,y:await Promise.race([corte.tarde,r.json().catch(function(){return{}})])}
}finally{clearTimeout(plazo)}}
function anotado(y,nombre){
var viejo=y.n<Number(aviso.desde);pidio=viejo;llena=false;
recuerdo.ns=mios().concat(numeros(y.r),numeros([y.n])).filter(function(n,i,l){return l.indexOf(n)===i&&(viejo||!(n<Number(aviso.desde)))}).slice(-12);recuerdo.nombre=nombre;recuerdo.hora=Date.now();guardar()}
function insistir(){
if(!pidio||corrige||insiste)return;
if($("hecho").getAttribute("data-va")==="lugar")contar();
if(vueltas>4&&vueltas%5)return;
insiste=true;var nombre=recuerdo.nombre;
alta(nombre).then(function(r){
if(!pidio)return;
if(r.s===201||r.s===200){anotado(r.y,nombre);contar()}
else if(r.s===409){pidio=false;corregir();dec(X.repetido,1)}
else if(r.s===429&&r.y.error==="llena"){pidio=false;llena=true;contar()}
}).catch(function(){}).then(function(){insiste=false})}
document.addEventListener("visibilitychange",function(){vueltas=0;preguntar()});
window.addEventListener("online",function(){vueltas=0;preguntar()});
function revisarAlCargar(){
fetch("/v1/sala/"+id+"/publico").then(function(r){
if(r.status!==404)return;
dec(X.cerrada,1);
$("n").disabled=true;
$("b").disabled=true;
}).catch(function(){});
}
limpiarRecuerdos();recuerdo=cargar();if(recuerdo&&recuerdo.nombre)mostrarHecho();
if(!(recuerdo&&recuerdo.nombre)&&!$("b").disabled)revisarAlCargar();
$("n").addEventListener("input",function(){var m=$("msg").textContent;var v=limpiar(this.value);if(!entra(v))dec(sobra(v),1);else if(m===X.tope||m===X.pesado||m===X.acortado)dec("",0)});
$("f").addEventListener("submit",async function(e){
e.preventDefault();
var b=$("b");if(b.disabled)return;
var nombre=limpiar($("n").value);
if(nombre.length<2){dec(X.vacio,1);return}
if(conEnlace(nombre)){dec(X.enlace,1);return}
if(!entra(nombre)){nombre=acortar(nombre);$("n").value=nombre;dec(X.acortado,1);return}
b.disabled=true;dec(X.entrando,0);
try{
var r=await alta(nombre),er=r.y;
if(r.s===201||r.s===200){cambio=corrige&&!otraGente?etapa():"";anotado(er,nombre);pidioEn=Date.now();b.disabled=false;dec("",0);$("n").value="";mostrarHecho();$("ht").focus();if(cambio)contar();return}
if(r.s===404){recuerdo=null;formulario(false);try{localStorage.removeItem(CLAVE_LOCAL)}catch(_){sinGuardar()}}
var k=r.s===404?X.cerrada:r.s===409?X.repetido:r.s===429?(er.error==="llena"?X.llena:er.error==="correcciones"?X.correcciones:X.rapido):X.otroError;
dec(k,1);
}catch(_){dec(X.red,1)}
b.disabled=false;
});
function formulario(si){var cambia=si&&!otraGente;corrige=si;$("v").hidden=!si;$("t").textContent=cambia?X.corregir:X.titulo;$("g").hidden=cambia;$("b").textContent=cambia?X.cambiar:X.boton}
function corregir(){$("hecho").hidden=true;$("form").hidden=false;$("n").value=recuerdo?recuerdo.nombre:"";dec("",0);$("oir").textContent="";formulario(true);$("n").focus()}
function volver(){dec("",0);mostrarHecho();$("ht").focus()}
$("o").addEventListener("click",corregir);
$("v").addEventListener("click",volver);
})();
</script>
</body>
</html>
`;
}
