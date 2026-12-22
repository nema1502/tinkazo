//! Noches enteras, llamada por llamada, como las que va a vivir una sala. Cada prueba cuenta una
//! historia y comprueba quién ganó qué, quién quedó afuera y qué avisos salieron.
//!
//! **Los números.** Donde alcanza, el número es de drand, de verdad: las cinco rondas de
//! `docs/vectors-v3.json`, con la firma que el contrato verifica (`draw`, o el sello que trae la
//! firma de la anterior). Una noche con más tandas que rondas usa además números de ensayo
//! (`draw_trial`): una semilla inventada, que se graba escribiendo en el almacenamiento lo que
//! elige la cuenta del contrato. Cada noche dice cuáles son.
//!
//! **Lo mismo en la referencia.** Cada noche queda escrita en `noches/`, con sus llamadas y lo que
//! dio cada una, y `src/protocol/v3/noches.test.ts` la rehace con la referencia en TypeScript y
//! tiene que dar lo mismo. Si una noche cambia, su archivo se escribe de nuevo con
//! `TINKAZO_V3_NOCHES=<carpeta> cargo test test_noches`.
//!
//! **Lo mismo compilado.** `las_noches_con_el_contrato_compilado` las corre todas con el WASM que se
//! subiría, y mide que cada llamada de cada noche entra en los límites de la red. Hace falta
//! `stellar contract build` antes, como en `test_cost.rs`.
extern crate std;

use crate::test_cost::{entry_size, mainnet_env, measure, print, require_within_limits, Measure};
use crate::testutil::*;
use crate::*;
use crate::{absences, drand, lines::Lines, select};
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{Events as _, Ledger as _},
    xdr, Address, Bytes, BytesN, Env, String, Vec,
};
use std::{cell::RefCell, collections::BTreeMap, format, vec::Vec as List};

type Text = std::string::String;

const MINUTE: u64 = 60;
const HOUR: u64 = 3_600;
const DAY: u64 = 86_400;
/// La quinta ronda de los casos, la última.
const R4: u64 = 33_688_503;

// ------------------------------------------------------------------ la sala

/// El contrato con las vidas de la red principal, y quienes lo llaman.
struct Venue {
    env: Env,
    contract: Address,
    /// Quien organiza, con la cuenta de la compu.
    organizer: Address,
    /// Su celular, con otra cuenta.
    phone: Address,
    /// Una cuenta cualquiera, que no es de quien organiza.
    stranger: Address,
    measures: RefCell<List<Measure>>,
}

impl Venue {
    fn new(wasm: Option<&[u8]>) -> Venue {
        let env = mainnet_env(T0);
        let contract = match wasm {
            Some(bytes) => env.register(bytes, (FIRST_ROOM,)),
            None => env.register(TinkazoRaffleV3, (FIRST_ROOM,)),
        };
        let accounts = &vectors()["accounts"];
        let account = |who: &str| Address::from_str(&env, accounts[who].as_str().unwrap());
        Venue {
            organizer: account("organizer"),
            phone: account("phone"),
            stranger: account("stranger"),
            env: env.clone(),
            contract,
            measures: RefCell::new(List::new()),
        }
    }

    fn c(&self) -> TinkazoRaffleV3Client<'_> {
        TinkazoRaffleV3Client::new(&self.env, &self.contract)
    }

    fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }

    /// Pasa a la hora `now`, con un bloque cada 5 segundos.
    fn at(&self, now: u64) {
        let before = self.now();
        assert!(now >= before, "el reloj no vuelve atrás");
        let blocks = ((now - before) / 5).max(1) as u32;
        self.env.ledger().with_mut(|l| {
            l.timestamp = now;
            l.sequence_number += blocks;
        });
    }

    /// Un evento de 12 horas desde ahora, con el celular anotado como aparato.
    fn setup(&self) -> Setup {
        let mut devices = Vec::new(&self.env);
        devices.push_back(self.phone.clone());
        Setup {
            devices,
            flags: 0,
            max_batches: 0,
            not_before: 0,
            ends_at: self.now() + 12 * HOUR,
            tail_days: 7,
            list_lock: ListLock::Unannounced,
            terms: zero32(&self.env),
            meta: String::from_str(&self.env, "Noche de sorteos"),
        }
    }

    /// La huella de unas líneas (§1 de la v2).
    fn hash(&self, lines: &[Text]) -> BytesN<32> {
        let bytes = Bytes::from_slice(&self.env, lines.join("\n").as_bytes());
        self.env.crypto().sha256(&bytes).into()
    }

    /// Un evento por abrir. Su clave es la huella de `key`. La clave cambia quiénes salen (§7.2): las
    /// historias que necesitan que gane alguien en particular llevan una que la hace ganar.
    fn night(&self, name: &str, key: &str) -> Night<'_> {
        let key = self.hash(&[Text::from(key)]);
        Night {
            venue: self,
            name: name.into(),
            id: self.c().event_id(&self.organizer, &key, &false),
            opened_at: 0,
            key,
            list: List::new(),
            absent: BTreeMap::new(),
            notices: List::new(),
            steps: List::new(),
            written: None,
        }
    }

    /// Abre otra vez una clave, sin anotarlo en ninguna noche.
    fn open_again(&self, by: &Address, key: &BytesN<32>, flags: u32) -> Result<OpenReceipt, Error> {
        let mut setup = self.setup();
        setup.flags = flags;
        answer(
            self.c()
                .try_open(by, key, &setup, &None, &(self.now() + MINUTE)),
        )
    }
}

// ------------------------------------------------------------------ lo que se pide

/// Una tanda, como la pide la aplicación. Lo que no se dice va como en una tanda común: sin
/// nombres nuevos, sin ausencias ni retiros, con el número a pedido en 30 segundos y cuatro
/// minutos de hora límite.
#[derive(Clone)]
struct Ask {
    names: List<Text>,
    absent: List<u32>,
    retire: List<u32>,
    prizes: u32,
    alternates: u32,
    everyone: bool,
    when: When,
    /// Trae la firma del número de la tanda anterior, que es esta ronda.
    prev_round: Option<u64>,
    /// La hora límite, si no es dentro de cuatro minutos.
    valid_until: Option<u64>,
}

fn prizes(prizes: u32, alternates: u32) -> Ask {
    Ask {
        names: List::new(),
        absent: List::new(),
        retire: List::new(),
        prizes,
        alternates,
        everyone: false,
        when: When::Now(30),
        prev_round: None,
        valid_until: None,
    }
}

/// «Persona 1», «Persona 2» y las que siguen.
fn people(from: u32, to: u32) -> List<Text> {
    (from..=to).map(|i| format!("Persona {i}")).collect()
}

fn names(items: &[&str]) -> List<Text> {
    items.iter().map(|s| Text::from(*s)).collect()
}

// ------------------------------------------------------------------ la noche

/// Un evento, con todo lo que se le pidió y lo que contestó.
struct Night<'a> {
    venue: &'a Venue,
    name: Text,
    key: BytesN<32>,
    /// El número del evento. Si se abre con la clave durable, es el suyo (§5.1).
    id: BytesN<32>,
    /// La hora de su apertura, que pide el cierre.
    opened_at: u64,
    /// La lista de nombres, que solo la ve quien organiza.
    list: List<Text>,
    /// Las ausencias que quedaron en la red, por tanda.
    absent: BTreeMap<u32, List<u32>>,
    /// Los avisos que salieron, en orden: el nombre y la tanda.
    notices: List<Text>,
    steps: List<Value>,
    /// La noche ya escrita, si el evento se va de la red antes de compararla.
    written: Option<Text>,
}

impl Night<'_> {
    fn args(&self, a: &Ask) -> SealArgs {
        let env = &self.venue.env;
        let labels: List<Text> = (1..=a.prizes).map(|i| format!("Premio {i}")).collect();
        SealArgs {
            valid_until: a.valid_until.unwrap_or(self.venue.now() + 4 * MINUTE),
            add_count: a.names.len() as u32,
            add_hash: if a.names.is_empty() {
                zero32(env)
            } else {
                self.venue.hash(&a.names)
            },
            retire: u32s(env, &a.retire),
            absent: u32s(env, &a.absent),
            prizes: a.prizes,
            alternates: a.alternates,
            pool: if a.everyone {
                Pool::Everyone
            } else {
                Pool::Remaining
            },
            when: a.when,
            program: self.venue.hash(&labels),
            meta: String::from_str(env, ""),
            prev_signature: a.prev_round.map(|r| beacon_signature(env, r)),
        }
    }

    /// Abre el evento, sin ninguna tanda. Devuelve su número de sala.
    fn open(&mut self, setup: &Setup) -> Result<u64, Error> {
        self.open_call(setup, None)
    }

    /// Abre el evento con su tanda 1 en la misma llamada.
    fn open_with(&mut self, setup: &Setup, first: &Ask) -> Result<u64, Error> {
        self.open_call(setup, Some(first))
    }

    fn open_call(&mut self, setup: &Setup, first: Option<&Ask>) -> Result<u64, Error> {
        let v = self.venue;
        let valid_until = v.now() + 4 * MINUTE;
        let durable = setup.flags & DURABLE_KEY != 0;
        self.id = v.c().event_id(&v.organizer, &self.key, &durable);
        let args = first.map(|f| self.args(f));
        let batch = args.clone().map(|a| FirstBatch {
            add_count: a.add_count,
            add_hash: a.add_hash,
            retire: a.retire,
            absent: a.absent,
            prizes: a.prizes,
            alternates: a.alternates,
            pool: a.pool,
            when: a.when,
            program: a.program,
            meta: a.meta,
        });
        let r = v
            .c()
            .try_open(&v.organizer, &self.key, setup, &batch, &valid_until);
        let r = self.heard("open", answer(r), Some(&v.organizer));
        let mut step = json!({
            "organizer": strkey(&v.organizer),
            "key": to_hex(&self.key.to_array()),
            "devices": setup.devices.iter().map(|d| strkey(&d)).collect::<List<_>>(),
            "flags": setup.flags,
            "max_batches": setup.max_batches,
            "not_before": setup.not_before,
            "ends_at": setup.ends_at,
            "tail_days": setup.tail_days,
            "list_lock": match &setup.list_lock {
                ListLock::Unannounced => Value::Null,
                ListLock::Announced(h, n) => json!({"hash": to_hex(&h.to_array()), "count": n}),
            },
            "terms": to_hex(&setup.terms.to_array()),
            "meta": text(&setup.meta),
            "time": v.now(),
            "valid_until": valid_until,
        });
        if let Some(a) = &args {
            step["first"] = seal_json(a);
        }
        let expect = match &r {
            Ok(receipt) => {
                assert_eq!(receipt.id, self.id);
                assert_eq!(receipt.opened_at, v.now());
                self.opened_at = receipt.opened_at;
                let mut e = json!({"ok": true, "room": receipt.room});
                if let Some(f) = first {
                    self.list.extend(f.names.iter().cloned());
                    e["first"] = self.sealed_json(1);
                    assert_eq!(receipt.round, Some(self.batch(1).round));
                }
                e
            }
            Err(e) => error_json(*e),
        };
        self.steps.push(json!({"open": step, "expect": expect}));
        r.map(|receipt| receipt.room)
    }

    /// Sella la tanda `batch`. Devuelve su ronda.
    fn seal(&mut self, by: &Address, batch: u32, ask: &Ask) -> Result<u64, Error> {
        let v = self.venue;
        let args = self.args(ask);
        let r = answer(v.c().try_seal(by, &self.id, &batch, &args));
        let r = self.heard("seal", r, Some(by));
        let mut step = seal_json(&args);
        step["by"] = json!(strkey(by));
        step["batch"] = json!(batch);
        step["time"] = json!(v.now());
        step["valid_until"] = json!(args.valid_until);
        if let Some(round) = ask.prev_round {
            step["prev_round"] = json!(round);
        }
        let expect = match &r {
            Ok(round) => {
                self.list.extend(ask.names.iter().cloned());
                if batch > 1 {
                    self.absent.insert(batch - 1, ask.absent.clone());
                }
                assert_eq!(*round, self.batch(batch).round);
                self.sealed_json(batch)
            }
            Err(e) => error_json(*e),
        };
        self.steps.push(json!({"seal": step, "expect": expect}));
        r
    }

    /// Graba la tanda `batch` con la firma de drand de su ronda. La manda una cuenta cualquiera:
    /// la llamada no pide la autorización de nadie (`heard`).
    fn draw(&mut self, batch: u32) -> Result<List<u32>, Error> {
        let v = self.venue;
        let round = self.batch(batch).round;
        let signature = beacon_signature(&v.env, round);
        let r = answer(v.c().try_draw(&self.id, &batch, &signature));
        let r = self.heard("draw", r, None).map(|s| to_std(&s));
        let expect = match &r {
            Ok(selected) => {
                assert_eq!(*selected, self.selected(batch));
                json!({"ok": true, "selected": selected})
            }
            Err(e) => error_json(*e),
        };
        let step = json!({"batch": batch, "time": v.now(), "round": round});
        self.steps.push(json!({"draw": step, "expect": expect}));
        r
    }

    /// Un número de ensayo: graba la tanda `batch` con una semilla inventada, porque no hay una
    /// firma de drand de esa ronda entre los casos. Pasa a la hora en que nace y escribe en el
    /// almacenamiento lo que escribiría `draw`, con la cuenta del contrato. No publica ningún aviso.
    fn draw_trial(&mut self, batch: u32) -> List<u32> {
        let v = self.venue;
        let env = &v.env;
        let round = self.batch(batch).round;
        let born = drand::round_time(round).unwrap();
        if v.now() < born {
            v.at(born);
        }
        let mut pre = Bytes::from_slice(env, b"tinkazo noches de prueba");
        pre.append(&Bytes::from_array(env, &round.to_be_bytes()));
        let seed: BytesN<32> = env.crypto().sha256(&pre).into();
        env.as_contract(&v.contract, || {
            let st = env.storage().temporary();
            let event: Event = st.get(&DataKey::Event(self.id.clone())).unwrap();
            let key = DataKey::Batch(self.id.clone(), batch);
            let mut b: Batch = st.get(&key).unwrap();
            assert!(b.selected.is_none() && batch == event.batches);
            b.selected = Some(select::select(
                env,
                &seed,
                &draw_hash(env, &self.id, batch, &b.commitment),
                b.count,
                &out_of(&event, b.pool),
                b.prizes + b.alternates,
            ));
            b.randomness = Some(seed.clone());
            st.set(&key, &b);
        });
        let selected = self.selected(batch);
        self.steps.push(json!({
            "trial": {"batch": batch, "time": v.now(), "randomness": to_hex(&seed.to_array())},
            "expect": {"ok": true, "selected": selected},
        }));
        selected
    }

    /// Cierra el evento con las ausencias de su última tanda.
    fn close(&mut self, by: &Address, batches: u32, absent: &[u32]) -> Result<(), Error> {
        let v = self.venue;
        let r = v.c().try_close(
            by,
            &self.id,
            &self.opened_at,
            &batches,
            &u32s(&v.env, absent),
        );
        let r = self.heard("close", answer(r), Some(by));
        let expect = match &r {
            Ok(()) => {
                self.absent.insert(batches, absent.to_vec());
                json!({"ok": true})
            }
            Err(e) => error_json(*e),
        };
        let step = json!({
            "by": strkey(by),
            "time": v.now(),
            "opened_at": self.opened_at,
            "batches": batches,
            "absent": absent,
        });
        self.steps.push(json!({"close": step, "expect": expect}));
        r
    }

    /// Lo que se mira después de cada llamada, antes de cualquier otra: cuánto usó, quién firmó y
    /// qué avisos salieron. Una llamada que falla no publica nada.
    fn heard<T>(
        &mut self,
        what: &'static str,
        r: Result<T, Error>,
        signer: Option<&Address>,
    ) -> Result<T, Error> {
        let v = self.venue;
        let env = &v.env;
        v.measures.borrow_mut().push(measure(env, what, 0));
        let auths = env.auths();
        let notices: List<Text> = env
            .events()
            .all()
            .events()
            .iter()
            .map(notice_name)
            .collect();
        if r.is_ok() {
            let signers: List<&Address> = auths.iter().map(|(who, _)| who).collect();
            assert_eq!(
                signers,
                signer.into_iter().collect::<List<_>>(),
                "{}: quién firma {what}",
                self.name
            );
            assert!(!notices.is_empty(), "{}: {what} no avisó", self.name);
        } else {
            assert!(notices.is_empty(), "{}: {what} falló y avisó", self.name);
        }
        self.notices.extend(notices);
        if r.is_ok() {
            // La entrada más grande que quedó escrita: el evento o su última tanda.
            let event = self.event();
            let mut size = 0;
            if event.batches > 0 {
                size = entry_size(env, self.batch(event.batches));
            }
            v.measures.borrow_mut().last_mut().unwrap().largest_entry =
                size.max(entry_size(env, event));
        }
        r
    }

    // ------------------------------------------------------------ lo que quedó

    fn event(&self) -> Event {
        self.venue.c().get_event(&self.id).expect("el evento")
    }

    fn batch(&self, batch: u32) -> Batch {
        self.venue
            .c()
            .get_batch(&self.id, &batch)
            .expect("la tanda")
    }

    /// Las líneas que eligió una tanda, primero los premios y después los suplentes.
    fn selected(&self, batch: u32) -> List<u32> {
        to_std(&self.batch(batch).selected.expect("la tanda grabada"))
    }

    fn resolution(&self, batch: u32) -> absences::Resolution {
        let b = self.batch(batch);
        let absent = self.absent.get(&batch).cloned().unwrap_or_default();
        absences::resolve(b.prizes, b.alternates, &u32s(&self.venue.env, &absent)).unwrap()
    }

    /// Quién se llevó cada premio de una tanda, o nadie.
    fn owners(&self, batch: u32) -> List<Option<u32>> {
        let selected = self.selected(batch);
        let r = self.resolution(batch);
        r.owners[..self.batch(batch).prizes as usize]
            .iter()
            .map(|&o| (o != absences::NO_OWNER).then(|| selected[o as usize]))
            .collect()
    }

    /// Los lugares usados de una tanda, que quedan afuera desde la siguiente: los premios y los
    /// suplentes que se llamaron.
    fn used(&self, batch: u32) -> List<u32> {
        let n = self.batch(batch).prizes + self.resolution(batch).consumed;
        self.selected(batch)[..n as usize].to_vec()
    }

    /// Quienes ganaron en las tandas ya resueltas, como los guarda el contrato.
    fn won(&self) -> List<u32> {
        Lines::unpack(&self.event().won).as_slice().to_vec()
    }

    fn retired(&self) -> List<u32> {
        Lines::unpack(&self.event().retired).as_slice().to_vec()
    }

    fn who(&self, line: u32) -> &str {
        &self.list[line as usize]
    }

    fn sealed_json(&self, batch: u32) -> Value {
        let b = self.batch(batch);
        assert_eq!(b.count as usize, self.list.len());
        let out = out_of(&self.event(), b.pool);
        json!({
            "ok": true,
            "round": b.round,
            "count": b.count,
            "commitment": to_hex(&b.commitment.to_array()),
            "eligible": b.count - out.len() as u32,
        })
    }

    /// Escribe la noche ya, porque el evento se va a ir de la red.
    fn write_down(mut self) -> Self {
        self.written = Some(self.to_json());
        self
    }

    /// La noche entera, para que la referencia la rehaga. Cada paso, en un renglón.
    fn to_json(&self) -> Text {
        if let Some(written) = &self.written {
            return written.clone();
        }
        let event = self.event();
        let mut won = self.won();
        let mut batches = List::new();
        for b in 1..=event.batches {
            if self.batch(b).selected.is_none() {
                continue;
            }
            if b == event.batches {
                won.extend(self.used(b));
            }
            batches.push(json!({"batch": b, "owners": self.owners(b), "used": self.used(b)}));
        }
        won.sort_unstable();
        won.dedup();
        let last = json!({
            "batches": batches,
            "won": won,
            "retired": self.retired(),
            "closed": event.closed,
        });
        let steps: List<Text> = self.steps.iter().map(|s| format!("   {s}")).collect();
        format!(
            "  {{\n   \"name\": {},\n   \"list\": {},\n   \"steps\": [\n{}\n   ],\n   \"notices\": {},\n   \"final\": {last}\n  }}",
            json!(self.name),
            list_json(&self.list),
            steps.join(",\n"),
            json!(self.notices),
        )
    }
}

fn answer<T, C: core::fmt::Debug>(
    r: Result<Result<T, C>, Result<Error, soroban_sdk::InvokeError>>,
) -> Result<T, Error> {
    match r {
        Ok(v) => Ok(v.expect("una respuesta que se lee")),
        Err(e) => Err(e.expect("un error del contrato, no una llamada cortada")),
    }
}

/// Quiénes no pueden salir en una tanda, como los dejó su sello: `Re`, o `W ∪ Re` (§7.1).
fn out_of(event: &Event, pool: Pool) -> List<u32> {
    let retired = Lines::unpack(&event.retired);
    let out = match pool {
        Pool::Everyone => retired,
        Pool::Remaining => Lines::union(&Lines::unpack(&event.won), &retired).unwrap(),
    };
    out.as_slice().to_vec()
}

/// «opened», «sealed:2», «drawn:1» o «closed».
fn notice_name(e: &xdr::ContractEvent) -> Text {
    let xdr::ContractEventBody::V0(body) = &e.body;
    let xdr::ScVal::Symbol(name) = &body.topics[0] else {
        panic!("un aviso sin nombre");
    };
    let name = Text::from_utf8(name.0.as_slice().to_vec()).unwrap();
    match body.topics.get(2) {
        Some(xdr::ScVal::U32(batch)) => format!("{name}:{batch}"),
        _ => name,
    }
}

fn text(s: &String) -> Text {
    let mut raw = std::vec![0u8; s.len() as usize];
    s.copy_into_slice(&mut raw);
    Text::from_utf8(raw).unwrap()
}

fn strkey(a: &Address) -> Text {
    text(&a.to_string())
}

fn error_json(e: Error) -> Value {
    json!({"error": format!("{e:?}"), "code": e as u32})
}

fn seal_json(a: &SealArgs) -> Value {
    json!({
        "add_count": a.add_count,
        "add_hash": to_hex(&a.add_hash.to_array()),
        "retire": to_std(&a.retire),
        "absent": to_std(&a.absent),
        "prizes": a.prizes,
        "alternates": a.alternates,
        "pool": if a.pool == Pool::Everyone { "everyone" } else { "remaining" },
        "when": match a.when {
            When::Now(margin) => json!({"now": margin}),
            When::At(round) => json!({"at": round}),
        },
        "program": to_hex(&a.program.to_array()),
        "meta": text(&a.meta),
    })
}

/// La lista, con cada tramo seguido de «Persona N» escrito como `[desde, hasta]`.
fn list_json(list: &[Text]) -> Value {
    let mut out: List<Value> = List::new();
    let mut run: Option<(u32, u32)> = None;
    for s in list {
        let n: Option<u32> = s.strip_prefix("Persona ").and_then(|n| n.parse().ok());
        run = match (run, n) {
            (Some((from, to)), Some(n)) if n == to + 1 => Some((from, n)),
            (previous, n) => {
                if let Some((from, to)) = previous {
                    out.push(json!([from, to]));
                }
                if n.is_none() {
                    out.push(json!(s));
                }
                n.map(|n| (n, n))
            }
        };
    }
    if let Some((from, to)) = run {
        out.push(json!([from, to]));
    }
    Value::Array(out)
}

// ------------------------------------------------------------------ correr las noches

type Story = for<'a> fn(&'a Venue) -> List<Night<'a>>;

const STORIES: [(&str, Story); 14] = [
    ("charla", charla),
    ("feria", feria),
    ("sin-internet", sin_internet),
    ("sigue-el-celular", sigue_el_celular),
    ("lista-corregida", lista_corregida),
    ("nombre-corregido-tarde", nombre_corregido_tarde),
    ("sin-suplentes", sin_suplentes),
    ("otra-vuelta-con-todos", otra_vuelta_con_todos),
    ("turnos", turnos),
    ("participaciones", participaciones),
    ("institucion", institucion),
    ("un-sorteo-por-dia", un_sorteo_por_dia),
    ("noche-que-sale-mal", noche_que_sale_mal),
    ("el-mas-grande", el_mas_grande),
];

/// Corre una noche con el contrato en Rust y la compara con la que está escrita en `noches/`.
fn run(file: &str) {
    let story = STORIES.iter().find(|(name, _)| *name == file).unwrap().1;
    let venue = Venue::new(None);
    let got = written(&story(&venue));
    match std::env::var("TINKAZO_V3_NOCHES") {
        Ok(dir) => std::fs::write(format!("{dir}/{file}.json"), got).unwrap(),
        Err(_) => compare(file, &got),
    }
}

fn written(nights: &[Night]) -> Text {
    let nights: List<Text> = nights.iter().map(|n| n.to_json()).collect();
    format!("[\n{}\n]\n", nights.join(",\n"))
}

fn compare(file: &str, got: &str) {
    let path = format!("{}/noches/{file}.json", env!("CARGO_MANIFEST_DIR"));
    let want =
        std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("no se pudo leer {path} ({e})"));
    let parse = |s: &str| serde_json::from_str::<List<Value>>(s).unwrap();
    let (got, want) = (parse(got), parse(&want));
    assert_eq!(got.len(), want.len(), "{file}: cuántos eventos");
    for (g, w) in got.iter().zip(&want) {
        let (a, b) = (
            g["steps"].as_array().unwrap(),
            w["steps"].as_array().unwrap(),
        );
        for (i, (a, b)) in a.iter().zip(b).enumerate() {
            assert_eq!(a, b, "{file}, {}: paso {i}", g["name"]);
        }
        assert_eq!(g, w, "{file}, {}", g["name"]);
    }
}

/// Todas las noches con el contrato compilado, el que se subiría: dan lo mismo, y cada llamada de
/// cada noche entra en los límites de una transacción de la red principal.
#[test]
fn las_noches_con_el_contrato_compilado() {
    let wasm = compiled_wasm();
    let mut calls = 0;
    let mut heaviest: List<Measure> = List::new();
    for (file, story) in STORIES {
        let venue = Venue::new(Some(&wasm));
        compare(file, &written(&story(&venue)));
        let measures = venue.measures.take();
        require_within_limits(&measures, file);
        calls += measures.len();
        for m in measures {
            match heaviest.iter_mut().find(|h| h.what == m.what) {
                Some(h) if h.instructions >= m.instructions => {}
                Some(h) => *h = m,
                None => heaviest.push(m),
            }
        }
    }
    print(
        &heaviest,
        &format!("La llamada con más instrucciones de cada clase, entre las {calls} de todas las noches, WASM"),
    );
}

// ------------------------------------------------------------------ las historias

#[test]
fn una_charla_de_69_personas() {
    run("charla");
}

/// Tres premios chicos con dos suplentes, y el mayor aparte y sin suplentes. Dos personas llegan
/// entre los dos sorteos, y una de las que ganó ya se fue. Los dos números son de drand.
fn charla(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("charla", "charla");
    n.open(&v.setup()).unwrap();
    // Los tres chicos, con las 67 personas que ya están.
    let small = Ask {
        names: people(1, 67),
        ..prizes(3, 2)
    };
    assert_eq!(n.seal(&v.organizer, 1, &small), Ok(R0));
    v.at(R0_TIME);
    assert_eq!(n.draw(1).unwrap(), [20, 2, 54, 55, 45]);
    // Llegan Nora y Beto. Quien ganó el segundo premio ya se fue.
    v.at(R1_TIME - 30);
    let grand = Ask {
        names: names(&["Nora Rojas", "Beto Salas"]),
        absent: [1].into(),
        ..prizes(1, 0)
    };
    assert_eq!(n.seal(&v.organizer, 2, &grand), Ok(R1));
    // Quedan afuera las tres que ganaron y la suplente que se llamó. La otra suplente sigue
    // participando.
    assert_eq!(n.won(), [2, 20, 54, 55]);
    v.at(R1_TIME);
    assert_eq!(n.draw(2).unwrap(), [31]);
    n.close(&v.organizer, 2, &[]).unwrap();

    assert_eq!(n.owners(1), [Some(20), Some(55), Some(54)]);
    assert_eq!(n.owners(2), [Some(31)]);
    assert_eq!(n.list.len(), 69);
    assert_eq!(
        n.notices,
        ["opened", "sealed:1", "drawn:1", "sealed:2", "drawn:2", "closed"]
    );
    std::vec![n]
}

#[test]
fn una_feria_de_2_000_personas() {
    run("feria");
}

/// Cincuenta premios chicos en un solo sorteo, con quince suplentes. Nueve de quienes ganaron no
/// están y tampoco el primer suplente: diez toques en No está. Después, el mayor. Los dos números
/// son de drand.
fn feria(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("feria", "feria");
    let first = Ask {
        names: people(1, 2_000),
        ..prizes(50, 15)
    };
    n.open_with(&v.setup(), &first).unwrap();
    v.at(R0_TIME);
    let selected = n.draw(1).unwrap();
    assert_eq!(selected.len(), 65);
    // El lugar 50 es el primer suplente, que cubrió el premio 3 y tampoco está.
    let absent = [3, 8, 11, 17, 20, 26, 33, 41, 47, 50];
    v.at(R1_TIME - 30);
    let grand = Ask {
        absent: absent.into(),
        ..prizes(1, 0)
    };
    n.seal(&v.organizer, 2, &grand).unwrap();
    v.at(R1_TIME);
    assert_eq!(n.draw(2).unwrap(), [1_579]);
    n.close(&v.organizer, 2, &[]).unwrap();

    // Los cincuenta premios tienen dueño, y ninguno es alguien que no estaba.
    let owners = n.owners(1);
    assert!(owners.iter().all(|o| o.is_some()));
    for a in absent {
        assert!(!owners.contains(&Some(selected[a as usize])));
    }
    // El premio 3 pasó por el primer suplente y terminó en el décimo.
    assert_eq!(owners[3], Some(selected[59]));
    // Afuera del mayor, los cincuenta y los diez suplentes que se llamaron. Los otros cinco no.
    assert_eq!(n.won().len(), 60);
    assert!(selected[60..].iter().all(|s| !n.won().contains(s)));
    assert_eq!(
        n.notices,
        ["opened", "sealed:1", "drawn:1", "sealed:2", "drawn:2", "closed"]
    );
    std::vec![n]
}

#[test]
fn se_corta_el_internet() {
    run("sin-internet");
}

/// La respuesta del sello no llega, y la aplicación lo manda otra vez. El segundo no crea otra
/// tanda, y lo que contesta dice si el primero entró. El resultado lo graba una cuenta cualquiera.
/// Los dos números son de drand.
fn sin_internet(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("sin-internet", "sin-internet");
    let first = Ask {
        names: people(1, 40),
        valid_until: Some(T0 + 4 * MINUTE),
        ..prizes(1, 1)
    };
    n.open(&v.setup()).unwrap();
    // El primer envío entró, pero la respuesta se perdió.
    n.seal(&v.organizer, 1, &first).unwrap();
    let sealed = n.batch(1);
    // Se manda igual otra vez, 20 segundos después y también pasada su hora límite. Siempre dice
    // que esa tanda ya está: el primero entró, y alcanza con leerla. Acá cada envío va firmado de
    // nuevo. Con la misma firma lo corta la red, sin llegar al contrato (§9.7, `test_auth.rs`).
    v.at(T0 + 20);
    assert_eq!(n.seal(&v.organizer, 1, &first), Err(Error::WrongBatch));
    v.at(T0 + 4 * MINUTE + 1);
    assert_eq!(n.seal(&v.organizer, 1, &first), Err(Error::WrongBatch));
    // También se reintenta la apertura: tampoco hay otro evento.
    assert_eq!(n.open(&v.setup()), Err(Error::EventExists));
    assert_eq!(n.event().batches, 1);
    assert_eq!(n.batch(1), sealed);
    // La graba una cuenta cualquiera, y una sola vez.
    assert_eq!(n.draw(1).unwrap()[0], 2);
    assert_eq!(n.draw(1), Err(Error::AlreadyDrawn));

    // Ahora el corte es más largo y el sello no llega a tiempo. Pasada su hora límite ya no entra,
    // y lo que contesta es otra cosa: esa tanda no existe, y se puede sellar de nuevo.
    v.at(R1_TIME - 30);
    let late = Ask {
        valid_until: Some(v.now() - 1),
        ..prizes(1, 0)
    };
    assert_eq!(n.seal(&v.organizer, 2, &late), Err(Error::RequestExpired));
    n.seal(&v.organizer, 2, &prizes(1, 0)).unwrap();
    v.at(R1_TIME);
    n.draw(2).unwrap();
    // El cierre reintentado tampoco hace nada, y con el evento cerrado la clave sigue tomada.
    n.close(&v.organizer, 2, &[]).unwrap();
    assert_eq!(n.close(&v.organizer, 2, &[]), Err(Error::EventClosed));
    assert_eq!(n.open(&v.setup()), Err(Error::EventExists));

    assert_eq!(v.c().next_room(), FIRST_ROOM + 1);
    assert_eq!(
        n.notices,
        ["opened", "sealed:1", "drawn:1", "sealed:2", "drawn:2", "closed"]
    );
    std::vec![n]
}

#[test]
fn se_cuelga_la_compu_y_sigue_el_celular() {
    run("sigue-el-celular");
}

/// La compu abre y hace el primer sorteo, y se cuelga. El celular, que quedó anotado al abrir y
/// tiene otra cuenta, sigue hasta el cierre. Los dos números son de drand.
fn sigue_el_celular(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("sigue-el-celular", "sigue-el-celular");
    let first = Ask {
        names: people(1, 30),
        ..prizes(2, 2)
    };
    n.open_with(&v.setup(), &first).unwrap();
    v.at(R0_TIME);
    assert_eq!(n.draw(1).unwrap(), [3, 25, 17, 6]);
    // Desde el celular: quien ganó el primer premio no estaba, y va la tanda que sigue.
    v.at(R1_TIME - 30);
    let second = Ask {
        absent: [0].into(),
        ..prizes(1, 1)
    };
    // Una cuenta que no se anotó al abrir no puede seguir la noche.
    assert_eq!(n.seal(&v.stranger, 2, &second), Err(Error::NotOperator));
    n.seal(&v.phone, 2, &second).unwrap();
    // La compu vuelve justo en ese momento y toca lo mismo: no hay dos tandas.
    assert_eq!(n.seal(&v.organizer, 2, &second), Err(Error::WrongBatch));
    v.at(R1_TIME);
    assert_eq!(n.draw(2).unwrap(), [4, 6]);
    // Quien ganó tampoco está, y el celular cierra con esa ausencia.
    n.close(&v.phone, 2, &[0]).unwrap();

    assert_eq!(n.owners(1), [Some(17), Some(25)]);
    assert_eq!(n.owners(2), [Some(6)]);
    assert_eq!(
        n.notices,
        ["opened", "sealed:1", "drawn:1", "sealed:2", "drawn:2", "closed"]
    );
    std::vec![n]
}

#[test]
fn un_nombre_mal_escrito_alguien_repetido_y_alguien_que_pide_salir() {
    run("lista-corregida");
}

/// Se retiran las tres líneas y el nombre bien escrito va al final. Después se sortea de a uno
/// hasta que no queda nadie: salen todos menos los retirados. El primer número y el último son de
/// drand, y los del medio, de ensayo.
fn lista_corregida(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("lista-corregida", "lista-corregida");
    n.open(&v.setup()).unwrap();
    let mut first = Ask {
        names: names(&["Ana Quispe", "Nora Rojsa", "Beto Salas", "B. Salas"]),
        ..prizes(1, 0)
    };
    first.names.extend(people(1, 8));
    // En la tanda 1 no se retira a nadie: la lista todavía no se selló, y se corrige sin más.
    let early = Ask {
        retire: [0].into(),
        ..first.clone()
    };
    assert_eq!(n.seal(&v.organizer, 1, &early), Err(Error::BadDeclaration));
    n.seal(&v.organizer, 1, &first).unwrap();
    v.at(R0_TIME);
    assert_eq!(n.draw(1).unwrap(), [7]);

    // Ana pide salir, a Nora le escribieron mal el nombre y Beto está dos veces.
    v.at(R0_TIME + MINUTE);
    let fix = Ask {
        names: names(&["Nora Rojas"]),
        retire: [0, 1, 3].into(),
        ..prizes(1, 0)
    };
    n.seal(&v.organizer, 2, &fix).unwrap();
    assert_eq!(n.retired(), [0, 1, 3]);
    n.draw_trial(2);
    // Nadie se retira dos veces.
    v.at(v.now() + MINUTE);
    let again = Ask {
        retire: [1].into(),
        ..prizes(1, 0)
    };
    assert_eq!(n.seal(&v.organizer, 3, &again), Err(Error::BadDeclaration));
    // De a uno, hasta que quedan dos.
    for batch in 3..=8 {
        n.seal(&v.organizer, batch, &prizes(1, 0)).unwrap();
        n.draw_trial(batch);
        v.at(v.now() + MINUTE);
    }
    // Los dos últimos salen juntos: para sortear hacen falta dos personas.
    v.at(R1_TIME - 30);
    n.seal(&v.organizer, 9, &prizes(2, 0)).unwrap();
    v.at(R1_TIME);
    n.draw(9).unwrap();
    v.at(R1_TIME + MINUTE);
    assert_eq!(
        n.seal(&v.organizer, 10, &prizes(1, 0)),
        Err(Error::NotEnoughEligible)
    );
    n.close(&v.organizer, 9, &[]).unwrap();

    let mut everyone: List<u32> = (1..=9).flat_map(|b| n.used(b)).collect();
    everyone.sort_unstable();
    assert_eq!(everyone, [2, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    assert_eq!(n.who(12), "Nora Rojas");
    std::vec![n]
}

#[test]
fn corregir_el_nombre_de_quien_ya_gano_la_deja_salir_otra_vez() {
    run("nombre-corregido-tarde");
}

/// Lo que el contrato no puede frenar. Nora gana con el nombre mal escrito. Si después de eso se
/// retira su línea y se suma el nombre bien escrito, es una línea nueva, y puede ganar otra vez. El
/// contrato no ve nombres: a quien ya ganó no se la vuelve a sumar, y de eso se ocupa quien arma la
/// lista. Queda a la vista como el retiro de una línea que ya había ganado. Los dos números son de
/// drand.
fn nombre_corregido_tarde(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("nombre-corregido-tarde", "nombre-corregido-tarde 2");
    let mut first = Ask {
        names: names(&["Nora Rojsa"]),
        ..prizes(1, 0)
    };
    first.names.extend(people(1, 5));
    n.open_with(&v.setup(), &first).unwrap();
    v.at(R0_TIME);
    assert_eq!(n.draw(1).unwrap(), [0]);
    v.at(R1_TIME - 30);
    let fix = Ask {
        names: names(&["Nora Rojas"]),
        retire: [0].into(),
        ..prizes(6, 0)
    };
    n.seal(&v.organizer, 2, &fix).unwrap();
    v.at(R1_TIME);
    assert!(n.draw(2).unwrap().contains(&6));
    // La línea vieja está en los dos conjuntos: ganó y se retiró.
    assert_eq!((n.won(), n.retired()), (std::vec![0], std::vec![0]));
    assert_eq!((n.who(0), n.who(6)), ("Nora Rojsa", "Nora Rojas"));
    std::vec![n]
}

#[test]
fn los_suplentes_se_acaban() {
    run("sin-suplentes");
}

/// Dos premios con un solo suplente. No está quien ganó el primero y tampoco el suplente, así que
/// ese premio queda sin dueño y se sortea en otra tanda. Los dos números son de drand.
fn sin_suplentes(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("sin-suplentes", "sin-suplentes");
    let first = Ask {
        names: people(1, 18),
        ..prizes(2, 1)
    };
    n.open_with(&v.setup(), &first).unwrap();
    v.at(R0_TIME);
    assert_eq!(n.draw(1).unwrap(), [14, 5, 4]);
    v.at(R1_TIME - 30);
    // El lugar 2 es el suplente, que no se puede declarar ausente antes de llamarlo.
    let mut again = Ask {
        absent: [2, 0].into(),
        ..prizes(1, 1)
    };
    assert_eq!(n.seal(&v.organizer, 2, &again), Err(Error::BadDeclaration));
    again.absent = [0, 2].into();
    n.seal(&v.organizer, 2, &again).unwrap();
    assert_eq!(n.owners(1), [None, Some(5)]);
    // Ninguno de los tres vuelve a entrar.
    assert_eq!(n.won(), [4, 5, 14]);
    v.at(R1_TIME);
    assert_eq!(n.draw(2).unwrap(), [12, 10]);
    n.close(&v.organizer, 2, &[]).unwrap();
    assert_eq!(n.owners(2), [Some(12)]);
    std::vec![n]
}

#[test]
fn otra_vuelta_con_todos_al_final() {
    run("otra-vuelta-con-todos");
}

/// Vuelven quienes ganaron y no quienes se retiraron, y después quedan afuera otra vez. El evento
/// lo anunció al abrir. Los números de las tandas 1 y 3 son de drand, y los otros, de ensayo.
fn otra_vuelta_con_todos(v: &Venue) -> List<Night<'_>> {
    // Sin anunciarla al abrir no se puede.
    let mut plain = v.night("sin-anunciarla", "sin-anunciarla");
    let list = Ask {
        names: people(1, 12),
        ..prizes(3, 1)
    };
    plain.open(&v.setup()).unwrap();
    let everyone = Ask {
        everyone: true,
        ..list.clone()
    };
    assert_eq!(
        plain.seal(&v.organizer, 1, &everyone),
        Err(Error::BadArguments)
    );

    let mut n = v.night("otra-vuelta-con-todos", "otra-vuelta-con-todos 2");
    let mut setup = v.setup();
    setup.flags = EVERYONE_ROUNDS;
    n.open_with(&setup, &list).unwrap();
    v.at(R0_TIME);
    assert_eq!(n.draw(1).unwrap(), [6, 1, 4, 7]);
    // Quien ganó el primer premio no estaba. Otras dos personas piden salir.
    v.at(R0_TIME + MINUTE);
    let second = Ask {
        absent: [0].into(),
        retire: [0, 5].into(),
        ..prizes(1, 0)
    };
    n.seal(&v.organizer, 2, &second).unwrap();
    assert_eq!(n.won(), [1, 4, 6, 7]);
    n.draw_trial(2);
    // La vuelta con todos, con tantos premios como personas: salen las diez que no se retiraron,
    // también quienes ya ganaron y quien se declaró ausente.
    v.at(R1_TIME - 30);
    let round = Ask {
        everyone: true,
        ..prizes(10, 0)
    };
    n.seal(&v.organizer, 3, &round).unwrap();
    v.at(R1_TIME);
    let mut back = n.draw(3).unwrap();
    back.sort_unstable();
    assert_eq!(back, [1, 2, 3, 4, 6, 7, 8, 9, 10, 11]);
    // Después siguen afuera: sin gente nueva no hay a quién sortear, y con tres que llegan, sale
    // una de ellas.
    v.at(R1_TIME + MINUTE);
    assert_eq!(
        n.seal(&v.organizer, 4, &prizes(1, 0)),
        Err(Error::NotEnoughEligible)
    );
    let late = Ask {
        names: people(13, 15),
        ..prizes(1, 0)
    };
    n.seal(&v.organizer, 4, &late).unwrap();
    assert!(n.draw_trial(4)[0] >= 12);
    n.close(&v.organizer, 4, &[]).unwrap();
    std::vec![plain, n]
}

#[test]
fn un_orden_de_turnos_de_40_y_uno_de_300() {
    run("turnos");
}

/// Un premio por persona: el lugar en el que sale es su turno. Con 300, el tope de una tanda. Los
/// números son de drand.
fn turnos(v: &Venue) -> List<Night<'_>> {
    let mut forty = v.night("turnos-40", "turnos-40");
    let ask = Ask {
        names: people(1, 40),
        ..prizes(40, 0)
    };
    forty.open_with(&v.setup(), &ask).unwrap();
    let mut most = v.night("turnos-300", "turnos-300");
    let mut ask = Ask {
        names: people(1, 300),
        ..prizes(301, 0)
    };
    let mut setup = v.setup();
    setup.flags = EVERYONE_ROUNDS;
    assert_eq!(most.open_with(&setup, &ask), Err(Error::BadWinnerCount));
    ask.prizes = 300;
    most.open_with(&setup, &ask).unwrap();

    v.at(R0_TIME);
    assert_eq!(forty.draw(1).unwrap()[..5], [6, 3, 32, 8, 27]);
    assert_eq!(most.draw(1).unwrap()[..5], [50, 230, 43, 89, 14]);
    for (n, people) in [(&forty, 40u32), (&most, 300)] {
        // Todas las personas tienen su turno, y una sola vez.
        let mut all = n.selected(1);
        all.sort_unstable();
        assert_eq!(all, (0..people).collect::<List<_>>());
    }
    // Un orden de turnos deja a todos afuera de un sorteo común. En un evento que anunció otra
    // vuelta con todos, el premio de después se puede sortear igual.
    v.at(R1_TIME - 30);
    assert_eq!(
        forty.seal(&v.organizer, 2, &prizes(1, 0)),
        Err(Error::NotEnoughEligible)
    );
    let after = Ask {
        everyone: true,
        ..prizes(1, 0)
    };
    most.seal(&v.organizer, 2, &after).unwrap();
    v.at(R1_TIME);
    most.draw(2).unwrap();
    std::vec![forty, most]
}

#[test]
fn alguien_con_tres_participaciones() {
    run("participaciones");
}

/// Nora tiene tres participaciones. Gana con una, y en la tanda siguiente salen las otras dos. Los
/// dos números son de drand.
fn participaciones(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("participaciones", "participaciones 10");
    let mut first = Ask {
        names: people(1, 7),
        ..prizes(1, 0)
    };
    first.names.extend(names(&[
        "Nora Rojas (1/3)",
        "Nora Rojas (2/3)",
        "Nora Rojas (3/3)",
    ]));
    first.names.extend(people(8, 15));
    n.open_with(&v.setup(), &first).unwrap();
    v.at(R0_TIME);
    let winner = n.draw(1).unwrap()[0];
    assert_eq!(n.who(winner), "Nora Rojas (2/3)");
    // El contrato no ve nombres: las hermanas las declara la aplicación, como retiros.
    v.at(R1_TIME - 30);
    let second = Ask {
        retire: [7, 9].into(),
        ..prizes(1, 0)
    };
    n.seal(&v.organizer, 2, &second).unwrap();
    assert_eq!((n.won(), n.retired()), (std::vec![8], std::vec![7, 9]));
    v.at(R1_TIME);
    let winner = n.draw(2).unwrap()[0];
    assert_eq!(n.who(winner), "Persona 5");
    n.close(&v.organizer, 2, &[]).unwrap();
    std::vec![n]
}

#[test]
fn una_institucion_con_todo_anunciado() {
    run("institucion");
}

/// Diez días antes anuncia la clave, la lista cerrada de 120, la ventana y la ronda con su fecha.
/// Ese número de evento no se abre otra vez nunca, así que va sin aparatos (§5.3), y el plazo cubre
/// los cinco días que las bases dan para presentarse (§5.4). El número de la tanda es de drand.
fn institucion(v: &Venue) -> List<Night<'_>> {
    let drawn_at = drand::round_time(R4).unwrap();
    v.at(drawn_at - 10 * DAY);
    let mut n = v.night("institucion", "becas 2026, primera convocatoria");
    let list = people(1, 120);
    let mut setup = v.setup();
    setup.flags = FIXED_LIST | DURABLE_KEY;
    setup.max_batches = 1;
    setup.devices = Vec::new(&v.env);
    setup.not_before = drawn_at - DAY;
    setup.ends_at = drawn_at + 5 * DAY;
    setup.tail_days = 30;
    setup.list_lock = ListLock::Announced(v.hash(&list), 120);
    n.open(&setup).unwrap();

    let ask = Ask {
        names: list,
        when: When::At(R4),
        ..prizes(5, 10)
    };
    // Antes de la ventana no se sella, y en la ventana, solo la lista anunciada.
    assert_eq!(n.seal(&v.organizer, 1, &ask), Err(Error::OutsideWindow));
    v.at(setup.not_before);
    let mut other = ask.clone();
    other.names.pop();
    assert_eq!(n.seal(&v.organizer, 1, &other), Err(Error::ListMismatch));
    assert_eq!(n.seal(&v.organizer, 1, &ask), Ok(R4));
    // Nadie sabe nada hasta la fecha.
    v.at(drawn_at - 1);
    assert_eq!(n.draw(1), Err(Error::RoundNotReady));
    v.at(drawn_at);
    assert_eq!(n.draw(1).unwrap()[..5], [90, 34, 3, 46, 35]);
    // Un solo sorteo, como se anunció.
    assert_eq!(
        n.seal(&v.organizer, 2, &prizes(1, 0)),
        Err(Error::LimitExceeded)
    );
    // Una cuenta ajena no puede cerrar mientras corren los días para presentarse.
    v.at(drawn_at + 3 * DAY);
    assert_eq!(n.close(&v.stranger, 1, &[]), Err(Error::NotOperator));
    // Dos personas renuncian, y sus lugares pasan a los dos primeros suplentes.
    n.close(&v.organizer, 1, &[1, 4]).unwrap();
    assert_eq!(
        n.owners(1),
        [Some(90), Some(14), Some(3), Some(46), Some(29)]
    );
    assert_eq!(n.notices, ["opened", "sealed:1", "drawn:1", "closed"]);
    // La clave ya se usó: ni con el evento a la vista, ni dos años después, cuando ya no está.
    let mut again = v.setup();
    again.flags = DURABLE_KEY;
    assert_eq!(n.open(&again), Err(Error::EventExists));
    let n = n.write_down();
    v.at(drawn_at + 730 * DAY);
    assert!(v.c().get_event(&n.id).is_none());
    assert!(v.c().durable_key_used(&n.id));
    assert_eq!(
        v.open_again(&v.organizer, &n.key, DURABLE_KEY).unwrap_err(),
        Error::EventExists
    );
    // La misma clave en otra cuenta, o sin la clave durable, es otro evento con otro número: por
    // eso lo que se anuncia es el número entero.
    let other = v.open_again(&v.stranger, &n.key, DURABLE_KEY).unwrap();
    assert_ne!(other.id, n.id);
    let common = v.open_again(&v.organizer, &n.key, 0).unwrap();
    assert_ne!(common.id, n.id);
    std::vec![n]
}

/// La misma noche con el plazo antes del número, que es como no se hace (§5.4). A la media hora
/// cierra cualquiera, y las dos personas que renunciaron al tercer día quedan con su premio.
#[test]
fn una_institucion_con_el_plazo_mal_puesto() {
    let wasm = compiled_wasm();
    for code in [None, Some(wasm.as_slice())] {
        let v = Venue::new(code);
        let drawn_at = drand::round_time(R4).unwrap();
        v.at(drawn_at - DAY);
        let mut n = v.night("mal-puesto", "becas 2026, primera convocatoria");
        let mut setup = v.setup();
        setup.flags = DURABLE_KEY;
        setup.max_batches = 1;
        setup.ends_at = drawn_at - HOUR;
        let ask = Ask {
            names: people(1, 120),
            when: When::At(R4),
            ..prizes(5, 10)
        };
        n.open_with(&setup, &ask).unwrap();
        v.at(drawn_at);
        n.draw(1).unwrap();
        // Un segundo antes de la media hora todavía no puede.
        v.at(drawn_at + 1_799);
        assert_eq!(n.close(&v.stranger, 1, &[]), Err(Error::NotOperator));
        v.at(drawn_at + 1_800);
        n.close(&v.stranger, 1, &[]).unwrap();
        v.at(drawn_at + 3 * DAY);
        assert_eq!(n.close(&v.organizer, 1, &[1, 4]), Err(Error::EventClosed));
        let first: List<_> = n.selected(1)[..5].iter().map(|x| Some(*x)).collect();
        assert_eq!(n.owners(1), first, "nadie pudo pasar esos premios");
        // Y el número anunciado no vuelve.
        assert_eq!(n.open(&setup), Err(Error::EventExists));
    }
}

/// Un mes de anuncio con el plazo al máximo deja quince días para presentarse (§5.4). Con dos
/// eventos entran las dos cosas: el primero anuncia al segundo y no sella nada.
#[test]
fn un_mes_de_anuncio_y_un_mes_para_presentarse() {
    let drawn_at = drand::round_time(R4).unwrap();
    let ask = Ask {
        names: people(1, 120),
        when: When::At(R4),
        ..prizes(5, 10)
    };
    let durable = |v: &Venue, ends_at: u64| {
        let mut s = v.setup();
        s.flags = DURABLE_KEY;
        s.max_batches = 1;
        s.devices = Vec::new(&v.env);
        s.ends_at = ends_at;
        s
    };
    // Abierto al anunciar: ni un segundo más de 45 días, y ese día cierra cualquiera.
    let v = Venue::new(None);
    let opened = drawn_at - 30 * DAY;
    v.at(opened);
    let mut n = v.night("un-mes", "bases del mes");
    let too_long = durable(&v, opened + 45 * DAY + 1);
    assert_eq!(n.open(&too_long), Err(Error::BadArguments));
    n.open(&durable(&v, opened + 45 * DAY)).unwrap();
    v.at(drawn_at - HOUR);
    n.seal(&v.organizer, 1, &ask).unwrap();
    v.at(drawn_at);
    n.draw(1).unwrap();
    v.at(drawn_at + 15 * DAY);
    assert_eq!(n.close(&v.stranger, 1, &[]), Err(Error::NotOperator));
    v.at(drawn_at + 15 * DAY + 1);
    n.close(&v.stranger, 1, &[]).unwrap();

    // Con dos eventos: el que anuncia lleva en sus bases el número durable del que sortea.
    let v = Venue::new(None);
    v.at(opened);
    let mut n = v.night("sorteo", "bases del mes");
    let number = v.c().event_id(&v.organizer, &n.key, &true);
    let terms = [format!(
        "El sorteo es el evento {}",
        to_hex(&number.to_array())
    )];
    let mut notice = v.night("anuncio", "anuncio del mes");
    let mut s = v.setup();
    s.ends_at = drawn_at;
    s.terms = v.hash(&terms);
    notice.open(&s).unwrap();
    v.at(drawn_at - HOUR);
    n.open_with(&durable(&v, drawn_at + 44 * DAY), &ask)
        .unwrap();
    assert_eq!(n.id, number);
    notice.close(&v.organizer, 0, &[]).unwrap();
    v.at(drawn_at);
    n.draw(1).unwrap();
    v.at(drawn_at + 30 * DAY);
    assert_eq!(n.close(&v.stranger, 1, &[]), Err(Error::NotOperator));
    n.close(&v.organizer, 1, &[1, 4]).unwrap();
}

#[test]
fn un_programa_que_pide_un_sorteo_por_dia() {
    run("un-sorteo-por-dia");
}

/// Treinta días, un evento por día con su clave, y cada pedido se manda tres veces. Nunca hay dos
/// por el mismo día. El número del primer día es de drand, y los otros, de ensayo.
fn un_sorteo_por_dia(v: &Venue) -> List<Night<'_>> {
    let mut days = List::new();
    let ask = Ask {
        names: people(1, 30),
        ..prizes(1, 1)
    };
    for day in 0..30u64 {
        v.at(T0 + day * DAY);
        let name = format!("dia-{:02}", day + 1);
        let mut n = v.night(&name, &name);
        let mut setup = v.setup();
        setup.flags = DURABLE_KEY;
        setup.max_batches = 1;
        setup.ends_at = v.now() + HOUR;
        setup.tail_days = 1;
        assert_eq!(n.open_with(&setup, &ask), Ok(FIRST_ROOM + day));
        // El mismo pedido otra vez, y otra vez con otra lista: ninguno crea otro sorteo.
        assert_eq!(n.open_with(&setup, &ask), Err(Error::EventExists));
        v.at(v.now() + 10);
        let other = Ask {
            names: people(1, 31),
            ..ask.clone()
        };
        assert_eq!(n.open_with(&setup, &other), Err(Error::EventExists));
        if day == 0 {
            v.at(R0_TIME);
            assert_eq!(n.draw(1).unwrap(), [22, 29]);
        } else {
            n.draw_trial(1);
        }
        days.push(n.write_down());
    }
    assert_eq!(v.c().next_room(), FIRST_ROOM + 30);

    // Un mes después los eventos ya no están en la red, y un pedido que se manda otra vez sigue sin
    // crear un segundo sorteo del mismo día.
    v.at(T0 + 60 * DAY);
    for n in &days {
        assert!(v.c().get_event(&n.id).is_none());
        assert_eq!(
            v.open_again(&v.organizer, &n.key, DURABLE_KEY).unwrap_err(),
            Error::EventExists
        );
    }
    assert_eq!(v.c().next_room(), FIRST_ROOM + 30);
    // Eso lo da la clave durable. Sin ella, la clave se puede volver a usar cuando el evento se va.
    let plain = v.night("sin-clave-durable", "sin-clave-durable");
    v.open_again(&v.organizer, &plain.key, 0).unwrap();
    assert_eq!(
        v.open_again(&v.organizer, &plain.key, 0).unwrap_err(),
        Error::EventExists
    );
    v.at(T0 + 90 * DAY);
    v.open_again(&v.organizer, &plain.key, 0).unwrap();
    days
}

#[test]
fn la_noche_que_sale_mal() {
    run("noche-que-sale-mal");
}

/// Quien organiza sella la última tanda justo en su plazo y no vuelve. Nadie graba el número.
/// Una cuenta ajena cierra cuando se puede, otra graba, y todo lo que se había grabado queda. Los
/// dos números son de drand.
fn noche_que_sale_mal(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("noche-que-sale-mal", "noche-que-sale-mal");
    let mut setup = v.setup();
    setup.ends_at = R1_TIME - 30;
    let first = Ask {
        names: people(1, 30),
        ..prizes(2, 2)
    };
    n.open_with(&setup, &first).unwrap();
    v.at(R0_TIME);
    n.draw(1).unwrap();
    v.at(setup.ends_at);
    let last = Ask {
        absent: [1].into(),
        ..prizes(1, 1)
    };
    n.seal(&v.organizer, 2, &last).unwrap();
    let (night, first) = (n.event(), n.batch(1));

    // Una cuenta ajena espera a que pase media hora del número, aunque nadie lo haya grabado.
    v.at(setup.ends_at + 1);
    assert_eq!(n.close(&v.stranger, 2, &[]), Err(Error::NotOperator));
    v.at(R1_TIME + 30 * MINUTE - 1);
    assert_eq!(n.close(&v.stranger, 2, &[]), Err(Error::NotOperator));
    v.at(R1_TIME + 30 * MINUTE);
    // No puede declarar ausente a nadie ni decir otra cantidad de sorteos.
    assert_eq!(n.close(&v.stranger, 2, &[0]), Err(Error::BadDeclaration));
    assert_eq!(n.close(&v.stranger, 1, &[]), Err(Error::WrongBatch));
    n.close(&v.stranger, 2, &[]).unwrap();
    // Grabar vale también después del cierre.
    assert_eq!(n.draw(2).unwrap(), [17, 18]);
    // Quien organiza vuelve tarde: ya no puede declarar a quien no estaba.
    v.at(R1_TIME + 2 * HOUR);
    assert_eq!(n.close(&v.organizer, 2, &[0]), Err(Error::EventClosed));
    assert_eq!(
        n.seal(&v.organizer, 3, &prizes(1, 0)),
        Err(Error::EventClosed)
    );

    // Lo que estaba grabado quedó igual, y lo único que cambió del evento es que está cerrado.
    assert_eq!(n.batch(1), first);
    let closed = Event {
        closed: true,
        ..night
    };
    assert_eq!(n.event(), closed);
    assert_eq!(n.owners(1), [Some(20), Some(29)]);
    assert_eq!(n.owners(2), [Some(17)]);
    assert_eq!(
        n.notices,
        ["opened", "sealed:1", "drawn:1", "sealed:2", "closed", "drawn:2"]
    );
    std::vec![n]
}

#[test]
fn el_evento_mas_grande() {
    run("el-mas-grande");
}

/// Las 64 tandas, de 16 premios, hasta los 1.024 afuera justos, en tres cuartos de hora. Los
/// números de las tandas 1 y 63 son de drand, y el de la 63 lo trae el sello de la 64. Los otros
/// son de ensayo. `las_noches_con_el_contrato_compilado` mide cada llamada.
fn el_mas_grande(v: &Venue) -> List<Night<'_>> {
    let mut n = v.night("el-mas-grande", "el-mas-grande");
    let first = Ask {
        names: people(1, 1_500),
        ..prizes(16, 0)
    };
    n.open_with(&v.setup(), &first).unwrap();
    v.at(R0_TIME);
    n.draw(1).unwrap();
    for batch in 2..=62u32 {
        v.at(R0_TIME + 40 * (batch as u64 - 1));
        let mut ask = prizes(16, 0);
        // Cada diez tandas llegan tres personas más.
        if batch.is_multiple_of(10) {
            let count = n.list.len() as u32;
            ask.names = people(count + 1, count + 3);
        }
        n.seal(&v.organizer, batch, &ask).unwrap();
        n.draw_trial(batch);
    }
    v.at(R1_TIME - 30);
    assert_eq!(n.seal(&v.organizer, 63, &prizes(16, 0)), Ok(R1));
    v.at(R1_TIME);
    // Con 1.008 afuera entran 16 lugares más, ni uno más.
    let mut last = Ask {
        prev_round: Some(R1),
        ..prizes(17, 0)
    };
    assert_eq!(n.seal(&v.organizer, 64, &last), Err(Error::LimitExceeded));
    last.prizes = 16;
    n.seal(&v.organizer, 64, &last).unwrap();
    n.draw_trial(64);
    assert_eq!(
        n.seal(&v.organizer, 65, &prizes(1, 0)),
        Err(Error::LimitExceeded)
    );
    n.close(&v.organizer, 64, &[]).unwrap();

    // Mil veinticuatro premios para mil veinticuatro personas distintas.
    let mut winners: List<u32> = (1..=64).flat_map(|b| n.used(b)).collect();
    winners.sort_unstable();
    winners.dedup();
    assert_eq!(winners.len(), MAX_OUT as usize);
    assert_eq!(n.list.len(), 1_518);
    std::vec![n]
}
