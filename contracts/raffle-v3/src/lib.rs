#![no_std]
//! Tinkazo v3: eventos con tandas a pedido (`docs/protocolo-v3.md`).
//!
//! Quien organiza abre un evento con su cuenta y una clave (`open`), y adentro sella tandas una
//! detrás de otra (`seal`). Cada tanda compromete la huella de la lista, que solo crece, y toma
//! su ronda de drand quicknet: la primera que nace al menos 30 segundos después de la hora del
//! bloque del sello, o una escrita de antemano. Cualquiera graba la tanda con la firma de esa
//! ronda (`draw`), que el contrato verifica antes de elegir. Quienes ganaron no vuelven a
//! salir, salvo en otra vuelta con todos, y quienes se retiraron no vuelven nunca. Al final
//! se cierra (`close`).
//!
//! Sin administrador, sin actualizaciones y sin fondos. Las comprobaciones de cada función van
//! en el orden de su tabla en la especificación, con su error y con el número de su paso.
//!
//! ## Dónde y cuánto se guarda
//!
//! Lo que dice la red hoy (protocolo 30; la principal leída el 3 de diciembre de 2026 y la de
//! prueba el 13 de noviembre, en la documentación de Stellar, «Resource Limits & Fees»):
//!
//! - Una entrada **temporal** nace con al menos 17.280 bloques en la principal (un día) y 720 en
//!   la de prueba (una hora). Paga la mitad de renta que una persistente. Cuando vence se borra
//!   para siempre y no se restaura.
//! - Una entrada **persistente** (y la instancia del contrato) nace o se restaura con al menos
//!   2.073.600 bloques en la principal (120 días) y 120.960 en la de prueba (7 días). Cuando
//!   vence queda archivada: no se puede volver a crear, solo restaurar, y la restaura cualquier
//!   transacción que la nombre en su lista de restauración (la simulación la agrega sola).
//! - Ninguna entrada vive más de 3.110.400 bloques (unos 180 días). Cualquiera puede estirar la
//!   vida de cualquier entrada sin permiso, así que ningún plazo depende de ella.
//! - La renta se paga por byte y por bloque de vida que se agrega, y crecer una entrada paga
//!   la diferencia por la vida que le queda.
//!
//! La decisión:
//!
//! - **El evento y sus tandas, en temporal** (`Event`, `Batch`). Viven poco (§5.4), cuestan la
//!   mitad y se borran solos. Cada entrada vive al menos hasta la mayor entre `ends_at` y la
//!   hora de la última ronda, más `tail_days`, mientras los bloques tarden 2,5 segundos o más.
//!   Esa vida se pide al abrir y en cada sello, para el evento y para todas sus tandas, contando
//!   un bloque cada 2,5 segundos, la mitad de los 5 de hoy. Nunca pasa del máximo de la red y
//!   solo estira, así que no todas vencen juntas: con bloques más lentos, lo pedido al abrir dura
//!   más de lo que pide un sello del final, y una tanda puede vencer antes que su evento. Los
//!   plazos que importan van dentro del dato (`ends_at`, la ronda de cada tanda, la hora límite de
//!   cada pedido), nunca en la vida de la entrada.
//! - **La marca de la clave durable, en persistente** (`Durable`). Una persistente archivada no
//!   se puede volver a crear, solo restaurar, y restaurarla devuelve la marca: así esa cuenta no
//!   vuelve a usar esa clave nunca, aunque nadie pague su renta. Una llamada que la nombre
//!   archivada y sin pedir que se restaure se corta en la red antes de llegar al contrato. Nace
//!   con la vida mínima de la red y no se estira.
//! - **El contador de salas, en la instancia** (`NextRoom`): es un solo número de todo el
//!   contrato, y la instancia es lo que siempre se lee. Ninguna llamada de un evento estira la
//!   instancia ni el código: lo hace `extend`, que llama cualquiera sin permiso, como en la v2.
//!   Así quien abre o sella no paga por sorpresa la renta del código. `extend` cuenta con la
//!   misma vara que los eventos, un bloque cada 2,5 segundos: 60 y 120 días si los bloques se
//!   aceleran hasta ahí, y el doble con los de hoy (`INSTANCE_THRESHOLD_SECS`). Si igual vencen,
//!   la llamada siguiente los restaura: la simulación los agrega a su lista, y quien la manda paga.
//!
//! ## Las horas, sin desbordes
//!
//! Las cuentas con horas van en 128 bits (§2): `T + 600`, `T + m`, `T + 45 días`, la hora de una
//! ronda y la espera del cierre nunca desbordan, y ninguna se corta al mayor u64.
//!
//! `W` y `Re` (quienes ganaron y quienes se retiraron) van dentro del evento, empaquetados en
//! 4 bytes por línea (`lines.rs`), y se leen de una vez (§7.4).

mod absences;
mod drand;
mod lines;
mod select;

use lines::Lines;
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contractmeta, contracttype, xdr::ToXdr,
    Address, Bytes, BytesN, Env, String, Vec,
};

contractmeta!(key = "binver", val = "0.3.0");
contractmeta!(key = "protocol", val = "tinkazo-v3");

/// Margen mínimo de una ronda a pedido, y el de una ronda escrita (§2).
pub const MIN_MARGIN: u32 = 30;
/// Margen máximo de una ronda a pedido.
pub const MAX_MARGIN: u32 = 600;
/// Lo más lejos que puede estar una ronda escrita, y el plazo máximo de un evento: 45 días, para
/// que anunciar con un mes entre también en los meses de 31. La vida entera se puede pedir: 45
/// días más los 30 de cola que como mucho se eligen son 75, 6.480.000 segundos, que con bloques
/// de 2,5 segundos son 2.592.000 bloques, menos que los 3.110.400 que deja la red.
pub const MAX_LEAD: u64 = 45 * 86_400;
/// Premios más suplentes de una tanda.
pub const MAX_PLACES: u32 = select::MAX_PLACES as u32;
/// Líneas afuera de un evento, contando los lugares de la tanda que se sella.
pub const MAX_OUT: u32 = lines::MAX_OUT as u32;
/// Tandas por evento.
pub const MAX_BATCHES: u32 = 64;
/// Aparatos además de la organizadora.
pub const MAX_DEVICES: u32 = 5;
/// Largo del texto corto, en bytes de UTF-8 (§11).
pub const MAX_META_BYTES: u32 = 160;
/// Días que el evento vive después de la mayor entre `ends_at` y la hora de su última ronda.
pub const MIN_TAIL_DAYS: u32 = 1;
pub const MAX_TAIL_DAYS: u32 = 30;
/// Lo más lejos que puede estar la hora límite de un pedido, en segundos desde la llamada.
pub const MAX_VALIDITY: u64 = 600;
/// Después de `ends_at`, una cuenta que no es de quien organiza cierra recién media hora después
/// de que nació el número de la última tanda. Las ausencias de esa tanda solo se declaran al
/// cerrar, y esa media hora es para llamar a quienes ganaron y declararlas.
pub const CLOSE_GRACE: u64 = 1_800;

/// Banderas del evento.
pub const FIXED_LIST: u32 = 1;
pub const DURABLE_KEY: u32 = 2;
pub const EVERYONE_ROUNDS: u32 = 4;
pub const KNOWN_FLAGS: u32 = FIXED_LIST | DURABLE_KEY | EVERYONE_ROUNDS;

/// Etiquetas que separan cada cuenta de las demás (§2).
pub const TAG_EVENT: &[u8] = b"tinkazo-v3/evento";
/// La del número de un evento con la clave durable. Es otra, así que ese número nace siempre junto
/// con su marca y existe una sola vez.
pub const TAG_DURABLE: &[u8] = b"tinkazo-v3/durable";
pub const TAG_ADD: &[u8] = b"tinkazo-v3/suma";
/// La de la huella con que se elige en cada tanda (§7.2).
pub const TAG_DRAW: &[u8] = b"tinkazo-v3/cuenta";

const DAY_SECS: u64 = 86_400;
/// `extend` lleva la instancia y el código a 120 días cuando les quedan menos de 60, como la v2,
/// contando un bloque cada 2,5 segundos como la vida de los eventos (`ledgers_for`) y sin pasar
/// del máximo de la red. En bloques son 2.073.600 y 4.147.200. Con los de hoy, de 5 segundos, el
/// umbral son 120 días de verdad, y los 4.147.200 no entran: `extend` estira siempre al máximo de
/// la red, 3.110.400 bloques, unos 180 días. Solo adelanta renta.
const INSTANCE_THRESHOLD_SECS: u64 = 60 * DAY_SECS;
const INSTANCE_EXTEND_TO_SECS: u64 = 120 * DAY_SECS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NotFound = 1,
    AlreadyDrawn = 2,
    TooFewEntries = 3,
    BadWinnerCount = 4,
    RoundTooSoon = 5,
    RoundTooFar = 6,
    RoundNotReady = 7,
    InvalidSignature = 8,
    MetaTooLong = 9,
    EventExists = 10,
    NotOperator = 11,
    EventClosed = 12,
    WrongBatch = 13,
    PreviousRoundPending = 14,
    PreviousNotDrawn = 15,
    RequestExpired = 16,
    OutsideWindow = 17,
    ListMismatch = 18,
    BadDeclaration = 19,
    NotEnoughEligible = 20,
    BadArguments = 21,
    LimitExceeded = 22,
}

/// La lista anunciada al abrir (§5.4): su huella y su cantidad, o ninguna.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ListLock {
    Unannounced,
    Announced(BytesN<32>, u32),
}

/// Una tanda normal, u otra vuelta con todos (§7.1).
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Pool {
    Remaining,
    Everyone,
}

/// La ronda de la tanda: a pedido, con el margen en segundos, o escrita (§4).
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum When {
    Now(u32),
    At(u64),
}

/// Lo que se fija al abrir (§5.2), salvo la organizadora, la clave, la tanda 1 y la hora límite.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Setup {
    pub devices: Vec<Address>,
    pub flags: u32,
    pub max_batches: u32,
    pub not_before: u64,
    pub ends_at: u64,
    pub tail_days: u32,
    pub list_lock: ListLock,
    pub terms: BytesN<32>,
    pub meta: String,
}

/// Los argumentos de un sello (§9).
// Los comentarios con tres barras de un tipo o una función van adentro del .wasm y se pagan en renta:
// lo largo va en la especificación. `add_hash` es la huella de la lista en la tanda 1, y después la
// de quienes llegan, con su sal (§6). `program` no va nunca en ceros (§8.4).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SealArgs {
    pub valid_until: u64,
    pub add_count: u32,
    pub add_hash: BytesN<32>,
    pub retire: Vec<u32>,
    pub absent: Vec<u32>,
    pub prizes: u32,
    pub alternates: u32,
    pub pool: Pool,
    pub when: When,
    pub program: BytesN<32>,
    pub meta: String,
    pub prev_signature: Option<BytesN<96>>,
}

/// La tanda 1 de una apertura: los campos de un sello sin `by`, `batch`, `valid_until` ni
/// `prev_signature` (§5.2).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FirstBatch {
    pub add_count: u32,
    pub add_hash: BytesN<32>,
    pub retire: Vec<u32>,
    pub absent: Vec<u32>,
    pub prizes: u32,
    pub alternates: u32,
    pub pool: Pool,
    pub when: When,
    pub program: BytesN<32>,
    pub meta: String,
}

/// Un evento, como queda en el estado.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Event {
    pub organizer: Address,
    pub key: BytesN<32>,
    /// La hora del bloque de la apertura. Dice de cuál de las aperturas de una misma clave es un
    /// cierre (§5.5): dos nunca la comparten, porque la segunda espera a que venza la primera.
    pub opened_at: u64,
    /// El número de sala: no entra en ninguna cuenta.
    pub room: u64,
    pub devices: Vec<Address>,
    pub flags: u32,
    /// Ya sin el 0: de 1 a 64.
    pub max_batches: u32,
    pub not_before: u64,
    pub ends_at: u64,
    pub tail_days: u32,
    pub list_lock: ListLock,
    pub terms: BytesN<32>,
    pub meta: String,
    pub closed: bool,
    /// Cuántas tandas se sellaron.
    pub batches: u32,
    /// `n` y `C` de la última tanda (§6). Sin tandas, 0 y ceros.
    pub count: u32,
    pub commitment: BytesN<32>,
    /// `W`: quienes ganaron en las tandas ya resueltas, 4 bytes big-endian por línea, de menor a
    /// mayor. No cuenta la última tanda, que se suma al sellar la siguiente.
    pub won: Bytes,
    /// `Re`: quienes se retiraron, empaquetados igual.
    pub retired: Bytes,
}

/// Una tanda, como queda en el estado.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Batch {
    pub round: u64,
    pub count: u32,
    pub commitment: BytesN<32>,
    pub prizes: u32,
    pub alternates: u32,
    pub pool: Pool,
    /// La semilla, `sha256` de la firma comprimida, cuando la tanda se grabó.
    pub randomness: Option<BytesN<32>>,
    /// Las líneas elegidas, primero los premios y después los suplentes, cuando se grabó.
    // Dice quiénes salieron, no quién se llevó cada premio: las ausencias van en el aviso del sello
    // siguiente o del cierre (§8.2).
    pub selected: Option<Vec<u32>>,
}

/// Lo que devuelve una apertura.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OpenReceipt {
    /// El número del evento (§5.1).
    pub id: BytesN<32>,
    /// La hora del bloque de la apertura, que pide el cierre (§5.5).
    pub opened_at: u64,
    /// El número de sala.
    pub room: u64,
    /// La ronda de la tanda 1, si vino en la apertura.
    pub round: Option<u64>,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// Instancia: el número de sala que toma la próxima apertura.
    NextRoom,
    /// Temporal: el evento.
    Event(BytesN<32>),
    /// Temporal: una tanda del evento, desde 1.
    Batch(BytesN<32>, u32),
    /// Persistente: la marca de una clave durable. No se borra nunca.
    Durable(BytesN<32>),
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub id: BytesN<32>,
    #[topic]
    pub organizer: Address,
    #[topic]
    pub room: u64,
    pub opened_at: u64,
    pub devices: Vec<Address>,
    pub flags: u32,
    pub max_batches: u32,
    pub not_before: u64,
    pub ends_at: u64,
    pub tail_days: u32,
    pub list_lock: ListLock,
    pub terms: BytesN<32>,
    pub meta: String,
    pub valid_until: u64,
}

/// El aviso de un sello: todos sus argumentos y lo que dio. Las ausencias van como se
/// tocaron, y con `selected` del aviso `Drawn` de la tanda anterior salen la línea, el premio
/// y quién lo recibió de cada una (§8.2, `absenceNotices` en la referencia).
#[contractevent]
pub struct Sealed {
    #[topic]
    pub id: BytesN<32>,
    #[topic]
    pub batch: u32,
    #[topic]
    pub commitment: BytesN<32>,
    /// De qué apertura de esa clave es la tanda.
    pub opened_at: u64,
    pub by: Address,
    /// Cómo se pidió la ronda: a pedido, con su margen, o escrita.
    pub when: When,
    pub round: u64,
    pub count: u32,
    pub add_count: u32,
    pub add_hash: BytesN<32>,
    pub retire: Vec<u32>,
    pub absent: Vec<u32>,
    pub prizes: u32,
    pub alternates: u32,
    /// Otra vuelta con todos: la marca de la tanda (§7.1).
    pub everyone: bool,
    pub program: BytesN<32>,
    pub meta: String,
    pub valid_until: u64,
}

#[contractevent]
pub struct Drawn {
    #[topic]
    pub id: BytesN<32>,
    #[topic]
    pub batch: u32,
    pub round: u64,
    /// La firma comprimida de la ronda. Con ella y la clave pública de quicknet, los avisos y la
    /// lista alcanzan para comprobar la tanda: de la semilla no se vuelve a la firma.
    pub signature: BytesN<48>,
    pub randomness: BytesN<32>,
    pub selected: Vec<u32>,
}

#[contractevent]
pub struct Closed {
    #[topic]
    pub id: BytesN<32>,
    pub opened_at: u64,
    pub by: Address,
    pub batches: u32,
    pub absent: Vec<u32>,
}

/// Lo que da la firma de la ronda de una tanda.
struct Draw {
    /// La firma comprimida, de 48 bytes.
    signature: BytesN<48>,
    randomness: BytesN<32>,
    selected: Vec<u32>,
}

/// Lo que un sello que pasó todas sus comprobaciones va a guardar.
struct SealPlan {
    round: u64,
    count: u32,
    commitment: BytesN<32>,
    won: Lines,
    retired: Lines,
    /// La tanda anterior, grabada en esta misma llamada con `prev_signature`.
    prev_drawn: Option<Draw>,
}

#[contract]
pub struct TinkazoRaffleV3;

#[contractimpl]
impl TinkazoRaffleV3 {
    /// El número de sala de la primera apertura. Cada apertura toma el siguiente.
    pub fn __constructor(env: Env, first_room: u64) {
        env.storage()
            .instance()
            .set(&DataKey::NextRoom, &first_room);
    }

    /// Abre un evento (§5.2). Con `first`, sella la tanda 1 en la misma llamada.
    pub fn open(
        env: Env,
        organizer: Address,
        key: BytesN<32>,
        setup: Setup,
        first: Option<FirstBatch>,
        valid_until: u64,
    ) -> Result<OpenReceipt, Error> {
        organizer.require_auth();
        let now = env.ledger().timestamp();
        let durable = setup.flags & DURABLE_KEY != 0;
        let id = event_id_of(&env, &organizer, &key, durable);

        // 1. Ya hay un evento vivo con ese número, o la clave es durable y ya se usó.
        let event_key = DataKey::Event(id.clone());
        let durable_key = DataKey::Durable(id.clone());
        if env.storage().temporary().has(&event_key) || env.storage().persistent().has(&durable_key)
        {
            return Err(Error::EventExists);
        }
        // 2. La hora límite existe y no pasó.
        if expired(valid_until, now) {
            return Err(Error::RequestExpired);
        }
        // 3. No está a más de 600 segundos.
        if too_far_ahead(valid_until, now) {
            return Err(Error::BadArguments);
        }
        // 4. Hasta 5 aparatos, distintos entre sí y de la organizadora.
        let devices = &setup.devices;
        if devices.len() > MAX_DEVICES {
            return Err(Error::BadArguments);
        }
        for i in 0..devices.len() {
            let d = devices.get_unchecked(i);
            if d == organizer {
                return Err(Error::BadArguments);
            }
            for j in 0..i {
                if devices.get_unchecked(j) == d {
                    return Err(Error::BadArguments);
                }
            }
        }
        // 5. Banderas conocidas.
        if setup.flags & !KNOWN_FLAGS != 0 {
            return Err(Error::BadArguments);
        }
        // 6. El tope de tandas, de 0 a 64.
        if setup.max_batches > MAX_BATCHES {
            return Err(Error::BadArguments);
        }
        // 7. La vida después de la última ronda, de 1 a 30 días.
        if setup.tail_days < MIN_TAIL_DAYS || setup.tail_days > MAX_TAIL_DAYS {
            return Err(Error::BadArguments);
        }
        // 8. La ventana: T ≤ ends_at ≤ T + 45 días y not_before ≤ ends_at.
        if setup.ends_at < now
            || setup.ends_at as u128 > now as u128 + MAX_LEAD as u128
            || setup.not_before > setup.ends_at
        {
            return Err(Error::BadArguments);
        }
        // 9. El texto corto.
        if setup.meta.len() > MAX_META_BYTES {
            return Err(Error::MetaTooLong);
        }
        // 10. Con lista anunciada, al menos 2 líneas.
        if let ListLock::Announced(_, count) = &setup.list_lock {
            if *count < 2 {
                return Err(Error::TooFewEntries);
            }
        }

        let room: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextRoom)
            .unwrap_or(0);
        let event = Event {
            organizer: organizer.clone(),
            key: key.clone(),
            opened_at: now,
            room,
            devices: setup.devices.clone(),
            flags: setup.flags,
            max_batches: if setup.max_batches == 0 {
                MAX_BATCHES
            } else {
                setup.max_batches
            },
            not_before: setup.not_before,
            ends_at: setup.ends_at,
            tail_days: setup.tail_days,
            list_lock: setup.list_lock.clone(),
            terms: setup.terms.clone(),
            meta: setup.meta.clone(),
            closed: false,
            batches: 0,
            count: 0,
            commitment: BytesN::from_array(&env, &[0; 32]),
            won: Bytes::new(&env),
            retired: Bytes::new(&env),
        };

        // La tanda 1: como un sello de la organizadora, con la hora y la hora límite de la
        // apertura. Si falla, la apertura da ese error y no se abre nada.
        let first_seal = first.map(|f| SealArgs {
            valid_until,
            add_count: f.add_count,
            add_hash: f.add_hash,
            retire: f.retire,
            absent: f.absent,
            prizes: f.prizes,
            alternates: f.alternates,
            pool: f.pool,
            when: f.when,
            program: f.program,
            meta: f.meta,
            prev_signature: None,
        });
        let plan = match &first_seal {
            Some(args) => Some(check_seal(&env, &id, &event, 1, &organizer, args, now)?),
            None => None,
        };

        // El número de sala que sigue. Que se acaben los números de 64 bits no pasa, pero si
        // pasara sería LimitExceeded y no un pánico.
        let next_room = room.checked_add(1).ok_or(Error::LimitExceeded)?;

        // Pasó todo: se guarda.
        env.storage().instance().set(&DataKey::NextRoom, &next_room);
        if durable {
            env.storage().persistent().set(&durable_key, &true);
        }
        Opened {
            id: id.clone(),
            organizer: organizer.clone(),
            room,
            opened_at: now,
            devices: setup.devices,
            flags: setup.flags,
            // El valor que queda en el estado, ya sin el 0, para que el aviso y el estado
            // cuenten lo mismo (§13.2, paso 9).
            max_batches: event.max_batches,
            not_before: setup.not_before,
            ends_at: setup.ends_at,
            tail_days: setup.tail_days,
            list_lock: setup.list_lock,
            terms: setup.terms,
            meta: setup.meta,
            valid_until,
        }
        .publish(&env);

        let round = match (plan, first_seal) {
            (Some(plan), Some(args)) => Some(apply_seal(
                &env, &id, event, 1, &organizer, &args, plan, now,
            )),
            _ => {
                env.storage().temporary().set(&event_key, &event);
                keep_alive(&env, &id, &event, None, now);
                None
            }
        };
        Ok(OpenReceipt {
            id,
            opened_at: now,
            room,
            round,
        })
    }

    /// Sella la tanda `batch` del evento `id` (§9). Devuelve su ronda.
    pub fn seal(
        env: Env,
        by: Address,
        id: BytesN<32>,
        batch: u32,
        args: SealArgs,
    ) -> Result<u64, Error> {
        by.require_auth();
        let now = env.ledger().timestamp();
        // 1. El evento existe.
        let event: Event = env
            .storage()
            .temporary()
            .get(&DataKey::Event(id.clone()))
            .ok_or(Error::NotFound)?;
        let plan = check_seal(&env, &id, &event, batch, &by, &args, now)?;
        Ok(apply_seal(&env, &id, event, batch, &by, &args, plan, now))
    }

    /// Graba la tanda `batch` con la firma de su ronda, sin comprimir (§9). No pide permiso y
    /// vale también después del cierre. Devuelve las líneas elegidas.
    pub fn draw(
        env: Env,
        id: BytesN<32>,
        batch: u32,
        signature: BytesN<96>,
    ) -> Result<Vec<u32>, Error> {
        let now = env.ledger().timestamp();
        // 1. La tanda existe.
        let event: Event = env
            .storage()
            .temporary()
            .get(&DataKey::Event(id.clone()))
            .ok_or(Error::NotFound)?;
        if batch < 1 || batch > event.batches {
            return Err(Error::NotFound);
        }
        let batch_key = DataKey::Batch(id.clone(), batch);
        let mut b: Batch = env
            .storage()
            .temporary()
            .get(&batch_key)
            .ok_or(Error::NotFound)?;
        // 2. No está grabada.
        if b.selected.is_some() {
            return Err(Error::AlreadyDrawn);
        }
        // 3. Ya nació su número.
        if (now as u128) < drand::born_at(b.round) {
            return Err(Error::RoundNotReady);
        }
        // 4. La firma es la de esa ronda. Solo la última tanda puede estar sin grabar, así que
        // `W` y `Re` del evento son los de su sello.
        let drawn = draw_batch(&env, &id, &event, batch, &b, &signature)?;
        b.randomness = Some(drawn.randomness.clone());
        b.selected = Some(drawn.selected.clone());
        env.storage().temporary().set(&batch_key, &b);
        Drawn {
            id,
            batch,
            round: b.round,
            signature: drawn.signature,
            randomness: drawn.randomness,
            selected: drawn.selected.clone(),
        }
        .publish(&env);
        Ok(drawn.selected)
    }

    /// Cierra el evento (§5.5). Con ausencias, las de la última tanda. `by` firma siempre, así
    /// que el aviso `Closed` nombra a quien de verdad cerró. `opened_at` es la hora del bloque de
    /// la apertura que se cierra: ata el cierre a esa apertura, y no sirve para otra de la misma
    /// clave. No lleva hora límite: `batches` hace que un cierre viejo falle si después se selló
    /// otra tanda.
    pub fn close(
        env: Env,
        by: Address,
        id: BytesN<32>,
        opened_at: u64,
        batches: u32,
        absent: Vec<u32>,
    ) -> Result<(), Error> {
        by.require_auth();
        let now = env.ledger().timestamp();
        let event_key = DataKey::Event(id.clone());
        // 1. El evento existe, y es el de esa apertura.
        let mut event: Event = env
            .storage()
            .temporary()
            .get(&event_key)
            .ok_or(Error::NotFound)?;
        if opened_at != event.opened_at {
            return Err(Error::NotFound);
        }
        // 2. No está cerrado.
        if event.closed {
            return Err(Error::EventClosed);
        }
        // 3. Hasta ends_at inclusive, la organizadora o un aparato. Desde ends_at + 1 cierra
        // cualquiera, y una cuenta ajena, además, desde media hora después de que nació el
        // número de la última tanda (`CLOSE_GRACE`). `by` firma siempre.
        let operator = is_operator(&event, &by);
        if !operator && (now <= event.ends_at || in_close_grace(&env, &id, &event, now)) {
            return Err(Error::NotOperator);
        }
        // 4. Cuántas tandas hubo.
        if batches != event.batches {
            return Err(Error::WrongBatch);
        }
        if !absent.is_empty() {
            // 5. Las ausencias las declara la organizadora o un aparato, también después del
            // plazo, y el evento tiene al menos una tanda.
            if !operator || event.batches == 0 {
                return Err(Error::BadDeclaration);
            }
            // 6. La última tanda sigue en el estado. Puede haber vencido antes que el evento
            // (ver `in_close_grace`): sin sus elegidos no hay ausencias que declarar.
            let last: Batch = env
                .storage()
                .temporary()
                .get(&DataKey::Batch(id.clone(), event.batches))
                .ok_or(Error::NotFound)?;
            // 7. Ya nació el número de la última tanda.
            if (now as u128) < drand::born_at(last.round) {
                return Err(Error::PreviousRoundPending);
            }
            // 8. La última tanda está grabada.
            if last.selected.is_none() {
                return Err(Error::PreviousNotDrawn);
            }
            // 9. Las ausencias siguen §8.2.
            if absences::resolve(last.prizes, last.alternates, &absent).is_none() {
                return Err(Error::BadDeclaration);
            }
        }
        event.closed = true;
        env.storage().temporary().set(&event_key, &event);
        Closed {
            id,
            opened_at,
            by,
            batches,
            absent,
        }
        .publish(&env);
        Ok(())
    }

    /// El evento, si todavía vive en el estado.
    pub fn get_event(env: Env, id: BytesN<32>) -> Option<Event> {
        env.storage().temporary().get(&DataKey::Event(id))
    }

    /// Una tanda del evento, si los dos viven en el estado y el evento la selló. Una tanda vieja
    /// que alguien estiró hasta después de que se abrió otro evento con la misma clave no es de
    /// ese evento: no se devuelve.
    pub fn get_batch(env: Env, id: BytesN<32>, batch: u32) -> Option<Batch> {
        let storage = env.storage().temporary();
        let event: Event = storage.get(&DataKey::Event(id.clone()))?;
        if batch < 1 || batch > event.batches {
            return None;
        }
        storage.get(&DataKey::Batch(id, batch))
    }

    /// El número de un evento (§5.1): `SHA-256(etiqueta ‖ XDR(organizadora) ‖ clave)`. La etiqueta
    /// es `tinkazo-v3/durable` si se abre con la clave durable, y `tinkazo-v3/evento` si no.
    pub fn event_id(env: Env, organizer: Address, key: BytesN<32>, durable: bool) -> BytesN<32> {
        event_id_of(&env, &organizer, &key, durable)
    }

    /// El número de sala que toma la próxima apertura.
    pub fn next_room(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&DataKey::NextRoom)
            .unwrap_or(0)
    }

    /// ¿Esa cuenta ya usó esa clave en un evento con la clave durable (§5.4)? `id` es el número
    /// durable, el de `event_id` con `durable` en verdadero. La marca no se borra nunca. Archivada,
    /// una lectura simulada contesta que sí, pero no la restaura: la restauración va anotada en lo
    /// que devuelve la simulación, y solo pasa si alguien manda y paga esa transacción (§9.4).
    pub fn durable_key_used(env: Env, id: BytesN<32>) -> bool {
        env.storage().persistent().has(&DataKey::Durable(id))
    }

    /// La ronda de quicknet vigente en un instante (Unix, segundos), como en la v2: la última
    /// que ya nació, o 1 antes del génesis.
    pub fn round_at(_env: Env, timestamp: u64) -> u64 {
        drand::round_at(timestamp)
    }

    /// El instante (Unix, segundos) en que nace una ronda de quicknet, como en la v2: la ronda 0
    /// da el génesis y una hora que no entra en u64 da el mayor u64.
    pub fn round_time(_env: Env, round: u64) -> u64 {
        drand::round_time_saturating(round)
    }

    /// Estira la vida de la instancia y del código del contrato: a 120 días si les quedan menos
    /// de 60, contando un bloque cada 2,5 segundos y sin pasar del máximo de la red. Con los
    /// bloques de hoy los lleva siempre a ese máximo (`INSTANCE_THRESHOLD_SECS`). No pide permiso,
    /// como `extend` de la v2.
    pub fn extend(env: Env) {
        let max = env.storage().max_ttl();
        env.storage().instance().extend_ttl(
            ledgers_for(INSTANCE_THRESHOLD_SECS, max),
            ledgers_for(INSTANCE_EXTEND_TO_SECS, max),
        );
    }
}

/// Si una cuenta ajena todavía tiene que esperar para cerrar: hasta media hora después de que
/// nace el número de la última tanda. Sin tandas no espera.
///
/// Tampoco si la última ya no está en el estado, y eso pasa sin que nadie haga nada raro. La vida
/// del evento se pide al abrir y solo crece: con 30 días de plazo y uno de cola son 31 días de
/// bloques de 2,5 segundos, que con los de hoy duran 62. La última tanda nace con lo que pide su
/// sello: si se sella el día 29, son 2 días, que duran 4, y el día 34 ya no está, con el evento
/// todavía vivo.
/// También pasa si alguien estira solo la entrada del evento, que la red deja estirar a cualquiera.
/// En los dos casos la tanda vivió al menos un día más que su ronda y que el plazo (`keep_alive`),
/// así que la espera ya terminó. Sin esta rama, nadie de afuera podría cerrar ese evento.
fn in_close_grace(env: &Env, id: &BytesN<32>, event: &Event, now: u64) -> bool {
    if event.batches == 0 {
        return false;
    }
    let last: Option<Batch> = env
        .storage()
        .temporary()
        .get(&DataKey::Batch(id.clone(), event.batches));
    last.is_some_and(|b| (now as u128) < drand::born_at(b.round) + CLOSE_GRACE as u128)
}

fn event_id_of(env: &Env, organizer: &Address, key: &BytesN<32>, durable: bool) -> BytesN<32> {
    let tag = if durable { TAG_DURABLE } else { TAG_EVENT };
    let mut pre = Bytes::from_slice(env, tag);
    pre.append(&organizer.clone().to_xdr(env));
    pre.append(&Bytes::from_array(env, &key.to_array()));
    env.crypto().sha256(&pre).into()
}

fn is_operator(event: &Event, who: &Address) -> bool {
    *who == event.organizer || event.devices.contains(who)
}

/// La hora límite de un pedido falta (0) o ya pasó: `RequestExpired`.
fn expired(valid_until: u64, now: u64) -> bool {
    valid_until == 0 || now > valid_until
}

/// La hora límite de un pedido está a más de `MAX_VALIDITY` segundos: `BadArguments`.
fn too_far_ahead(valid_until: u64, now: u64) -> bool {
    valid_until as u128 > now as u128 + MAX_VALIDITY as u128
}

/// La ronda de una tanda (§4 y paso 19 de §9.1).
fn round_of(when: When, now: u64) -> Result<u64, Error> {
    match when {
        When::Now(margin) => {
            if !(MIN_MARGIN..=MAX_MARGIN).contains(&margin) || now < drand::GENESIS_TIME {
                return Err(Error::BadArguments);
            }
            Ok(drand::on_demand_round(now, margin as u64))
        }
        When::At(round) => {
            if round < 1 {
                return Err(Error::RoundTooSoon);
            }
            let t = drand::round_time(round).ok_or(Error::RoundTooFar)? as u128;
            if t < now as u128 + MIN_MARGIN as u128 {
                return Err(Error::RoundTooSoon);
            }
            if t > now as u128 + MAX_LEAD as u128 {
                return Err(Error::RoundTooFar);
            }
            Ok(round)
        }
    }
}

/// La huella con que se elige en una tanda (§7.2): `SHA-256("tinkazo-v3/cuenta" ‖ id ‖ BE32(tanda) ‖
/// C_i)`. La cuenta es la de la v2, y va con esta huella en lugar de la de la lista para que cada
/// tanda de cada evento tenga su propio azar: la misma lista en la misma ronda da otros elegidos en
/// otro evento.
fn draw_hash(env: &Env, id: &BytesN<32>, batch: u32, commitment: &BytesN<32>) -> BytesN<32> {
    let mut pre = Bytes::from_slice(env, TAG_DRAW);
    pre.append(&Bytes::from_array(env, &id.to_array()));
    pre.append(&Bytes::from_array(env, &batch.to_be_bytes()));
    pre.append(&Bytes::from_array(env, &commitment.to_array()));
    env.crypto().sha256(&pre).into()
}

/// Verifica la firma de la ronda de una tanda y elige (§10 y §7.2). La misma revisión para
/// `draw` y para el sello que graba la anterior. `afuera` sale de `W` y `Re` del evento, que
/// solo cambian al sellar: al grabar la última tanda son los de su sello.
fn draw_batch(
    env: &Env,
    id: &BytesN<32>,
    event: &Event,
    number: u32,
    batch: &Batch,
    signature: &BytesN<96>,
) -> Result<Draw, Error> {
    if !drand::verify(env, batch.round, signature) {
        return Err(Error::InvalidSignature);
    }
    let signature = drand::compress_g1(env, signature);
    let randomness = drand::randomness(env, &signature);
    let retired = Lines::unpack(&event.retired);
    let out = match batch.pool {
        Pool::Everyone => retired,
        Pool::Remaining => {
            Lines::union(&Lines::unpack(&event.won), &retired).ok_or(Error::LimitExceeded)?
        }
    };
    let selected = select::select(
        env,
        &randomness,
        &draw_hash(env, id, number, &batch.commitment),
        batch.count,
        out.as_slice(),
        batch.prizes + batch.alternates,
    );
    Ok(Draw {
        signature,
        randomness,
        selected,
    })
}

/// Revisa los retiros de un sello (paso 14): como mucho `MAX_OUT`, líneas menores que `count`,
/// sin repetir y que no se habían retirado. Más de `MAX_OUT` no entrarían nunca en el tope del
/// paso 17, así que una lista más larga se rechaza sin recorrerla.
fn check_retire(retire: &Vec<u32>, count: u32, retired: &Lines) -> Result<Lines, Error> {
    let len = retire.len() as usize;
    if len > lines::MAX_OUT {
        return Err(Error::BadDeclaration);
    }
    let mut buf = [0u32; lines::MAX_OUT];
    for (i, x) in retire.iter().enumerate() {
        if x >= count || retired.contains(x) {
            return Err(Error::BadDeclaration);
        }
        buf[i] = x;
    }
    // Ordenadas, las repetidas quedan juntas.
    let lines = Lines::from_distinct(&buf[..len]).ok_or(Error::BadDeclaration)?;
    if lines.as_slice().windows(2).any(|w| w[0] == w[1]) {
        return Err(Error::BadDeclaration);
    }
    Ok(lines)
}

/// Las comprobaciones de un sello, en el orden de la tabla de §9.1, sin guardar nada. El paso 1
/// (el evento existe) lo hace quien llama.
fn check_seal(
    env: &Env,
    id: &BytesN<32>,
    event: &Event,
    batch: u32,
    by: &Address,
    a: &SealArgs,
    now: u64,
) -> Result<SealPlan, Error> {
    // 2. No está cerrado.
    if event.closed {
        return Err(Error::EventClosed);
    }
    // 3. `by` es la organizadora o un aparato.
    if !is_operator(event, by) {
        return Err(Error::NotOperator);
    }
    // 4. Es la tanda que sigue.
    if Some(batch) != event.batches.checked_add(1) {
        return Err(Error::WrongBatch);
    }
    // 5. El tope de tandas.
    if batch > event.max_batches {
        return Err(Error::LimitExceeded);
    }
    // 6. La hora límite existe y no pasó.
    if expired(a.valid_until, now) {
        return Err(Error::RequestExpired);
    }
    // 7. No está a más de 600 segundos.
    if too_far_ahead(a.valid_until, now) {
        return Err(Error::BadArguments);
    }
    // 8. La ventana del evento.
    if now < event.not_before || now > event.ends_at {
        return Err(Error::OutsideWindow);
    }
    // 9. Desde la tanda 2, ya nació el número de la anterior.
    let prev: Option<Batch> = if batch >= 2 {
        let p: Batch = env
            .storage()
            .temporary()
            .get(&DataKey::Batch(id.clone(), batch - 1))
            .ok_or(Error::NotFound)?;
        if (now as u128) < drand::born_at(p.round) {
            return Err(Error::PreviousRoundPending);
        }
        Some(p)
    } else {
        None
    };
    // 10. La anterior está grabada, o el sello trae su firma y vale. Si ya está grabada, la
    // firma no se mira.
    let mut prev_drawn: Option<Draw> = None;
    if let Some(p) = &prev {
        if p.selected.is_none() {
            let signature = a.prev_signature.as_ref().ok_or(Error::PreviousNotDrawn)?;
            prev_drawn = Some(draw_batch(env, id, event, batch - 1, p, signature)?);
        }
    }
    // 11. El texto corto.
    if a.meta.len() > MAX_META_BYTES {
        return Err(Error::MetaTooLong);
    }
    // 12 y 13. La lista que solo crece (§6).
    let zero = BytesN::from_array(env, &[0; 32]);
    let (count, commitment) = if batch == 1 {
        if a.add_count < 2 {
            return Err(Error::TooFewEntries);
        }
        if let ListLock::Announced(hash, count) = &event.list_lock {
            if *hash != a.add_hash || *count != a.add_count {
                return Err(Error::ListMismatch);
            }
        }
        (a.add_count, a.add_hash.clone())
    } else if a.add_count == 0 {
        if a.add_hash != zero {
            return Err(Error::ListMismatch);
        }
        (event.count, event.commitment.clone())
    } else {
        if event.flags & FIXED_LIST != 0 {
            return Err(Error::ListMismatch);
        }
        let count = event
            .count
            .checked_add(a.add_count)
            .ok_or(Error::ListMismatch)?;
        (count, chain(env, &event.commitment, &a.add_hash, count))
    };
    // 14. Las declaraciones: las ausencias de la anterior (§8.2) y los retiros.
    let retired = Lines::unpack(&event.retired);
    let mut used = [0u32; select::MAX_PLACES];
    let mut used_len: usize = 0;
    match &prev {
        None => {
            if !a.absent.is_empty() || !a.retire.is_empty() {
                return Err(Error::BadDeclaration);
            }
        }
        Some(p) => {
            let resolution = absences::resolve(p.prizes, p.alternates, &a.absent)
                .ok_or(Error::BadDeclaration)?;
            // Quedan en `W` los premios y los suplentes que se llamaron (§8.3).
            let selected = match (&p.selected, &prev_drawn) {
                (Some(s), _) => s.clone(),
                (None, Some(d)) => d.selected.clone(),
                (None, None) => return Err(Error::PreviousNotDrawn),
            };
            used_len = (p.prizes + resolution.consumed) as usize;
            for (i, slot) in used.iter_mut().enumerate().take(used_len) {
                *slot = selected.get_unchecked(i as u32);
            }
        }
    }
    let retire = check_retire(&a.retire, count, &retired)?;
    // 15. Premios y suplentes, sumados sin desbordar.
    let places = match a.prizes.checked_add(a.alternates) {
        Some(k) if a.prizes >= 1 && k <= MAX_PLACES => k,
        _ => return Err(Error::BadWinnerCount),
    };
    // 16. El programa no va en ceros nunca, tampoco con un premio: qué se sortea queda
    // comprometido antes del número (§8.4). Y otra vuelta con todos solo en un evento que la
    // anunció al abrir (§5.4).
    if a.program == zero {
        return Err(Error::BadArguments);
    }
    if a.pool == Pool::Everyone && event.flags & EVERYONE_ROUNDS == 0 {
        return Err(Error::BadArguments);
    }
    // 17. |W ∪ Re| + K ≤ 1.024, con lo de este sello ya sumado.
    let won = Lines::union(
        &Lines::unpack(&event.won),
        &Lines::from_distinct(&used[..used_len]).ok_or(Error::LimitExceeded)?,
    )
    .ok_or(Error::LimitExceeded)?;
    let retired = Lines::union(&retired, &retire).ok_or(Error::LimitExceeded)?;
    let out_all = Lines::union_len(&won, &retired) as u32;
    if out_all + places > MAX_OUT {
        return Err(Error::LimitExceeded);
    }
    // 18. Quedan al menos máx(2, K) que pueden salir.
    let out_now = match a.pool {
        Pool::Everyone => retired.len() as u32,
        Pool::Remaining => out_all,
    };
    let eligible = count.saturating_sub(out_now);
    if eligible < places.max(2) {
        return Err(Error::NotEnoughEligible);
    }
    // 19. La ronda: a pedido, o escrita con los cuatro pasos de §4.2.
    let round = round_of(a.when, now)?;
    Ok(SealPlan {
        round,
        count,
        commitment,
        won,
        retired,
        prev_drawn,
    })
}

/// `C_i = SHA-256("tinkazo-v3/suma" ‖ C_{i−1} ‖ add_hash ‖ BE32(n_i))` (§6).
fn chain(env: &Env, previous: &BytesN<32>, add_hash: &BytesN<32>, count: u32) -> BytesN<32> {
    let mut pre = Bytes::from_slice(env, TAG_ADD);
    pre.append(&Bytes::from_array(env, &previous.to_array()));
    pre.append(&Bytes::from_array(env, &add_hash.to_array()));
    pre.append(&Bytes::from_array(env, &count.to_be_bytes()));
    env.crypto().sha256(&pre).into()
}

/// Guarda un sello que ya pasó todas sus comprobaciones y devuelve su ronda.
#[allow(clippy::too_many_arguments)]
fn apply_seal(
    env: &Env,
    id: &BytesN<32>,
    mut event: Event,
    batch: u32,
    by: &Address,
    a: &SealArgs,
    plan: SealPlan,
    now: u64,
) -> u64 {
    if let Some(drawn) = plan.prev_drawn {
        let key = DataKey::Batch(id.clone(), batch - 1);
        let mut prev: Batch = env.storage().temporary().get(&key).unwrap();
        prev.randomness = Some(drawn.randomness.clone());
        prev.selected = Some(drawn.selected.clone());
        env.storage().temporary().set(&key, &prev);
        Drawn {
            id: id.clone(),
            batch: batch - 1,
            round: prev.round,
            signature: drawn.signature,
            randomness: drawn.randomness,
            selected: drawn.selected,
        }
        .publish(env);
    }
    event.batches = batch;
    event.count = plan.count;
    event.commitment = plan.commitment.clone();
    event.won = plan.won.pack(env);
    event.retired = plan.retired.pack(env);
    env.storage()
        .temporary()
        .set(&DataKey::Event(id.clone()), &event);
    env.storage().temporary().set(
        &DataKey::Batch(id.clone(), batch),
        &Batch {
            round: plan.round,
            count: plan.count,
            commitment: plan.commitment.clone(),
            prizes: a.prizes,
            alternates: a.alternates,
            pool: a.pool,
            randomness: None,
            selected: None,
        },
    );
    keep_alive(env, id, &event, Some(plan.round), now);
    Sealed {
        id: id.clone(),
        batch,
        commitment: plan.commitment,
        opened_at: event.opened_at,
        by: by.clone(),
        when: a.when,
        round: plan.round,
        count: plan.count,
        add_count: a.add_count,
        add_hash: a.add_hash.clone(),
        retire: a.retire.clone(),
        absent: a.absent.clone(),
        prizes: a.prizes,
        alternates: a.alternates,
        everyone: a.pool == Pool::Everyone,
        program: a.program.clone(),
        meta: a.meta.clone(),
        valid_until: a.valid_until,
    }
    .publish(env);
    plan.round
}

/// La vida del evento y de todas sus tandas: hasta la mayor entre `ends_at` y la hora de la
/// última ronda, más `tail_days`, contando un bloque cada 2,5 segundos y sin pasar del máximo de
/// la red. Solo estira: si a una entrada ya le queda más, no la toca. Una tanda vieja que ya venció
/// se saltea: estirar una entrada que no existe cortaría el sello.
fn keep_alive(env: &Env, id: &BytesN<32>, event: &Event, last_round: Option<u64>, now: u64) {
    let last = last_round
        .map(|r| drand::born_at(r).min(u64::MAX as u128) as u64)
        .unwrap_or(0)
        .max(event.ends_at);
    let until = last.saturating_add(event.tail_days as u64 * DAY_SECS);
    let ledgers = ledgers_for(until.saturating_sub(now), env.storage().max_ttl());
    let storage = env.storage().temporary();
    storage.extend_ttl(&DataKey::Event(id.clone()), ledgers, ledgers);
    for b in 1..=event.batches {
        let key = DataKey::Batch(id.clone(), b);
        if storage.has(&key) {
            storage.extend_ttl(&key, ledgers, ledgers);
        }
    }
}

/// Cuántos bloques cubren `secs` segundos si cada bloque tardara 2,5 segundos, la mitad de hoy,
/// redondeado hacia arriba y sin pasar de `max`.
pub fn ledgers_for(secs: u64, max: u32) -> u32 {
    let ledgers = secs.saturating_mul(2).saturating_add(4) / 5;
    ledgers.min(max as u64) as u32
}

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_auth;
#[cfg(test)]
mod test_azar;
#[cfg(test)]
mod test_binary;
#[cfg(test)]
mod test_cost;
#[cfg(test)]
mod test_mutantes;
#[cfg(test)]
mod test_noches;
#[cfg(test)]
mod test_parejo;
#[cfg(test)]
mod test_rules;
#[cfg(test)]
mod test_vectors;
#[cfg(test)]
mod testutil;
