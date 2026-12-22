/**
 * Los dibujos de las figuras: puros datos. Quién lleva qué lo decide `motor.ts`, y `piezas.ts` los lee.
 *
 * Una vez que las figuras estén a la vista, nada de este archivo se cambia, tampoco el orden: la pieza de cada persona sale de
 * su lugar en la lista, así que sumar, sacar o mover una le cambia la figura a todos. `vectores.json` lo cuida.
 */

/** Cada grupo con los nombres de sus piezas. */
export const NOMBRES: Readonly<Record<string, string>> = {
  cabezas: "recta suave redonda larga",
  pelos: "raya jopo puntas mechon cortina melena flequillo rulos ondas alto revuelto gorra sombrero boina chulo lana vincha auriculares trenzas reves",
  ojos: "abiertos detras felices serenos firmes costado grandes",
  bocas: "sonrisa risa chica amplia dientes",
  lentes: "redondos cuadrados sol",
  cuerpos: "remera campera buzo camisa saco poncho tejido chalina",
  detalles: "mochila credencial camara",
  base: "nadie cuello nariz suelto largo",
  gestos: "saluda",
  manos: "sostiene abajo medio arriba",
};

/**
 * Las celdas de todas las piezas, comprimidas: primero las chicas y después las grandes, en el orden de `NOMBRES`. No se escribe a
 * mano: `node scripts/dibujos-personajes.mjs` las saca a un texto que se puede mirar y cambiar, y las vuelve a guardar.
 */
export const CELDAS = `MLo^3#\x60k5&*3/\\H##\x3b&|L<BQ?>6H8^ Ajo\x3bJ]LFx\x3bVhOp\x241ru0d?=cFo(Flr_\\9iXs:>[]jt'['\\xm3aqd~l814x0uY7PE.D(KO}nOGyuiI{f:+bASvfv%tc637Wey pY\\^'"95,axGY#if? 6qul(p[mk[2Ew%kRl|LMx!e1[eLll&DsKH\x60.0V]s(jBy}[GoO\x60,,GW)uZA+[e,w{LF/y (sa'KV1]}yroY3n\\4kt%L'r[H,]qQPDUS4>r.6S&+j|\x24fh3*LMrXvPz{'-MsDrUql/\x60vIe0D3-uli<WH/F#X8th>2 }|R7v*Ge\x3bP)Zc_]c9hbk"^O)vD{GNVV&9'&aCu*XjwFgvbNdD#&_U/_8#g[]Hlb?TO{,cBvNLA:j%g<HL*J\x60cC.0A,*Qnx(,CG6m}jem]%i{r+VTR'gtD86sNca)>AV)49zb4+ouWw<[4 E K@PogDiPJ*CM5\x606mn3g\\\x60\x3bLdDJG%}B/cs1D:)t~G1wtmAOLGQVxTQKd!2\x3bO)i5X?\x24Q@:/]nWw6qS!-R25]Sza0\x3bP9QRC5U>lI>*UD(g\x24:'uIV :ryhzFv2)3cl]ygu8?+<6X)<(c|vvqY,7/\\-sj[J[,,a\\Ji Mp%ossHO{R'Q0w48W b|HoZO(OynTy.kPj:3.nm7z&\x3b<9 =\x245gx\x3bY{>13h8[V8I&ej2vdwMTohf]W/YAlH-.=\\\\)%+p%<[iFu?#0k-vwo' #2h3Yty\x3bxhWMpT*)Ea|^nxxCx>JLw&vn1qt1dV#!xZP\x3b'Rv9^CVE8lM\\./'B!NSa\\8Wqqh%4<i"Q\x24ry:-hxOhD\x24o/XVypU)\x3bbMN=a[a]:OJPKfPVh*,v-^Ot}z-1uf*Y'f"!d&n~]:B&w9)3xrVrI{O_98,Z*uq9fUy9\\OFC]F\x24DjME*j8s1^o\x60\\#/ma+/yS\x243d3y&"7\\F}VN> UfYEs%hWrX_e:t\x60"MEn6H?_I]fAk57zHc*Akr66-q-\x24@AV05AgtQ}&,VjV=6y~%&mi)A0iaDxxr{F(Y^Msj5h6N#mIQv(}b5c*bBdIO.Yraz"5jnungA&"xbqpRRrkb~U1O/u'J\x24\x3b hUk%qT!q<C0?=LO[hl3^!^ELs^adx07UST&v7E,f'\x3bPA|W%y\x24ksb&NyC{zqI.[jMK<r}za7p0Z.CJ(?Sv8lcCd\x24\\RAn|[z-aP9ml,G?WTqg6t}VzvBd3".vE=~@U1<I&BC1)r%II1|5kK\x60v>.n91|eMyrqX,3q_4.UL,]qt6v=P'/+S7Lc.<!qlHprS2O@p3YI2P:f|B>a"|y&tA=*BGzFV0rh/|/-a.S%6VU\\C._(kuUy5&5tIW/zktl]Axz~RPx5l9dY<E^N|g94#YAf|v*^t8|mz6[\x24y~<@%kaxl3D"JY&nK@9vi^EB0C]5\x24#>Jh@g%lAlflAfNovY\x24bE<=+w"2FtU|,dL4A#'xm|g 0CD.aAUN?Rg]+MFsE4A4fh~h\x606<b10GUFFv+T']J0sN--i8s"EFw,,6J0aEH#fLU1N.rgc%\\zpoRK~\x24b\x60\\8AR/x%8I9X?no:Y\x60G',\x604N]c{I\\Ha&qC^o!xKqj)o)aL>M3R{v8EcrwcUy/i!RfN{8=C^/&V,E?S.96{bgBP7on%1:vA4I2_ r!j~,7L6d[k\x60}Ks@ L&a~"=X>E\x60XS\x3b^SRseh(QV>H5l&?s),]z41F/|(GkxuYc\x248+P!Q#G2Ef\x60?hEa)g&}kOzPxzetsi}dH N8\x60! K]tn}c:!gxN1#e?/9^=DIrHt]Ni~qi0O\\tA-"K\\,,>qZl2m\x24>\x3bP9m5(PUt8m,=nlL-V}19VwX1)drV"1IAiW0:I&:dd)<d"}{O)}]*2%Q~\x3b@=t^iDT4<6B&2N_8p:lPe!ZiOV/IncpLh{l+_Axy1\x24@P1RW>v*EV\x24^d(M^tgHEx)oHTJbY[|a+rUw?\x3boU\x24wf!l0)1>9K9W!r@."|m1T2Hazp)6lYwa&*klQ|=?8I[H(d\x60C-=GI2Nwyex%a)_PZti{Q&V!5O<6,c5Kd*sqc04\x245Rr{r#0a?5aqa}b+] }5g=QxNsvWb\x60]<e2,-1pPei"+SG-6?/BdF_pi-Vv!{&+TH/(@BF(L]+/J*Pi2&'X7D[>~cmte,G+|m6uAFFQ(\x24SZc&\\[^ [^pn6g(1LyXh2 QuF-\x24aYPW\\iM*"kzr\x241bA\\hY1dipwayA{^>kNg+\x60^<UP{B"%f&\x606#8p"|4\x3bHj5+}knB  CY[w/`;

/**
 * Los ojos, la boca y los lentes de cada cara, y después la boca de saludar, la de festejar y, si los suyos no quedan abiertos, los
 * ojos de festejar: cada número es su lugar en `NOMBRES`. El orden es parte del dibujo. Dos espacios seguidos son
 * algo que no lleva.
 */
export const CARAS: Readonly<Record<string, string>> = {
  alegre: "0 0  3 1",
  risa: "2 1  1 1",
  radiante: "0 4  4 1",
  firme: "4 2  3 4 0",
  curiosa: "5 0  3 4",
  serena: "2 0  3 4",
  maravilla: "6 0  3 1",
  carcajada: "0 1  1 1 2",
  redondos: "1 0 0 3 4",
  cuadrados: "1 2 1 4 1",
  contenta: "2 1 0 1 1",
  sol: " 0 2 3 4",
};
