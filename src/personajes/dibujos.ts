/**
 * Los dibujos de las figuras: puros datos. Quién lleva qué lo decide `motor.ts`, y `piezas.ts` los lee.
 *
 * Una vez que las figuras estén a la vista, nada de este archivo se cambia, tampoco el orden: la pieza de cada persona sale de
 * su lugar en la lista, así que sumar, sacar o mover una le cambia la figura a todos. `vectores.json` lo cuida.
 *
 * Un renglón por grupo: su nombre y, por cada pieza, el nombre, el dibujo grande y el chico. Un dibujo son rectángulos de cuatro
 * letras: tono con alto, columna, filas desde el rectángulo anterior y ancho. Con un signo de exclamación adelante siguen tres
 * más: cuántas veces se repite y cada cuánto, en columnas y en filas. Un mismo dibujo se puede escribir con otros rectángulos, y
 * están elegidos para que comprima mejor: algunos siguen por debajo de los que se pintan después.
 */
export const DIBUJOS = `cabezas recta tK7)oL()]1-BM0)DC2-?w1LCtH(-,J>),H)*HIP->N))IH^)6K** M++/J2(*14+)+3)) suave e:#5eG^)6K.)C6)71D)/w1LCtH(-h41:41/B*8/2HIP->N))IH^)6K**/2/=43(>,G** M-+,@/*,9,).C+[/E2(*14+)+3)),1+) redonda r28Ah1)?r5(#eL()]0)DH/*:,K1)r1IDeH(-,J>),F)*HIP->N))IH^)6K** H++/J2(*14+)+3))4*^09,). larga w9:0eK])W1)?r6)71D5*44]:]1IDeH(-c22A162=43(>,G**,F)*HIP->N))IH^)6K** H++/J,(/E2(*14+)+3)),1,)R-V,M,(.
pelos raya A0-FAH-.21XA(4^=?6()A/,+PB[2Z0)+<>*3<2(++<*/):Z182))+7*-?J() -**372(+(+^10-())/)+7*()-/), jopo 7-,H<,]@)/)AK7(=+9,/(.X:K2+-K0,*ZH[.)#(-)6^.+2*0+?*-?J() -**372(+(2^*<*()-)^1)*)+ puntas A0-FAH-.(6T,!(4)-+/(!(1*/,/(!(0)/,/()2)*F4)+PA[2?6()A:+-!-3Z-,/()9+*?=^)(C0,(=R,:D,))@)*73+-K0(+<#(+?J() -**372(+7*()-/])-2()!(+)*,+(-,^)2-** mechon F0,EK/**)F^,AH-.)BX,Z0)+<>*3+9)-?J()?4])-2,+-3V?)>),!)5),,,)(C0/ 7+(1)/**).^*<*()<2(+ cortina A/,FF:(#::]3(0)Ca.+,pH-/AC[4dK*)23V>)<)/P@)/<=+0B0))<2(+<-.+!+?V,*+*?3()I8Z) 2*)3K2(+<0^*(,(/).)+2)** melena </,FF6(++<*-P.*-AH)/=1Z*(4[<(1)B)?(.K2),<D+3?:Z)U-2,UI)/KK,.+AS,^K*)2@^7+4(+K,2,IN() N3()2*)3),(+72(+(+^1<4+*A)^* flequillo F0,EK/-,2<V,(5)9(2)@)3*4(>Y,S>*)A/,FF@(4UH(.F3(-=1))IJ()??():9)-P:Z,:D,) (,)/2*)3),(+72(+<*()-/]* rulos aH-1:M/)7-+-72P1P2)C5#(-)G)++6*-P.^0+>+.!+K(+**-?J())4Y,F,./).)*(@*:F<S1)>),5D+))0)+KP,*:3()28(-55Z) 2*)3(2^*-+(*-.(+72*,)+(*--)*7)^* ondas </,FFD)15A].A--.21XA(4^#+8-2<1)-AH)0[/())4Y/<=+1?=Z)U-2,50()7K10aJS.<K+/?N)):KY)A,,*:M/)7+)-?.Z) 2,(/-*)3),(+20)+K3^*<*()-)*+04))2)**-5)) alto K0+DK0,*Z2X.a<^-)5)9(=(3!+50*,-(!07]),-(!08]),-(FH+-21XA(4]8IJ-) 2*)07*().,^*(,(.00))<2(* revuelto A0-FAC*372*-(GW,22)@)3)+?8()7F,2ZH[.(1[,K<++-K0-(-(-(JR*(9)-?A)))D)+2-+?-O(*A3)*)0(*?J()U:X/-=],)#++-,++7.-,5=Z) 2*)3<*()(,^*(4,*()()20])(/])-2,+-)[3(2^*),))--*)(,^2 gorra W1)?+?()0=),+1/?TGV.?=^)E02,JFV0*3]#!S>*)*1(+I*,+I*,+I*,()+-D<X)!?8()***08(/-*-KEH(. 6*+)(((54+[/E2(+0/()+-)+ sombrero E02,EH(.24U=??(-=7(-=3,?0C*)23Z?-7[6+=++11/0+3Z?-,+O-)).-P(. 6*+)(((73,[/12,+-,Z/ boina E02,EH(.2I]1:1]@70]H+@+8-2YE120/(:T7KK,.+E(/(5[?)6*/+L++11+A 6*+)@2]+2*(4,**1(-[/ chulo =7*9)?],)#(*)9)5.E^)(C**(=))25)=jH0/(:T*+0-F80)F!+8)*+0(!+6)*+0(!+4^*,0(!+2^*,0(e-,-!*H0),*(!*-()+*(!*I))+*(*.()*0()-?J)-2,C J**)(,^0J3)*)-]--**3)*(3!+,()++( lana E02,EH(.21WF,20/(6S:-3)A+/,H!:8Z)+.(=/-H!51))0,( 6*+)@2]+2+(2(,^0.**3!+,))++( vincha F0,Ea0(,F3*/23Z?U?)5!:9()*0()5(+<H0/(:T1)<)++0-F80)I=N++:MZ) 2*)3<*()(,^+(0(+72*+.*(385)) auriculares ?0*+(2^BeH+/J2)1P.(+7M]*JC*/J:^2aN**Y0(++<+0N0Z)-/]C+3)A+5+1P-/++-,+-0NF02)@SL*)hI0/]H)1SJ)-FK)+ #2)+7*()>3++54))2)()23Z*#+^10+(0(+(1 trenzas </,F<P?+(*--(O(--NK+Z/V*(4[<(1)Bp*4-uO(--1W-!+-1),(,!+R(),(,!++(),(,!+P(),(,!+S^),(,!+.(),(,!+*(),(,!+O(),(,!+,]),(,(,(,(Q()+Q,)+Q,)+Q,))5H-D<])PH-/AC[2)?(--N0*)*:-)O(--+)+ (+(12*)3K))*F4)*+)))+5))+)))+5))+/W)),)*)0(*)4/*))(* reves E02,EH(.2FZ7(4X:K2)?)4)-:8*1<H]-120/(U])?9[/+L+-69[/+1,C 12,+-,Z/-+)11.)*++)11*))(4[+
ojos abiertos !+45-*3(!D5*,*3(!/6))*3(!,7+)*3( !0,-)*,( detras ?58,?@(,!/6))*3(  felices !+59,*3(!+4[-*3(!09,)*3(!04()*3( ++.*+0(* serenos !+45-*3(!+5.,*3(!+4^)*3(!+9()*3( ++.*+0(* firmes ?58,?@(,!/6))*3(,7*),B()!+4Y.*3( 50,)5,()++(++/(+ costado !D77,*3(!+4[-*3)!/9,)*3(!,8+)*3( !0--)*,( grandes !D47.*3(!+4[-*3(!N5*,*3(!/5***3(!,7+**3( 50,)5,()
bocas sonrisa +AB)+6()+7)2 +,0)+0()+-)+ risa +8D0+9).@:Y,56(4:7(2*7)2 +,0-+-)+ chica +8B)+?()+9). +-0)+0()+.)* amplia +8D005[)0B()!+6***2( +,1-++^)+1() dientes 05@656(4:7(2*6)4*7)2*9).+9). +,1-++^/*,(-
lentes redondos 434<+<-*+G(-!?#^)*3(!?3()*3(!+4^)*3(!+:()*3(!+5/-*3(!+4^)*3(!+:()*3(!+5W-*3( !0*-,*-(#0^*++)-40^*++(*+0(*/+)*,+** cuadrados 434<+<,*+G(-!N#^)*3(!04]0*3(!X3()*3(!+41/*3( !5*,,*-(*+)/+-(+ sol 434<D?,.!?3(0*3(!/5(**3(,7*),B()!*4(**3(!,8^)*3(02]C54,. +*,20/)+5+^+,0)),,()
cuerpos remera u2ND(.)L(,)P-+)R2**TTS**.:))==*).7T9!08^)*6()A/,+P*.B:S3S-2->9S5@C(++9-5![@+)**(NN,+8A[))N*0B#*)3<(.HO(,H+(.0*]/)*(0)C]) 2+427)*6(*^4/)++1-Z-04,)*-Z-0+,)/5(* campera u2ND(.)La**T!-))V+(-S1+)SN())7/.:7M927(9)7/.i@X)+,1P(+YQ)7/.i@X)+,1P3?T+ 2+427))6(()S)))6-()S)-Z,50() buzo -5J#n2+423^Br9]909,)!:8Z)+=+,.-Lo,)Pe+)R_**TTCU/+E,)+3)B25(=+729:FO*!+5/+,#(S1,)SN()+H-)+6()FGN,+808+:[3!554)*<( 6*54#))6-+]1,,(.0*,)*-Z,+-,-04() camisa (2ND(.)L(,)P-+)RZ**T!)+)N*(0)+,N+6U#::]3n?+)2:[3!g.,)-/(S1,)SN()26T,2E(,5?*) 2+427)*6(*^4/.^+!8,*)+,(+.^+!)))6*(* saco -1NF(,)P-+)Ra**TS1+)SN()m9S5@C(++9-5!35[+,)+3H(*NF()=H)).J/,+:,2GEW*:E()+:)4XD*)+:)20?-*QGP)!?8()**0:9-) 2*44.-(.<))6/.^+!),(*,)))1)).0+) poncho (6L<NF()-/*J(,)P++)Ra*)TP),V>9S5@C(++8*)(3)B=*-T)+^R+*-T))*V.)*V.9Q5!+9(**3(!+/-*-0(!+1)*/0(!++)*/0(!+-^*-0(+#Y1 2(7N(,[/3)*6(*^4+.^+!+),),,(()]6!++)),,( tejido -0OH(.)L(3]Bv7]909(5+8(7<--NK+-RI2))2,ZPIM,)49Q5!.,2,-0()+-R6CO++7.9!.0*,,0(!)-1*2,( 2+427)*6(*^4)3)*)-]-)/**))+6)+[*!)))*,,( chalina (2ND(.)L(,)P-+)RZ**T:7()0A)*5.,00A)*.7T982)/02():9])d1,)SN+)50])=6U#::*/35(=+7(1+?)0=1..(0(/08^)8/,.(0(=!0/()*/(!(0+)+*(!(/^)+*( 2*44.-(/7)*68,]++-),.+++
detalles mochila !n2P.*=(!q3^,*=(!+3,,*=( =25)=,() credencial [DP)b:()S:-3M#)16=)-+=-- .07* camara X7S9L8)7*9)*X=[-D<+/5GW)0<+/57[).=,-!08^)*6(E>,+#=)-:>(+/>() ..5+3,)/5.(+)/))
base cuello _BF,]9(2 /-2- nariz #<#*,:+,  suelto A-3,UI)/U.Y+KH(.K,1-KJ(/S.[)NM*) <4+*A)^* largo pI9.K,1-KJ(/S.[)NM*)a-R,UI)/U.Y+uH(.K,1-KJ(/S.[)NM*) K)+*F4)*
gestos saluda rSC*/J+*4K*R!hPX***0+O5/7Q3/>MKT,P+-<P3/>MK*/V+S<O3/ 
manos sostiene Q1)).0.+9)[2H+(.0*(1++^/*-*2*,)4***0!C+W**.(9(**].[*)3/,)0+)  abajo  !**1)+*(**)-**),/+)*(**+())+())* medio  !**-)+*(**)-**),9+)*-+,*(***2*^)2)))-()) arriba  !**()+*(**)-*))-H+)*2+/*(*+*2*^)2)))-(*)`;

/**
 * Los ojos, la boca y los lentes de cada cara, y después la boca de saludar, la de festejar y, si los suyos no quedan abiertos, los
 * ojos de festejar. Un renglón por cara y el orden es parte del dibujo. Dos espacios seguidos son algo que no lleva.
 */
export const CARAS: Readonly<Record<string, readonly string[]>> = /* @__PURE__ */ (() => Object.fromEntries(`alegre abiertos sonrisa  amplia risa
risa felices risa  risa risa
radiante abiertos dientes  dientes risa
firme firmes chica  amplia dientes abiertos
curiosa costado sonrisa  amplia dientes
serena felices sonrisa  amplia dientes
maravilla grandes sonrisa  amplia risa
carcajada abiertos risa  risa risa felices
redondos detras sonrisa redondos amplia dientes
cuadrados detras chica cuadrados dientes risa
contenta felices risa redondos risa risa
sol  sonrisa sol amplia dientes`.split("\n").map((cara) => {
  const [nombre = "", ...rasgos] = cara.split(" ");
  return [nombre, rasgos];
})))();
