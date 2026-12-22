//! Noches al azar contra el .wasm que se subiría, con las reglas escritas acá de nuevo desde
//! `docs/protocolo-v3.md`, sin usar nada del contrato ni de la referencia en TypeScript.
//!
//! Dos organizadoras, sus aparatos y una cuenta ajena usan el mismo contrato a la vez: abren,
//! sellan, graban, cierran y estiran, bien y mal, con la hora y el número de bloque saltando
//! juntos. Las firmas son 240 rondas de quicknet de verdad (`firmas.json`). Después de cada
//! llamada se exige:
//!
//! - que dé lo que dicen las tablas, y nunca un pánico salvo con un punto que no es de la curva,
//! - que una llamada que falla deje el estado idéntico, también la vida de cada entrada,
//! - que una llamada en un evento no toque nada de otro,
//! - que tandas, cantidad y rondas solo crezcan, y que lo sellado y lo grabado no cambie,
//! - que los elegidos sean distintos, menores que la cantidad, sin nadie de `W` en una tanda
//!   normal y sin nadie de `Re` nunca, y los mismos de la cuenta hecha a mano,
//! - que todo lo sellado se pueda grabar mientras su entrada viva, y que viva lo prometido.
//!
//! El Rust nativo corre la misma noche y tiene que dar lo mismo, byte por byte.
//! `TINKAZO_V3_SEMILLAS=desde..hasta` cambia cuántas noches se corren.
extern crate std;

use crate::testutil::*;
use crate::*;
use sha2::{Digest as _, Sha256};
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, Events as _, Ledger as _},
    xdr::{Limits, ReadXdr, ScVal},
    Address, BytesN, Env, String, TryFromVal as _, Vec,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    format,
    string::String as Text,
    vec::Vec as List,
};

type Set = BTreeSet<u32>;
type H32 = [u8; 32];

const G: u64 = 1_692_803_367;

// ------------------------------------------------------------------ el azar y las firmas

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn range(&mut self, a: u32, b: u32) -> u32 {
        a + self.below((b - a + 1) as u64) as u32
    }
    fn chance(&mut self, percent: u64) -> bool {
        self.below(100) < percent
    }
    fn pick<T: Clone>(&mut self, items: &[T]) -> T {
        items[self.below(items.len() as u64) as usize].clone()
    }
    fn hash(&mut self) -> H32 {
        let mut h = [0; 32];
        for c in h.chunks_mut(8) {
            c.copy_from_slice(&self.next().to_be_bytes());
        }
        h
    }
}

struct Beacons(BTreeMap<u64, ([u8; 96], H32)>);

impl Beacons {
    fn load() -> Beacons {
        let v: serde_json::Value = serde_json::from_str(include_str!("firmas.json")).unwrap();
        let mut m = BTreeMap::new();
        for b in v.as_array().unwrap() {
            m.insert(
                b[0].as_u64().unwrap(),
                (
                    hex(b[1].as_str().unwrap()).try_into().unwrap(),
                    hex(b[2].as_str().unwrap()).try_into().unwrap(),
                ),
            );
        }
        assert!(m.len() >= 200);
        Beacons(m)
    }
    /// La primera ronda guardada que nace desde `t`, salteando `skip`.
    fn from(&self, t: u64, skip: usize) -> Option<u64> {
        self.0
            .keys()
            .copied()
            .filter(|r| born(*r) >= t as u128)
            .nth(skip)
    }
}

fn born(round: u64) -> u128 {
    G as u128 + (round as u128 - 1) * 3
}

// ------------------------------------------------------------------ las reglas, a mano

fn sha(parts: &[&[u8]]) -> H32 {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p);
    }
    h.finalize().into()
}

/// §7.2: la lista de quienes pueden salir escrita entera, y la cuenta de la v2 encima, con la
/// huella de ese evento y esa tanda.
fn choose(randomness: &H32, id: &H32, number: usize, t: &Tanda) -> List<u32> {
    let (count, out, places) = (t.count, &t.out, t.prizes + t.alternates);
    let number = (number as u32).to_be_bytes();
    let hash = sha(&[b"tinkazo-v3/cuenta", id, &number, &t.commitment]);
    let can: List<u32> = (0..count).filter(|x| !out.contains(x)).collect();
    let mut chosen: List<u32> = List::new();
    let mut ctr = 0u32;
    while chosen.len() < places as usize {
        let h = sha(&[randomness, &hash, &ctr.to_be_bytes()]);
        let p = u64::from_be_bytes(h[..8].try_into().unwrap()) % can.len() as u64;
        let line = can[p as usize];
        if !chosen.contains(&line) {
            chosen.push(line);
        }
        ctr += 1;
    }
    chosen
}

/// §8.2: cada ausencia tiene que ser de quien tiene un premio en ese momento, y su premio pasa
/// al suplente que sigue. Devuelve cuántos suplentes se llamaron.
fn absences_ok(prizes: u32, alternates: u32, absent: &[u32]) -> Option<u32> {
    let mut holder: List<Option<u32>> = (0..prizes).map(Some).collect();
    let mut called = 0;
    for a in absent {
        let prize = holder.iter().position(|h| *h == Some(*a))?;
        holder[prize] = if called < alternates {
            called += 1;
            Some(prizes + called - 1)
        } else {
            None
        };
    }
    Some(called)
}

#[derive(Clone, Debug)]
struct Tanda {
    round: u64,
    count: u32,
    commitment: H32,
    prizes: u32,
    alternates: u32,
    everyone: bool,
    /// Quiénes no pueden salir en esta tanda.
    out: Set,
    selected: Option<List<u32>>,
    /// Esta entrada venció sola: alguien estiró la del evento y no la de la tanda.
    missing: bool,
}

#[derive(Clone, Debug)]
struct Noche {
    organizer: usize,
    key: H32,
    /// El número del evento, hecho a mano (§5.1).
    id: H32,
    opened_at: u64,
    room: u64,
    devices: List<usize>,
    flags: u32,
    max_batches: u32,
    not_before: u64,
    ends_at: u64,
    tail_days: u32,
    lock: Option<(H32, u32)>,
    closed: bool,
    batches: List<Tanda>,
    /// Quienes ganaron, sin la última tanda.
    won: Set,
    retired: Set,
    /// Hasta cuándo se prometió la vida en cada llamada: su hora, su bloque, la hora final y
    /// cuántas tandas había, que son las que esa promesa cubre además del evento.
    promises: List<(u64, u32, u64, usize)>,
}

impl Noche {
    fn count(&self) -> u32 {
        self.batches.last().map_or(0, |b| b.count)
    }
    fn commitment(&self) -> H32 {
        self.batches.last().map_or([0; 32], |b| b.commitment)
    }
    fn operator(&self, who: usize) -> bool {
        who == self.organizer || self.devices.contains(&who)
    }
    /// §5.4: vive hasta la última ronda (o el plazo) más `tail_days`, con bloques de 2,5
    /// segundos o más lentos desde esa promesa. `batch` 0 es el evento.
    fn must_live(&self, batch: usize, now: u64, seq: u32) -> bool {
        self.promises.iter().any(|(t, s, until, batches)| {
            batch <= *batches && now <= *until && (seq - s) as u64 * 5 <= (now - t) * 2
        })
    }
    fn promise(&mut self, now: u64, seq: u32) {
        let last = self.batches.last().map_or(0, |b| born(b.round) as u64);
        let until = last.max(self.ends_at) + self.tail_days as u64 * 86_400;
        // Más allá del máximo de la red (3.110.399 bloques) no se puede prometer.
        self.promises.push((
            now,
            seq,
            until.min(now + 3_110_399 * 5 / 2),
            self.batches.len(),
        ));
    }
}

/// Una firma como la que podría mandar cualquiera.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Sig {
    Of(u64),
    /// La de una ronda con una bandera prendida.
    Flag(u64),
    /// La de una ronda con `y` tocada: no está en la curva.
    Off(u64),
    Zero,
    Generator,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum SigOk {
    Good,
    Error8,
    /// El error 8 o la llamada cortada (§10).
    Rejected,
}

impl Sig {
    fn bytes(self, b: &Beacons) -> [u8; 96] {
        match self {
            Sig::Of(r) => b.0[&r].0,
            Sig::Flag(r) => {
                let mut s = b.0[&r].0;
                s[0] |= 0x80;
                s
            }
            Sig::Off(r) => {
                let mut s = b.0[&r].0;
                s[95] ^= 1;
                s
            }
            Sig::Zero => [0; 96],
            Sig::Generator => hex(G1_GENERATOR).try_into().unwrap(),
        }
    }
    fn judge(self, round: u64) -> SigOk {
        match self {
            Sig::Of(r) if r == round => SigOk::Good,
            Sig::Of(_) | Sig::Flag(_) | Sig::Generator => SigOk::Error8,
            Sig::Off(_) | Sig::Zero => SigOk::Rejected,
        }
    }
}

#[derive(Clone, Copy, Debug)]
enum WhenArg {
    Now(u32),
    At(u64),
}

#[derive(Clone, Debug)]
struct SealArg {
    valid_until: u64,
    add_count: u32,
    add_hash: H32,
    retire: List<u32>,
    absent: List<u32>,
    prizes: u32,
    alternates: u32,
    everyone: bool,
    when: WhenArg,
    program: H32,
    meta: usize,
    sig: Option<Sig>,
}

/// Lo que tiene que dar un sello.
#[allow(clippy::large_enum_variant)]
enum Must {
    Pass(Noche),
    Fail(u32),
    /// El error 8 o cortada.
    Reject,
}

macro_rules! fail_if {
    ($cond:expr, $code:expr) => {
        if $cond {
            return Must::Fail($code);
        }
    };
}

/// La tabla de §9.1 sobre un evento que existe. Si pasa, cómo queda el evento.
fn judge_seal(n: &Noche, by: usize, batch: u32, a: &SealArg, now: u64, b: &Beacons) -> Must {
    let mut n = n.clone();
    fail_if!(n.closed, 12);
    fail_if!(!n.operator(by), 11);
    fail_if!(batch as usize != n.batches.len() + 1, 13);
    fail_if!(batch > n.max_batches, 22);
    fail_if!(a.valid_until == 0 || now > a.valid_until, 16);
    fail_if!(a.valid_until > now + 600, 21);
    fail_if!(now < n.not_before || now > n.ends_at, 17);
    let (old_count, old_commitment) = (n.count(), n.commitment());
    if let Some(prev) = n.batches.last_mut() {
        fail_if!(prev.missing, 1);
        fail_if!((now as u128) < born(prev.round), 14);
        if prev.selected.is_none() {
            match a.sig.map(|s| s.judge(prev.round)) {
                None => return Must::Fail(15),
                Some(SigOk::Error8) => return Must::Fail(8),
                Some(SigOk::Rejected) => return Must::Reject,
                Some(SigOk::Good) => {
                    let rand = b.0[&prev.round].1;
                    prev.selected = Some(choose(&rand, &n.id, batch as usize - 1, prev));
                }
            }
        }
    }
    fail_if!(a.meta > 160, 9);
    let (count, commitment) = if batch == 1 {
        fail_if!(a.add_count < 2, 3);
        if let Some((hash, count)) = n.lock {
            fail_if!(hash != a.add_hash || count != a.add_count, 18);
        }
        (a.add_count, a.add_hash)
    } else if a.add_count == 0 {
        fail_if!(a.add_hash != [0; 32], 18);
        (old_count, old_commitment)
    } else {
        fail_if!(n.flags & 1 != 0, 18);
        let count = old_count as u64 + a.add_count as u64;
        fail_if!(count > u32::MAX as u64, 18);
        let count = count as u32;
        let c = sha(&[
            b"tinkazo-v3/suma",
            &old_commitment,
            &a.add_hash,
            &count.to_be_bytes(),
        ]);
        (count, c)
    };
    match n.batches.last() {
        None => fail_if!(!a.absent.is_empty() || !a.retire.is_empty(), 19),
        Some(prev) => {
            let Some(called) = absences_ok(prev.prizes, prev.alternates, &a.absent) else {
                return Must::Fail(19);
            };
            let used = &prev.selected.as_ref().unwrap()[..(prev.prizes + called) as usize];
            n.won.extend(used);
        }
    }
    for x in &a.retire {
        fail_if!(*x >= count || !n.retired.insert(*x), 19);
    }
    let places = a.prizes as u64 + a.alternates as u64;
    fail_if!(a.prizes < 1 || places > 300, 4);
    fail_if!(a.program == [0; 32], 21);
    fail_if!(a.everyone && n.flags & 4 == 0, 21);
    let all: Set = n.won.union(&n.retired).copied().collect();
    fail_if!(all.len() as u64 + places > 1_024, 22);
    let out = if a.everyone { n.retired.clone() } else { all };
    fail_if!(
        ((count as u64).saturating_sub(out.len() as u64)) < places.max(2),
        20
    );
    let round = match a.when {
        WhenArg::Now(m) => {
            fail_if!(!(30..=600).contains(&m) || now < G, 21);
            // La primera que nace `m` segundos o más después, buscada de a una.
            let wanted = (now + m as u64) as u128;
            let mut r = 1 + (now + m as u64 - G) / 3;
            while born(r) < wanted {
                r += 1;
            }
            assert!(r == 1 || born(r - 1) < wanted);
            r
        }
        WhenArg::At(r) => {
            fail_if!(r < 1, 5);
            fail_if!(born(r) > u64::MAX as u128, 6);
            fail_if!(born(r) < now as u128 + 30, 5);
            fail_if!(born(r) > now as u128 + 3_888_000, 6);
            r
        }
    };
    n.batches.push(Tanda {
        round,
        count,
        commitment,
        prizes: a.prizes,
        alternates: a.alternates,
        everyone: a.everyone,
        out,
        selected: None,
        missing: false,
    });
    Must::Pass(n)
}

// ------------------------------------------------------------------ el mundo

struct World<'a> {
    env: Env,
    kind: Kind,
    contract: Address,
    who: List<Address>,
    b: &'a Beacons,
    rng: Rng,
    nights: BTreeMap<H32, Noche>,
    durable: BTreeSet<H32>,
    next_room: u64,
    now: u64,
    seq: u32,
    hint: Option<u32>,
    trace: List<Text>,
    /// La huella de todo lo que se vio en cada llamada.
    log: List<H32>,
    tally: BTreeMap<Text, u64>,
    seed: u64,
    /// Una noche larga: pocos saltos y pocos cierres, para llegar a muchas tandas.
    long: bool,
    /// Todas las horas en que se abrió cada número.
    openings: BTreeMap<H32, List<u64>>,
    /// Los números con tandas vivas de una apertura anterior.
    stale: BTreeSet<H32>,
    /// Con empuje: entradas que vencen en plena noche, claves que se reabren y cierres de otra apertura.
    push: bool,
}

/// Las tandas de `id` que están vivas en el estado.
fn alive(st: &State, id: &H32, seq: u32) -> List<u32> {
    let mut out = List::new();
    for (k, (_, live)) in st {
        if let ScVal::Vec(Some(v)) = ScVal::from_xdr(k, Limits::none()).unwrap() {
            if let (Some(ScVal::Symbol(s)), Some(ScVal::Bytes(b)), Some(ScVal::U32(n))) =
                (v.0.first(), v.0.get(1), v.0.get(2))
            {
                if s.0.as_slice() == b"Batch" && b.0.as_slice() == id && *live >= Some(seq) {
                    out.push(*n);
                }
            }
        }
    }
    out
}

fn id_in_key(raw: &[u8]) -> Option<H32> {
    if let ScVal::Vec(Some(v)) = ScVal::from_xdr(raw, Limits::none()).unwrap() {
        if let Some(ScVal::Bytes(b)) = v.0.get(1) {
            return Some(b.0.as_slice().try_into().unwrap());
        }
    }
    None
}

/// Una entrada quedó igual: el mismo dato y la misma vida. Una persistente archivada (la marca
/// durable y la instancia) la restaura quien la lee, y eso solo le cambia la vida.
fn untouched(
    key: &[u8],
    before: Option<&(List<u8>, Option<u32>)>,
    after: Option<&(List<u8>, Option<u32>)>,
    seq: u32,
) -> bool {
    if before == after {
        return true;
    }
    let (Some(b), Some(a)) = (before, after) else {
        return false;
    };
    let persistent = match ScVal::from_xdr(key, Limits::none()).unwrap() {
        ScVal::LedgerKeyContractInstance => true,
        ScVal::Vec(Some(v)) => {
            matches!(&v.0[0], ScVal::Symbol(s) if s.0.as_slice() == b"Durable")
        }
        _ => false,
    };
    persistent && a.0 == b.0 && b.1 < Some(seq)
}

/// Los 32 bytes de una huella no hacen falta para leer un paso.
fn short(t: &str) -> Text {
    let mut out = Text::new();
    for (i, part) in t.split('[').enumerate() {
        if i > 0 {
            out.push('[');
        }
        match part.split_once(']') {
            Some((list, rest)) if list.split(", ").count() == 32 => {
                out.push_str("#]");
                out.push_str(rest);
            }
            _ => out.push_str(part),
        }
    }
    out
}

impl<'a> World<'a> {
    fn new(seed: u64, kind: Kind, b: &'a Beacons, push: bool) -> World<'a> {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.mock_all_auths();
        // Las vidas de la red principal.
        env.ledger().with_mut(|l| {
            l.timestamp = T0;
            l.sequence_number = 60_000_000;
            l.min_persistent_entry_ttl = 2_073_600;
            l.min_temp_entry_ttl = 17_280;
            l.max_entry_ttl = 3_110_400;
        });
        let contract = register_as(&env, kind);
        let who = (0..6).map(|_| Address::generate(&env)).collect();
        let mut w = World {
            env,
            kind,
            contract,
            who,
            b,
            rng: Rng(seed.wrapping_mul(0x1234_5678_9abc_def1)),
            nights: BTreeMap::new(),
            durable: BTreeSet::new(),
            next_room: FIRST_ROOM,
            now: T0,
            seq: 60_000_000,
            hint: None,
            trace: List::new(),
            log: List::new(),
            tally: BTreeMap::new(),
            seed,
            long: seed % 2 == 1,
            openings: BTreeMap::new(),
            stale: BTreeSet::new(),
            push,
        };
        // Empieza en cualquier momento de las primeras dos semanas de firmas.
        let first = if w.long { 3_600 } else { 14 * 86_400 };
        w.now += w.rng.below(first);
        w.set_ledger();
        w
    }

    fn c(&self) -> TinkazoRaffleV3Client<'static> {
        TinkazoRaffleV3Client::new(&self.env, &self.contract)
    }

    fn set_ledger(&self) {
        self.env.ledger().set_timestamp(self.now);
        self.env.ledger().set_sequence_number(self.seq);
    }

    #[track_caller]
    fn bad(&self, what: &str) -> ! {
        for t in self.trace.iter().rev().take(25).rev() {
            std::println!("{}", short(t));
        }
        panic!(
            "semilla {}, {:?}, paso {}: {what}",
            self.seed,
            self.kind,
            self.trace.len()
        )
    }

    fn h(&self, h: &H32) -> BytesN<32> {
        BytesN::from_array(&self.env, h)
    }

    fn text(&self, len: usize) -> String {
        String::from_str(&self.env, &"a".repeat(len))
    }

    fn count(&mut self, what: &str) {
        *self.tally.entry(what.into()).or_default() += 1;
    }

    fn ids(&self) -> List<H32> {
        self.nights.keys().copied().collect()
    }

    // -------------------------------------------------------------- el tiempo

    fn advance(&mut self) {
        self.hint = None;
        let ids = self.ids();
        let focus = if ids.is_empty() {
            None
        } else {
            let id = self.rng.pick(&ids);
            Some(self.nights[&id].clone())
        };
        let mode = self.rng.below(if self.long { 85 } else { 100 });
        let mut to = self.now;
        match (mode, &focus) {
            (0..=14, _) => {}
            (15..=54, _) => {
                // La hora justa para que el pedido caiga en una ronda con firma guardada.
                let m = self.rng.pick(&[30u32, 30, 30, 30, 31, 45, 60, 600]);
                let skip = self.rng.pick(&[0usize, 0, 0, 1, 2]);
                if let Some(r) = self.b.from(self.now + m as u64 + 2, skip) {
                    to = born(r) as u64 - m as u64 - self.rng.below(3);
                    self.hint = Some(m);
                }
            }
            (55..=84, Some(n)) if !n.batches.is_empty() => {
                let t = born(n.batches.last().unwrap().round) as u64;
                let late = if self.long { 0 } else { 1_800 };
                let d = self.rng.pick(&[-1i64, 0, 0, 0, 1, 7, late - 1, late]);
                to = t.saturating_add_signed(d);
            }
            (85..=90, Some(n)) => to = n.ends_at + self.rng.below(2),
            (91..=93, Some(n)) => {
                // Alrededor del final de su vida.
                let until = n.promises.last().unwrap().2;
                to = (until - 1 + self.rng.below(3)).min(self.now + 6 * 86_400);
            }
            (94..=96, _) => to += self.rng.below(3 * 86_400),
            _ => to += self.rng.below(20),
        }
        let mut fast = false;
        if self.push && self.rng.chance(4) {
            if let Some(n) = &focus {
                // Justo después de su vida, con bloques rápidos: vence lo que no estiró nadie.
                let until = n.promises.last().unwrap().2;
                if until < self.now + 5 * 86_400 {
                    to = until + 600;
                    fast = true;
                    self.hint = None;
                }
            }
        }
        if to < self.now {
            to = self.now;
            self.hint = None;
        }
        let dt = to - self.now;
        // Bloques de 1, 2,5, 5 y 10 segundos.
        let mut tenths = self.rng.pick(&[10u64, 25, 50, 50, 50, 100]);
        if fast {
            tenths = 24;
        }
        self.now = to;
        self.seq += ((dt * 10 / tenths) as u32).max((dt > 0) as u32);
        self.set_ledger();
        self.settle();
    }

    /// Lo que venció, y que nada venza antes de lo prometido.
    fn settle(&mut self) {
        let c = self.c();
        for id in self.stale.clone() {
            let have = self.nights.get(&id).map_or(0, |n| n.batches.len() as u32);
            let st = state(&self.env, &self.contract);
            for b in alive(&st, &id, self.seq).into_iter().filter(|b| *b > have) {
                if c.get_batch(&self.h(&id), &b).is_some() {
                    self.bad("get_batch dio una tanda de otra apertura");
                }
                self.count("* get_batch: calló una tanda vieja viva");
            }
        }
        for id in self.ids() {
            let n = self.nights[&id].clone();
            if c.get_event(&self.h(&id)).is_none() {
                if n.must_live(0, self.now, self.seq) {
                    self.bad("un evento venció antes de lo prometido");
                }
                self.count("evento vencido");
                self.nights.remove(&id);
                continue;
            }
            for i in 0..n.batches.len() {
                let gone = c.get_batch(&self.h(&id), &(i as u32 + 1)).is_none();
                // Lo prometido después de que venció ya no la incluye.
                if gone && !n.batches[i].missing {
                    if n.must_live(i + 1, self.now, self.seq) {
                        self.bad("una tanda venció antes de lo prometido");
                    }
                    self.count("tanda vencida sola");
                }
                self.nights.get_mut(&id).unwrap().batches[i].missing = gone;
            }
        }
    }

    // -------------------------------------------------------------- lo que se exige siempre

    /// `got`: `None` si pasó, `Some(Some(código))` con un error del contrato, `Some(None)` si se
    /// cortó.
    #[allow(clippy::too_many_arguments)]
    fn check(
        &mut self,
        what: &str,
        before: &State,
        got: Option<Option<u32>>,
        want: Option<Option<u32>>,
        touched: Option<H32>,
        names: &[&str],
        signer: Option<usize>,
    ) {
        // Primero lo que solo se ve de la última llamada.
        let auths = self.env.auths();
        let notices = self.env.events().all().events().to_vec();
        let after = state(&self.env, &self.contract);
        let ok = match (&got, &want) {
            // Rechazar es dar el error 8 o cortar (§10).
            (Some(Some(8)), Some(None)) => true,
            _ => got == want,
        };
        if !ok {
            self.bad(&format!("{what}: dio {got:?} y tenía que dar {want:?}"));
        }
        match got {
            None => self.count(&format!("{what}: pasó")),
            Some(Some(e)) => self.count(&format!("{what}: error {e:02}")),
            Some(None) => self.count(&format!("{what}: cortada")),
        }
        if got.is_some() {
            let keys = before.keys().chain(after.keys());
            let seq = self.seq;
            if keys
                .into_iter()
                .any(|k| !untouched(k, before.get(k), after.get(k), seq))
            {
                self.bad("una llamada que falla cambió el estado");
            }
            if !notices.is_empty() {
                self.bad("una llamada que falla publicó un aviso");
            }
        } else {
            for key in before.keys().chain(after.keys()) {
                if untouched(key, before.get(key), after.get(key), self.seq) {
                    continue;
                }
                match (id_in_key(key), touched) {
                    (Some(id), Some(t)) if id == t => {}
                    // Solo abrir y estirar tocan la instancia.
                    (None, _) if what == "open" || what == "extend" => {}
                    _ => self.bad("una llamada tocó algo que no es de su evento"),
                }
            }
            let got_names: List<Text> = notices
                .iter()
                .map(|e| {
                    let soroban_sdk::xdr::ContractEventBody::V0(b) = &e.body;
                    match &b.topics[0] {
                        ScVal::Symbol(s) => s.0.to_utf8_string_lossy(),
                        other => format!("{other:?}"),
                    }
                })
                .collect();
            if got_names != names {
                self.bad(&format!("avisos {got_names:?} y no {names:?}"));
            }
            match signer {
                None => {
                    if !auths.is_empty() {
                        self.bad("pidió un permiso de más");
                    }
                }
                Some(s) => {
                    if auths.len() != 1 || auths[0].0 != self.who[s] {
                        self.bad("no pidió el permiso de quien llama, y solo ese");
                    }
                }
            }
        }
        // La huella de lo que se vio, para compararla con el nativo.
        let mut h = Sha256::new();
        h.update(format!("{what} {got:?} {} {}", self.now, self.seq));
        for e in &notices {
            h.update(raw_xdr(e));
        }
        for (k, (v, live)) in &after {
            h.update(k);
            h.update(v);
            h.update(format!("{live:?}"));
        }
        self.log.push(h.finalize().into());
        self.compare_all();
    }

    /// El estado de cada evento contra lo que dice la cuenta de acá.
    fn compare_all(&self) {
        let c = self.c();
        if c.next_room() != self.next_room {
            self.bad("el número de sala");
        }
        for (id, n) in &self.nights {
            let Some(e) = c.get_event(&self.h(id)) else {
                self.bad("falta un evento")
            };
            let unpack = |b: &soroban_sdk::Bytes| -> List<u32> {
                let mut raw = std::vec![0u8; b.len() as usize];
                b.copy_into_slice(&mut raw);
                raw.chunks(4)
                    .map(|x| u32::from_be_bytes(x.try_into().unwrap()))
                    .collect()
            };
            let same = e.organizer == self.who[n.organizer]
                && e.key.to_array() == n.key
                && e.opened_at == n.opened_at
                && e.room == n.room
                && e.devices.len() as usize == n.devices.len()
                && (0..n.devices.len())
                    .all(|i| e.devices.get(i as u32).unwrap() == self.who[n.devices[i]])
                && e.flags == n.flags
                && e.max_batches == n.max_batches
                && e.not_before == n.not_before
                && e.ends_at == n.ends_at
                && e.tail_days == n.tail_days
                && e.closed == n.closed
                && e.batches as usize == n.batches.len()
                && e.count == n.count()
                && e.commitment.to_array() == n.commitment()
                && unpack(&e.won) == n.won.iter().copied().collect::<List<_>>()
                && unpack(&e.retired) == n.retired.iter().copied().collect::<List<_>>();
            if !same {
                self.bad(&short(&format!(
                    "el evento quedó {e:?} y tenía que quedar {n:?}"
                )));
            }
            let mut last_round = 0;
            let mut last_count = 0;
            for (i, t) in n.batches.iter().enumerate() {
                if t.round <= last_round || t.count < last_count {
                    self.bad("una ronda o una cantidad que no crece");
                }
                (last_round, last_count) = (t.round, t.count);
                let Some(s) = c.get_batch(&self.h(id), &(i as u32 + 1)) else {
                    if t.missing {
                        continue;
                    }
                    self.bad("falta una tanda")
                };
                let selected = s.selected.as_ref().map(to_std);
                let same = s.round == t.round
                    && s.count == t.count
                    && s.commitment.to_array() == t.commitment
                    && s.prizes == t.prizes
                    && s.alternates == t.alternates
                    && (s.pool == Pool::Everyone) == t.everyone
                    && selected == t.selected
                    && s.randomness.map(|r| r.to_array())
                        == t.selected.as_ref().map(|_| self.b.0[&t.round].1);
                if !same {
                    self.bad(&format!(
                        "la tanda {} dio {selected:?} y tenía que ser {t:?}",
                        i + 1
                    ));
                }
                // Las reglas de los elegidos, sobre lo que guardó el contrato.
                if let Some(sel) = &selected {
                    let distinct: Set = sel.iter().copied().collect();
                    if distinct.len() != sel.len()
                        || sel.len() as u32 != t.prizes + t.alternates
                        || sel.iter().any(|x| *x >= t.count)
                    {
                        self.bad("elegidos repetidos, de más o fuera de la lista");
                    }
                    if sel.iter().any(|x| t.out.contains(x)) {
                        self.bad("salió alguien que estaba afuera");
                    }
                }
            }
        }
    }

    // -------------------------------------------------------------- las llamadas

    fn code<T, C: core::fmt::Debug>(
        &self,
        r: &Result<Result<T, C>, Result<Error, soroban_sdk::InvokeError>>,
    ) -> Option<Option<u32>> {
        match r {
            Ok(Ok(_)) => None,
            Ok(Err(e)) => self.bad(&format!("respuesta ilegible {e:?}")),
            Err(Ok(e)) => Some(Some(*e as u32)),
            Err(Err(_)) => Some(None),
        }
    }

    fn plan_seal(&mut self, n: &Noche) -> SealArg {
        let now = self.now;
        let r = &mut self.rng;
        let mut a = SealArg {
            valid_until: now + 240,
            add_count: 0,
            add_hash: [0; 32],
            retire: List::new(),
            absent: List::new(),
            prizes: r.pick(&[1, 1, 1, 2, 3, 5]),
            alternates: r.pick(&[0, 0, 1, 2, 3]),
            everyone: r.chance(if n.flags & 4 != 0 { 35 } else { 3 }),
            when: WhenArg::Now(self.hint.unwrap_or(30)),
            program: r.hash(),
            meta: r.pick(&[0, 0, 7, 160]),
            sig: None,
        };
        if r.chance(8) {
            a.valid_until = r.pick(&[0, now - 1, now, now + 600, now + 601]);
        }
        if (self.hint.is_none() && r.chance(70)) || r.chance(12) {
            // Una ronda escrita, de las que tienen firma.
            let lead = r.pick(&[30u64, 30, 30, 600, 86_400]);
            if let Some(x) = self.b.from(now + lead, 0) {
                a.when = WhenArg::At(x);
            }
        }
        if r.chance(4) {
            a.when = r.pick(&[
                WhenArg::Now(29),
                WhenArg::Now(601),
                WhenArg::At(0),
                WhenArg::At((now - G) / 3),
                WhenArg::At((now - G) / 3 + 900_000),
                WhenArg::At(u64::MAX),
            ]);
        }
        if r.chance(5) {
            a.program = [0; 32];
        }
        if r.chance(3) {
            a.meta = 161;
        }
        if let Some(prev) = n.batches.last() {
            let grows = if n.flags & 1 != 0 { 8 } else { 45 };
            if r.chance(grows) {
                a.add_count = r.range(1, 8);
                a.add_hash = r.hash();
            }
            if r.chance(2) {
                a.add_hash = r.hash();
            }
            if r.chance(1) {
                a.add_count = u32::MAX;
            }
            let count = n.count().saturating_add(a.add_count);
            // Ausencias que valen, en el orden en que alguien las tocaría.
            if r.chance(50) {
                let mut holder: List<Option<u32>> = (0..prev.prizes).map(Some).collect();
                let mut next = prev.prizes;
                #[allow(clippy::explicit_counter_loop)]
                for _ in 0..r.range(1, 6) {
                    let live: List<usize> =
                        (0..holder.len()).filter(|i| holder[*i].is_some()).collect();
                    if live.is_empty() {
                        break;
                    }
                    let i = r.pick(&live);
                    a.absent.push(holder[i].unwrap());
                    holder[i] = (next < prev.prizes + prev.alternates).then_some(next);
                    next += 1;
                }
            }
            if r.chance(5) {
                a.absent.push(r.range(0, prev.prizes + prev.alternates + 1));
            }
            if r.chance(35) {
                let much = if r.chance(12) { 900 } else { 4 };
                let mut seen = n.retired.clone();
                for _ in 0..r.range(1, much) {
                    let x = r.below(count as u64) as u32;
                    if seen.insert(x) {
                        a.retire.push(x);
                    }
                }
            }
            if r.chance(4) {
                let x = r.pick(&[count, u32::MAX, 0]);
                a.retire.push(x);
                if r.chance(40) {
                    a.retire.push(x);
                }
            }
            if r.chance(4) {
                if let Some(x) = n.retired.first() {
                    a.retire.push(*x);
                }
            }
            if prev.selected.is_none() {
                let known = self.b.0.contains_key(&prev.round);
                a.sig = match r.below(100) {
                    0..=79 if known => Some(Sig::Of(prev.round)),
                    0..=84 => None,
                    85..=88 => Some(Sig::Of(R0)),
                    89..=92 if known => Some(Sig::Flag(prev.round)),
                    93..=95 if known => Some(Sig::Off(prev.round)),
                    96..=97 => Some(Sig::Zero),
                    _ => Some(Sig::Generator),
                };
            } else if r.chance(15) {
                a.sig = Some(r.pick(&[Sig::Zero, Sig::Generator, Sig::Of(R0), Sig::Off(R0)]));
            }
            // Los lugares justos, uno de más, o muchos.
            let gone: Set = n.won.union(&n.retired).copied().collect();
            let left = count.saturating_sub(gone.len() as u32);
            match r.below(100) {
                0..=7 if left > 1 => {
                    a.prizes = r.range(1, left.min(300));
                    a.alternates = left.min(300) - a.prizes;
                }
                8..=11 => a.prizes = left.clamp(1, 299) + 1,
                12..=17 => a.prizes = r.range(1, 120),
                // Justo en el tope de 1.024 afuera, y uno más.
                18..=45 if count > 1_400 && (724..1_024).contains(&gone.len()) => {
                    a.absent.clear();
                    a.retire.clear();
                    a.prizes = 1_024 - gone.len() as u32;
                    a.alternates = r.range(0, 1);
                }
                _ => {}
            }
        } else {
            a.add_count = match r.below(100) {
                0..=59 => r.range(2, 40),
                60..=84 => r.range(41, 400),
                85..=94 => 2_000,
                95..=97 => r.range(0, 1),
                _ => 5_000,
            };
            a.add_hash = r.hash();
            if let Some((h, c)) = n.lock {
                if r.chance(90) {
                    (a.add_hash, a.add_count) = (h, c);
                }
            }
            if r.chance(3) {
                a.retire.push(0);
            }
            if r.chance(3) {
                a.absent.push(0);
            }
        }
        match r.below(100) {
            0 => (a.prizes, a.alternates) = (0, 1),
            1 => (a.prizes, a.alternates) = (300, 1),
            2 => (a.prizes, a.alternates) = (u32::MAX, u32::MAX),
            3 => (a.prizes, a.alternates) = (1, 299),
            _ => {}
        }
        a
    }

    fn seal_args(&self, a: &SealArg) -> SealArgs {
        SealArgs {
            valid_until: a.valid_until,
            add_count: a.add_count,
            add_hash: self.h(&a.add_hash),
            retire: u32s(&self.env, &a.retire),
            absent: u32s(&self.env, &a.absent),
            prizes: a.prizes,
            alternates: a.alternates,
            pool: if a.everyone {
                Pool::Everyone
            } else {
                Pool::Remaining
            },
            when: match a.when {
                WhenArg::Now(m) => When::Now(m),
                WhenArg::At(r) => When::At(r),
            },
            program: self.h(&a.program),
            meta: self.text(a.meta),
            prev_signature: a
                .sig
                .map(|s| BytesN::from_array(&self.env, &s.bytes(self.b))),
        }
    }

    fn pick_night(&mut self) -> Option<H32> {
        let ids = self.ids();
        // Primero los que todavía pueden sellar.
        let open: List<H32> = ids
            .iter()
            .copied()
            .filter(|i| {
                let n = &self.nights[i];
                !n.closed && self.now <= n.ends_at
            })
            .collect();
        if !open.is_empty() && self.rng.chance(92) {
            return Some(self.rng.pick(&open));
        }
        if ids.is_empty() {
            None
        } else {
            Some(self.rng.pick(&ids))
        }
    }

    fn seal(&mut self) {
        let Some(id) = self.pick_night() else {
            return self.open();
        };
        let n = self.nights[&id].clone();
        let mut ops = n.devices.clone();
        ops.push(n.organizer);
        let by = if self.rng.chance(93) {
            self.rng.pick(&ops)
        } else {
            self.rng.below(6) as usize
        };
        let next = n.batches.len() as u32 + 1;
        let batch = if self.rng.chance(95) {
            next
        } else {
            self.rng.range(0, next + 1)
        };
        let ghost = self.rng.chance(1);
        let at = if ghost { self.rng.hash() } else { id };
        let a = self.plan_seal(&n);
        self.trace.push(format!(
            "{} seal {} tanda {batch} por {by}: {a:?}",
            self.now,
            to_hex(&at[..3])
        ));
        let want = if ghost {
            Must::Fail(1)
        } else {
            judge_seal(&n, by, batch, &a, self.now, self.b)
        };
        let before = state(&self.env, &self.contract);
        let over = alive(&before, &id, self.seq).contains(&batch)
            && batch as usize == n.batches.len() + 1
            && !ghost;
        let reopened = self.openings.get(&id).is_some_and(|o| o.len() > 1);
        let twin = self
            .nights
            .values()
            .any(|m| m.organizer == n.organizer && m.key == n.key && m.flags & 2 != n.flags & 2);
        let args = self.seal_args(&a);
        let r = self
            .c()
            .try_seal(&self.who[by], &self.h(&at), &batch, &args);
        // Los avisos y los permisos se leen antes que nada más: `check` los mira primero.
        let got = self.code(&r);
        let mut names = std::vec!["sealed"];
        let mut must = None;
        match want {
            Must::Pass(mut m) => {
                if n.batches.last().is_some_and(|b| b.selected.is_none()) {
                    names.insert(0, "drawn");
                }
                // Una tanda vieja vencida sola no frena nada: no hay a qué estirarle la vida.
                if n.batches.iter().any(|b| b.missing) {
                    self.count("seal: pasó sin una tanda vieja vencida sola");
                }
                if over {
                    self.count("* seal: pasó y pisó una tanda vieja viva de otra apertura");
                }
                if reopened {
                    self.count("* seal: pasó en una clave reabierta");
                }
                if twin {
                    self.count("* seal: pasó con la durable y la común de la misma clave vivas");
                }
                m.promise(self.now, self.seq);
                if let Ok(Ok(round)) = r {
                    if round != m.batches.last().unwrap().round {
                        self.bad("devolvió otra ronda");
                    }
                }
                if n.batches.iter().any(|b| b.missing) && a.sig.is_some() {
                    self.count("* seal: grabó la anterior con una vieja vencida");
                }
                self.nights.insert(id, m);
            }
            Must::Fail(e) => must = Some(Some(e)),
            Must::Reject => must = Some(None),
        }
        self.check("seal", &before, got, must, Some(id), &names, Some(by));
        if got.is_none() {
            self.future_draw(id);
        }
    }

    /// Todo lo sellado se puede grabar mientras la entrada viva: en una copia del mundo, se
    /// adelanta el reloj entre que nace su número y el último segundo prometido, y se graba.
    fn future_draw(&mut self, id: H32) {
        let roll = self.rng.below(100);
        let spot = self.rng.below(4);
        let tenths = self.rng.pick(&[25u64, 50, 100]);
        let n = self.nights[&id].clone();
        let t = n.batches.last().unwrap().clone();
        let Some((sig, rand)) = self.b.0.get(&t.round) else {
            return;
        };
        if self.kind == Kind::Native || roll >= 40 {
            return;
        }
        let (from, until) = (born(t.round) as u64, n.promises.last().unwrap().2);
        let when = match spot {
            0 => from,
            1 => until,
            _ => from + roll * (until - from) / 40,
        };
        let mut env = Env::from_snapshot(self.env.to_snapshot());
        env.set_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.ledger().set_timestamp(when);
        env.ledger()
            .set_sequence_number(self.seq + ((when - self.now) * 10 / tenths) as u32);
        let contract = contract_address(&env, &BytesN::from_array(&env, &[0x33; 32]));
        let r = TinkazoRaffleV3Client::new(&env, &contract).try_draw(
            &BytesN::from_array(&env, &id),
            &(n.batches.len() as u32),
            &BytesN::from_array(&env, sig),
        );
        let want = choose(rand, &n.id, n.batches.len(), &t);
        match r {
            Ok(Ok(sel)) if to_std(&sel) == want => self.count("sellada y grabada en el futuro"),
            other => self.bad(&format!(
                "lo sellado no se pudo grabar a las {when}: {other:?}"
            )),
        }
    }

    fn open(&mut self) {
        let organizer = self.rng.below(2) as usize;
        let key = [self.rng.range(1, 3) as u8; 32];
        let who = self.who[organizer].clone();
        let flags = if self.rng.chance(3) {
            8
        } else {
            self.rng.below(8) as u32
        };
        let id = {
            let a: soroban_sdk::xdr::ScAddress = (&who).into();
            let xdr = raw_xdr(&ScVal::Address(a));
            // §5.1: con la clave durable, otra etiqueta.
            let tag: &[u8] = if flags & 2 != 0 {
                b"tinkazo-v3/durable"
            } else {
                b"tinkazo-v3/evento"
            };
            sha(&[tag, &xdr, &key])
        };
        let now = self.now;
        let r = &mut self.rng;
        let mut devices: List<usize> = List::new();
        for d in 0..5 {
            if d != organizer && r.chance(35) {
                devices.push(d);
            }
        }
        if r.chance(3) {
            devices.push(r.pick(&[organizer, 0, 2]));
        }
        let ends_at = match r.below(100) {
            0..=9 => now + r.below(400),
            10..=49 => now + 12 * 3_600,
            50..=79 => now + r.below(6 * 86_400),
            _ if self.long => now + 45 * 86_400,
            80..=94 => now + 45 * 86_400,
            95..=96 => now + 45 * 86_400 + 1,
            97 => now - 1,
            _ => now,
        };
        let max_batches: u32 = r.pick(&[0, 0, 0, 0, 2, 5, 64, 1, 65]);
        let not_before = if r.chance(80) {
            0
        } else {
            r.pick(&[now, now + 60, ends_at, ends_at + 1])
        };
        let tail_days: u32 = r.pick(&[1, 1, 1, 1, 2, 7, 7, 30, 30, 30, 0, 31]);
        let lock = if r.chance(25) {
            Some((r.hash(), r.range(1, 60)))
        } else {
            None
        };
        let meta: usize = r.pick(&[0, 0, 5, 160, 160, 161]);
        let valid_until = if r.chance(92) {
            now + 240
        } else {
            r.pick(&[0, now - 1, now, now + 600, now + 601])
        };
        let mut n = Noche {
            organizer,
            key,
            id,
            opened_at: now,
            room: self.next_room,
            devices: devices.clone(),
            flags,
            max_batches: if max_batches == 0 { 64 } else { max_batches },
            not_before,
            ends_at,
            tail_days,
            lock,
            closed: false,
            batches: List::new(),
            won: Set::new(),
            retired: Set::new(),
            promises: List::new(),
        };
        let first = if self.rng.chance(40) {
            let mut a = self.plan_seal(&n);
            a.valid_until = valid_until;
            Some(a)
        } else {
            None
        };
        self.trace.push(format!(
            "{now} open {} de {organizer}, hasta {valid_until}, tope {max_batches}, texto {meta}: {n:?} {first:?}",
            to_hex(&id[..3])
        ));
        let distinct: BTreeSet<usize> = devices.iter().copied().collect();
        let mut want: Option<u32> = None;
        // La tabla de §5.2, de abajo para arriba: queda el primer paso que falla.
        for (bad, code) in [
            (lock.is_some_and(|l| l.1 < 2), 3),
            (meta > 160, 9),
            (
                ends_at < now || ends_at > now + 3_888_000 || not_before > ends_at,
                21,
            ),
            (!(1..=30).contains(&tail_days), 21),
            (max_batches > 64, 21),
            (flags > 7, 21),
            (
                devices.len() > 5
                    || distinct.len() != devices.len()
                    || distinct.contains(&organizer),
                21,
            ),
            (valid_until > now + 600, 21),
            (valid_until == 0 || now > valid_until, 16),
            (
                self.nights.contains_key(&id) || self.durable.contains(&id),
                10,
            ),
        ] {
            if bad {
                want = Some(code);
            }
        }
        let mut names = std::vec!["opened"];
        if let (None, Some(a)) = (want, &first) {
            match judge_seal(&n, organizer, 1, a, now, self.b) {
                Must::Pass(m) => {
                    n = m;
                    names.push("sealed");
                }
                Must::Fail(e) => want = Some(e),
                Must::Reject => unreachable!(),
            }
        }
        let mut dev = Vec::new(&self.env);
        for d in &devices {
            dev.push_back(self.who[*d].clone());
        }
        let setup = Setup {
            devices: dev,
            flags,
            max_batches,
            not_before,
            ends_at,
            tail_days,
            list_lock: match lock {
                None => ListLock::Unannounced,
                Some((h, c)) => ListLock::Announced(self.h(&h), c),
            },
            terms: self.h(&[1; 32]),
            meta: self.text(meta),
        };
        let first = first.map(|a| {
            let s = self.seal_args(&a);
            FirstBatch {
                add_count: s.add_count,
                add_hash: s.add_hash,
                retire: s.retire,
                absent: s.absent,
                prizes: s.prizes,
                alternates: s.alternates,
                pool: s.pool,
                when: s.when,
                program: s.program,
                meta: s.meta,
            }
        });
        let before = state(&self.env, &self.contract);
        let old = alive(&before, &id, self.seq);
        let r = self
            .c()
            .try_open(&who, &self.h(&key), &setup, &first, &valid_until);
        let got = self.code(&r);
        let has_first = names.len() == 2;
        if want.is_none() {
            if let Ok(Ok(receipt)) = &r {
                if receipt.id.to_array() != id
                    || receipt.opened_at != now
                    || receipt.room != self.next_room
                    || receipt.round != n.batches.last().map(|b| b.round)
                {
                    self.bad("el recibo de la apertura");
                }
            }
            n.promise(now, self.seq);
            let times = self.openings.entry(id).or_default();
            times.push(now);
            if times.len() > 1 {
                self.count("* open: reabrió una clave común");
                if !old.is_empty() {
                    self.count("* open: reabrió con una tanda vieja viva");
                    if has_first && old.contains(&1) {
                        self.count("* open: su tanda 1 pisó una vieja viva");
                    }
                    if old.len() > 1 {
                        self.count("* open: reabrió con varias tandas viejas vivas");
                    }
                    self.stale.insert(id);
                }
            }
            if self
                .nights
                .values()
                .any(|m| m.organizer == organizer && m.key == key && m.flags & 2 != flags & 2)
            {
                self.count("* open: durable y común de la misma clave vivas a la vez");
            }
            self.next_room += 1;
            if flags & 2 != 0 {
                self.durable.insert(id);
            }
            self.nights.insert(id, n);
        }
        self.check(
            "open",
            &before,
            got,
            want.map(Some),
            Some(id),
            &names,
            Some(organizer),
        );
        if got.is_none() && has_first {
            self.future_draw(id);
        }
    }

    fn pick_draw(&mut self) -> Option<H32> {
        let ready: List<H32> = self
            .nights
            .iter()
            .filter(|(_, n)| {
                n.batches
                    .last()
                    .is_some_and(|b| b.selected.is_none() && born(b.round) <= self.now as u128)
            })
            .map(|(id, _)| *id)
            .collect();
        if !ready.is_empty() && self.rng.chance(85) {
            return Some(self.rng.pick(&ready));
        }
        let ids = self.ids();
        if ids.is_empty() {
            None
        } else {
            Some(self.rng.pick(&ids))
        }
    }

    fn draw(&mut self) {
        let Some(id) = self.pick_draw() else {
            return self.open();
        };
        let n = self.nights[&id].clone();
        let last = n.batches.len() as u32;
        let batch = if self.rng.chance(85) {
            last
        } else {
            self.rng.range(0, last + if self.push { 3 } else { 1 })
        };
        let the_batch = n.batches.get(batch.wrapping_sub(1) as usize);
        let round = the_batch.map_or(R0, |b| b.round);
        let known = self.b.0.contains_key(&round);
        let sig = match self.rng.below(100) {
            0..=84 if known => Sig::Of(round),
            85..=89 if known => Sig::Flag(round),
            90..=92 if known => Sig::Off(round),
            93 => Sig::Zero,
            94..=95 => Sig::Generator,
            _ => Sig::Of(R0),
        };
        self.trace.push(format!(
            "{} draw {} tanda {batch} con {sig:?}",
            self.now,
            to_hex(&id[..3])
        ));
        let want = match the_batch {
            None => Some(Some(1)),
            Some(t) if t.missing => Some(Some(1)),
            Some(t) if t.selected.is_some() => Some(Some(2)),
            Some(t) if (self.now as u128) < born(t.round) => Some(Some(7)),
            Some(t) => match sig.judge(t.round) {
                SigOk::Good => None,
                SigOk::Error8 => Some(Some(8)),
                SigOk::Rejected => Some(None),
            },
        };
        let before = state(&self.env, &self.contract);
        if batch > last && alive(&before, &id, self.seq).contains(&batch) {
            self.count("* draw: pidió una tanda vieja viva de otra apertura, error 1");
        }
        let r = self.c().try_draw(
            &self.h(&id),
            &batch,
            &BytesN::from_array(&self.env, &sig.bytes(self.b)),
        );
        let got = self.code(&r);
        if want.is_none() {
            let t = the_batch.unwrap();
            let sel = choose(&self.b.0[&t.round].1, &n.id, batch as usize, t);
            if let Ok(Ok(x)) = &r {
                if to_std(x) != sel {
                    self.bad("eligió otra cosa que la cuenta hecha a mano");
                }
            }
            if n.batches.iter().any(|b| b.missing) {
                self.count("* draw: grabó con una tanda vieja vencida");
            }
            if n.closed {
                self.count("* draw: grabó después del cierre");
            }
            self.nights.get_mut(&id).unwrap().batches[batch as usize - 1].selected = Some(sel);
        }
        self.check("draw", &before, got, want, Some(id), &["drawn"], None);
    }

    fn close(&mut self) {
        let ids = self.ids();
        if ids.is_empty() {
            return self.open();
        }
        let id = self.rng.pick(&ids);
        let n = self.nights[&id].clone();
        let by = if self.rng.chance(45) {
            n.organizer
        } else {
            self.rng.below(6) as usize
        };
        // En el último segundo del plazo y en el siguiente, casi siempre la cuenta ajena.
        let edge = (n.ends_at..=n.ends_at + 1).contains(&self.now);
        let by = if edge && self.rng.chance(60) { 5 } else { by };
        let count = n.batches.len() as u32;
        let batches = if self.rng.chance(85) {
            count
        } else {
            self.rng.range(0, count + 1)
        };
        let absent = if self.rng.chance(60) {
            List::new()
        } else {
            std::vec![self.rng.range(0, 3)]
        };
        // La hora de su apertura, o la de otra: un cierre viejo no sirve para la que sigue.
        let opened_at = if self.rng.chance(95) {
            n.opened_at
        } else {
            self.rng
                .pick(&[0, n.opened_at - 1, n.opened_at + 1, self.now])
        };
        let mut opened_at = opened_at;
        let mut other = false;
        if let Some(o) = self.openings.get(&id).filter(|o| o.len() > 1) {
            if self.push && self.rng.chance(35) {
                opened_at = o[o.len() - 2];
            }
            other = opened_at != n.opened_at && o.contains(&opened_at);
        }
        self.trace.push(format!(
            "{} close {} abierto a las {opened_at} por {by}, {batches} tandas, ausentes {absent:?}",
            self.now,
            to_hex(&id[..3])
        ));
        let now = self.now;
        let op = n.operator(by);
        let last = n.batches.last();
        let waits = last.is_some_and(|b| !b.missing && (now as u128) < born(b.round) + 1_800);
        let want = if opened_at != n.opened_at {
            Some(1)
        } else if n.closed {
            Some(12)
        } else if !op && (now <= n.ends_at || waits) {
            Some(11)
        } else if batches != count {
            Some(13)
        } else if absent.is_empty() {
            None
        } else {
            match last.filter(|_| op) {
                None => Some(19),
                Some(b) if b.missing => Some(1),
                Some(b) if (now as u128) < born(b.round) => Some(14),
                Some(b) if b.selected.is_none() => Some(15),
                Some(b) if absences_ok(b.prizes, b.alternates, &absent).is_none() => Some(19),
                Some(_) => None,
            }
        };
        if other {
            assert_eq!(want, Some(1));
            self.count("* close: con la hora de otra apertura de verdad, error 1");
        }
        if !op && want.is_none() && last.is_some_and(|b| b.missing) {
            self.count("* close: lo cerró un ajeno sin la última tanda en el estado");
        }
        if op && want == Some(1) && !other && opened_at == n.opened_at {
            self.count("* close: ausencias sin la última tanda, error 1");
        }
        let before = state(&self.env, &self.contract);
        let r = self.c().try_close(
            &self.who[by],
            &self.h(&id),
            &opened_at,
            &batches,
            &u32s(&self.env, &absent),
        );
        let got = self.code(&r);
        if want.is_none() {
            self.nights.get_mut(&id).unwrap().closed = true;
        }
        let want = want.map(Some);
        self.check("close", &before, got, want, Some(id), &["closed"], Some(by));
    }

    fn extend(&mut self) {
        self.trace.push(format!("{} extend", self.now));
        let before = state(&self.env, &self.contract);
        let r = self.c().try_extend();
        if !matches!(r, Ok(Ok(()))) {
            self.bad(&format!("extend: {r:?}"));
        }
        self.check("extend", &before, None, None, None, &[], None);
    }

    /// Cualquiera estira la vida de una sola entrada ajena, con la operación de la red.
    fn prod(&mut self) {
        let ids = self.ids();
        if ids.is_empty() {
            return;
        }
        let id = self.rng.pick(&ids);
        let n = self.nights[&id].clone();
        let batch = self.rng.range(0, n.batches.len() as u32);
        if batch > 0 && n.batches[batch as usize - 1].missing {
            return;
        }
        self.trace.push(format!(
            "{} alguien estira {} entrada {batch}",
            self.now,
            to_hex(&id[..3])
        ));
        self.count("entrada estirada por un ajeno");
        let id = self.h(&id);
        let key = if batch == 0 {
            DataKey::Event(id)
        } else {
            DataKey::Batch(id, batch)
        };
        self.env.as_contract(&self.contract, || {
            self.env
                .storage()
                .temporary()
                .extend_ttl(&key, 3_000_000, 3_000_000)
        });
    }

    /// Una tanda vieja vence en pleno evento: un ajeno estira solo el evento y su última tanda, y los
    /// bloques van mucho más rápido que lo prometido.
    fn outlive(&mut self) {
        let ids: List<H32> = self
            .ids()
            .into_iter()
            .filter(|i| {
                let n = &self.nights[i];
                !n.closed
                    && n.batches.len() >= 2
                    && !n.batches.last().unwrap().missing
                    && n.batches.len() < n.max_batches as usize
                    && self.now + 7_200 < n.ends_at
            })
            .collect();
        if ids.is_empty() {
            return;
        }
        let id = self.rng.pick(&ids);
        let n = self.nights[&id].clone();
        let last = n.batches.len() as u32;
        for key in [
            DataKey::Event(self.h(&id)),
            DataKey::Batch(self.h(&id), last),
        ] {
            self.env.as_contract(&self.contract, || {
                self.env
                    .storage()
                    .temporary()
                    .extend_ttl(&key, 3_110_399, 3_110_399)
            });
        }
        let st = state(&self.env, &self.contract);
        let first = raw_xdr(
            &ScVal::try_from_val(
                &self.env,
                &soroban_sdk::IntoVal::<Env, soroban_sdk::Val>::into_val(
                    &DataKey::Batch(self.h(&id), 1),
                    &self.env,
                ),
            )
            .unwrap(),
        );
        let Some((_, Some(live))) = st.get(&first) else {
            return;
        };
        if *live + 10 >= self.seq + 3_110_399 {
            return;
        }
        self.trace.push(format!(
            "{} vence sola la tanda 1 de {}",
            self.now,
            to_hex(&id[..3])
        ));
        self.seq = (*live).max(self.seq) + 5;
        self.now += 60;
        self.set_ledger();
        self.settle();
        if self.nights[&id].batches[0].missing {
            self.count("* venció la tanda 1 con el evento abierto");
        }
    }

    fn step(&mut self) {
        if self.push && self.rng.chance(8) {
            self.outlive();
        }
        self.advance();
        // Con la hora puesta para un pedido, casi siempre se sella.
        if self.push && self.rng.chance(10) {
            return self.prod();
        }
        let roll = self.rng.below(100);
        if self.hint.is_some() && roll < 80 {
            return if self.nights.is_empty() || roll < 12 {
                self.open()
            } else {
                self.seal()
            };
        }
        match roll {
            85..=93 if self.long && self.rng.chance(80) => self.seal(),
            0..=17 if self.long && self.rng.chance(80) => self.draw(),
            0..=17 => self.open(),
            18..=44 => self.seal(),
            45..=84 => self.draw(),
            85..=93 => self.close(),
            94..=96 => self.extend(),
            _ => self.prod(),
        }
    }
}

/// Los números más grandes de una noche.
#[derive(Default, Debug, Clone, Copy)]
struct Most {
    batches: usize,
    out: usize,
    places: u32,
}

fn night(
    seed: u64,
    kind: Kind,
    b: &Beacons,
    steps: usize,
    push: bool,
) -> (List<H32>, BTreeMap<Text, u64>, Most) {
    let mut most = Most::default();
    let mut w = World::new(seed, kind, b, push);
    let last = born(*b.0.keys().last().unwrap()) as u64;
    for _ in 0..steps {
        w.step();
        for t in w.nights.values().filter(|n| !n.batches.is_empty()) {
            let last = t.batches.last().unwrap();
            most.batches = most.batches.max(t.batches.len());
            most.out = most.out.max(last.out.len());
            most.places = most.places.max(last.prizes + last.alternates);
        }
        if w.now + 700 > last {
            break;
        }
    }
    (w.log, w.tally, most)
}

/// Corre esas noches en el .wasm y en el nativo, que tienen que dar lo mismo en cada llamada, y devuelve cuántas veces
/// salió cada cosa.
fn nights(seeds: &[u64], steps: usize, push: bool) -> BTreeMap<Text, u64> {
    let b = Beacons::load();
    let mut tally: BTreeMap<Text, u64> = BTreeMap::new();
    let mut calls = 0;
    let mut most = Most::default();
    for &seed in seeds {
        let (wasm, t, m) = night(seed, Kind::Wasm, &b, steps, push);
        let (native, _, _) = night(seed, Kind::Native, &b, steps, push);
        most.batches = most.batches.max(m.batches);
        most.out = most.out.max(m.out);
        most.places = most.places.max(m.places);
        if let Some(i) = (0..wasm.len().max(native.len())).find(|i| wasm.get(*i) != native.get(*i))
        {
            panic!("semilla {seed}: el .wasm y el nativo se separan en la llamada {i}");
        }
        calls += wasm.len();
        if push {
            let rare: List<&Text> = t.keys().filter(|k| k.starts_with("* ")).collect();
            std::println!("semilla {seed}: {} momentos raros, {rare:?}", rare.len());
        }
        for (k, v) in t {
            *tally.entry(k).or_default() += v;
        }
    }
    std::println!(
        "{} noches, {calls} llamadas al .wasm, iguales en el nativo",
        seeds.len()
    );
    std::println!("lo más grande en una noche: {most:?}");
    for (k, v) in &tally {
        std::println!("{v:8} {k}");
    }
    tally
}

/// Las semillas de `TINKAZO_V3_SEMILLAS=desde..hasta`, si están.
fn asked_seeds() -> Option<List<u64>> {
    let s = std::env::var("TINKAZO_V3_SEMILLAS").ok()?;
    let (a, b) = s.split_once("..").expect("desde..hasta");
    Some((a.parse().unwrap()..b.parse().unwrap()).collect())
}

#[test]
fn random_nights_keep_every_rule_in_the_wasm() {
    nights(&asked_seeds().unwrap_or((0..10).collect()), 160, false);
}

/// Lo que casi nunca sale en una noche al azar, porque pide que algo venza justo en el medio o que una clave se reabra.
const RARE: [&str; 17] = [
    "* close: ausencias sin la última tanda, error 1",
    "* close: con la hora de otra apertura de verdad, error 1",
    "* close: lo cerró un ajeno sin la última tanda en el estado",
    "* draw: grabó con una tanda vieja vencida",
    "* draw: grabó después del cierre",
    "* draw: pidió una tanda vieja viva de otra apertura, error 1",
    "* get_batch: calló una tanda vieja viva",
    "* open: durable y común de la misma clave vivas a la vez",
    "* open: reabrió con una tanda vieja viva",
    "* open: reabrió con varias tandas viejas vivas",
    "* open: reabrió una clave común",
    "* open: su tanda 1 pisó una vieja viva",
    "* seal: grabó la anterior con una vieja vencida",
    "* seal: pasó con la durable y la común de la misma clave vivas",
    "* seal: pasó en una clave reabierta",
    "* seal: pasó y pisó una tanda vieja viva de otra apertura",
    "* venció la tanda 1 con el evento abierto",
];

/// Noches elegidas para que salga cada uno de esos momentos. Si el generador cambia y uno deja de salir, la prueba falla
/// y se buscan otras: con `TINKAZO_V3_SEMILLAS` corre las que se le pidan y dice qué sale en cada una.
const PUSHED: [u64; 3] = [52_100_327, 53_200_956, 53_301_893];

#[test]
fn random_nights_reach_every_rare_moment() {
    let asked = asked_seeds();
    let tally = nights(asked.as_deref().unwrap_or(&PUSHED), 260, true);
    if asked.is_some() {
        return;
    }
    let missing: List<&str> = RARE
        .into_iter()
        .filter(|k| !tally.contains_key(*k))
        .collect();
    assert!(missing.is_empty(), "no salió nunca: {missing:?}");
}
