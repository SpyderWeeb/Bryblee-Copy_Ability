//! The layout of an actor's animation controller: its slots (the layers its animations play in), the animation state
//! playing in each, each slot's speed and cross-fade, and the controller's named variables.
//!
//! Read from the lifted code and the running game, build e0f3ccfa (docs/dev/reference/actors.md#animations says how
//! sure each part is):
//!
//! - from an actor, its components (`actors::COMPONENTS`), their +0x40 an animation sequence component, its +0x18 an
//!   info object and that one's +0x18 the **controller**. The controller's methods are plain functions of it;
//! - a controller holds its slot count (i32) at +0x18 and its slots' records at +0x20, [`SLOT_STRIDE`] bytes each, a
//!   record's first word the pointer to the **slot object**;
//! - a slot object holds the playing animation state's name at +0x10 (a pointer to NUL-ended text, the game's
//!   resource memory or the engine's own interned names), its speed (f32, 1 normal) at +0xd4 and its cross-fade in
//!   game frames (f32, -1 none) at +0xe4;
//! - the controller's frame step in game frames (f32, 1 at full speed) is at +0x124;
//! - the info object is a **registry** of controllers (a count at +0x08, their array at +0x10): the game searches them
//!   last to first for a state's name. Each controller names its **state graph** (+0x48), a resource whose sorted state
//!   names (NUL-ended text in the resource's pool, not hashes) are what a play looks up. A graph is **simple** (its vtable is the named location `anim.graph`: a blob at +0x10, the resource header at
//!   the blob's +0x08, the states' records at its +0x10) or **composite** (`anim.graphParts`: its simple graphs in
//!   128-byte parts at +0x20, a count at +0x18). Any state of a slot's graph plays on that slot: no state names its layer;
//! - the controller's variables (the animation graph's blackboard, +0x40) are set by name through three setters of
//!   the game's own (integer, float, boolean), each answering 1 when the variable exists.

use crate::mem::Field;

/// The one game build whose animation controller this is.
pub const BUILD: &str = "e0f3ccfaf50065ae4ea01eb5aeb13b1a45da3348";

// ---- from an actor to its effect link (Bryblee local change) ----
//
// As the game's OneShotXLinkSearchAndEmit node reaches it (f_8297b740): the actor's components, their +0x68 the link
// component, its +0x70 the effect link's user instance (+0x78 the sound link's); the instance's +0x58 its resource, whose
// +0x18 is the key table the search takes.

/// Of the components: the effect and sound link component.
pub const COMPONENTS_XLINK: Field<u64> = Field::new(0x68);
/// Of the link component: the effect link's user instance.
pub const XLINK_EFFECTS: Field<u64> = Field::new(0x70);
/// Of the user instance: its resource.
pub const EFFECTS_RESOURCE: Field<u64> = Field::new(0x58);
/// Of the resource: the key table the search takes.
pub const RESOURCE_KEYS: Field<u64> = Field::new(0x18);

// ---- an actor's models' colour (Bryblee local change) ----
//
// As the game's ExecuteSetOneTimeEnemyDamageColor node reaches them (f_8286c3c0): the actor's components, their +0x50
// the model component, its +0x20, that +0xd8, that +0x20 the model list: its count (i32) at +0x10, its records at +0x18,
// each record's model at +0x20. A model's damage colour is set by f_80d930d0 (the model, two 3x4 float matrices): the
// enemies' flash (f_80175c60) gives both the identity with its fourth column the colour added, 2 x the damage colour x
// the curve's value, over DamageColorTime frames (12) by DamageColorIntensityCurve.

/// Of the components: the model component.
pub const COMPONENTS_MODEL: Field<u64> = Field::new(0x50);
/// Of the model component: its info.
pub const MODEL_INFO: Field<u64> = Field::new(0x20);
/// Of the info: its units.
pub const MODEL_UNITS: Field<u64> = Field::new(0xd8);
/// Of the units: the model list.
pub const UNITS_LIST: Field<u64> = Field::new(0x20);
/// Of the model list: how many (i32).
pub const LIST_COUNT: u64 = 0x10;
/// Of the model list: its records.
pub const LIST_ITEMS: Field<u64> = Field::new(0x18);
/// Of a record: its model.
pub const ITEM_MODEL: Field<u64> = Field::new(0x20);
/// The most models an actor's colour is set on.
pub const MODELS_MAX: i32 = 16;
// The other way, as the actors' model update reaches them (f_80aa4df0, its calls of f_838fcfa0, which gives one of them
// to f_80d930d0): the model info's +0x168, a model set; its models (pointers) at +0xe0, how many (i32) at +0xd8.
/// Of the model info: its model set.
pub const INFO_SET: Field<u64> = Field::new(0x168);
/// Of the model set: how many models (i32).
pub const SET_COUNT: u64 = 0xd8;
/// Of the model set: its models.
pub const SET_MODELS: Field<u64> = Field::new(0xe0);
// The way the actors' own model update takes (f_8018dba0: the actor's components +0x18, that +0x1c8, given to
// f_80194010, whose +0xf8 then two loads give the object f_80175c60 sets the damage colour from): its records (0x138
// bytes) at +0x68, how many (i32) at +0x60, each record's model at +0x60, the one given to f_80d930d0.
/// Of the components: the model's draw component.
pub const COMPONENTS_DRAW: Field<u64> = Field::new(0x18);
/// Of the draw component: its model holder.
pub const DRAW_HOLDER: Field<u64> = Field::new(0x1c8);
/// Of the model holder: the way to its model records (+0xf8, then two loads).
pub const HOLDER_RECORDS: Field<u64> = Field::new(0xf8);
/// Of the model records' owner: how many (i32).
pub const RECORDS_COUNT: u64 = 0x60;
/// Of the model records' owner: the records.
pub const RECORDS: Field<u64> = Field::new(0x68);
/// A model record's size.
pub const RECORD_STRIDE: u64 = 0x138;
/// Of a model record: its model.
pub const RECORD_MODEL: Field<u64> = Field::new(0x60);

// ---- from an actor to its controller ----

/// Of the components: the animation sequence component.
pub const COMPONENTS_ANIMATION: Field<u64> = Field::new(0x40);
/// Of the animation sequence component: its info object.
pub const COMPONENT_INFO: Field<u64> = Field::new(0x18);
/// Of the info object: the controller now current.
pub const INFO_CONTROLLER: Field<u64> = Field::new(0x18);
/// Of the info object: how many controllers it holds (i32).
pub const INFO_COUNT: Field<i32> = Field::new(0x08);
/// Of the info object: its controllers (pointers), searched last to first.
pub const INFO_CONTROLLERS: Field<u64> = Field::new(0x10);
/// The most controllers a registry is read with.
pub const REGISTRY_MAX: i32 = 16;

// ---- the controller ----

/// Of the controller: its slot count (i32).
pub const CONTROLLER_SLOT_COUNT: Field<i32> = Field::new(0x18);
/// Of the controller: its slots' records.
pub const CONTROLLER_SLOTS: Field<u64> = Field::new(0x20);
/// A slot record's bytes.
pub const SLOT_STRIDE: u64 = 72;
/// Of the controller: the frame's step in game frames (f32).
pub const CONTROLLER_STEP: Field<f32> = Field::new(0x124);
/// The most slots a controller is read with (more: not a controller).
pub const SLOTS_MAX: i32 = 32;
/// Of the controller: its variables.
pub const CONTROLLER_VARIABLES: Field<u64> = Field::new(0x40);
/// Of the controller: its state graph.
pub const CONTROLLER_GRAPH: Field<u64> = Field::new(0x48);

// ---- a state graph ----

/// Of a simple graph: its blob.
pub const GRAPH_BLOB: Field<u64> = Field::new(0x10);
/// Of the blob: the resource header.
pub const BLOB_HEADER: Field<u64> = Field::new(0x08);
/// Of the blob: the states' records, [`STATE_STRIDE`] bytes each, the name's offset in the pool first (i32).
pub const BLOB_STATES: Field<u64> = Field::new(0x10);
/// A state record's bytes.
pub const STATE_STRIDE: u64 = 192;
/// Of a state record: the offset of the name of the state it goes on to (i32, a pool offset as the first word is).
pub const STATE_NEXT: u64 = 48;
/// Of the header: the state count (i32), more than the states: the first words of the records past them are no names'.
pub const HEADER_COUNT: Field<i32> = Field::new(0x0c);
/// Of the header: the offset of the string pool (i32), from the header.
pub const HEADER_POOL: Field<i32> = Field::new(0x3c);
/// The most states a graph is read with.
pub const STATES_MAX: i32 = 8192;
/// Of a composite graph: its part count (i32).
pub const GRAPH_PART_COUNT: Field<i32> = Field::new(0x18);
/// Of a composite graph: its parts.
pub const GRAPH_PARTS: Field<u64> = Field::new(0x20);
/// A part's bytes: its graph (a pointer) first.
pub const PART_STRIDE: u64 = 128;
/// The most parts a composite graph is read with.
pub const PARTS_MAX: i32 = 64;

// ---- a slot object ----

/// Of a slot object: the playing animation state's name, a pointer to NUL-ended text.
pub const SLOT_NAME: Field<u64> = Field::new(0x10);
/// Of a slot object: its speed (f32, 1 normal).
pub const SLOT_RATE: Field<f32> = Field::new(0xd4);
/// Of a slot object: its cross-fade in game frames (f32, -1 none).
pub const SLOT_BLEND: Field<f32> = Field::new(0xe4);

/// A name's most bytes less one (printable ASCII, no space).
pub const NAME_MAX: usize = 64;

// ---- the model colour component (Bryblee local change) ----
//
// The actor's components (+0x270) hold at +0x260 the component the game colours a model through (f_80c91c20 reads
// it). The enemies' damage colour (the AI node `ExecuteSetEnemyDamageColorAndLight`, its update f_8064fd50; the setter
// f_806523d0) gives it the red's strength, a float (the curve's value: 0.723 at once, 1, then down to 0), at +0x90 and
// +0x98, clears bit 21 of +0x128 (else only +0x90 is set, a fade to it), and sets bit 14 of its flags (+0x120), which
// its update reads. The red itself is the game's.

/// Of the components: the model colour component.
pub const COMPONENTS_MODEL_COLOR: u64 = 0x260;
/// Of the model colour component: the damage colour's strength, a float (and again at [`DAMAGE_NOW`]).
pub const DAMAGE_STRENGTH: u64 = 0x90;
/// Of the model colour component: the damage colour's strength now, a float.
pub const DAMAGE_NOW: u64 = 0x98;
/// Of the model colour component: its modes (u32).
pub const MODEL_COLOR_MODES: u64 = 0x128;
/// The bit of [`MODEL_COLOR_MODES`] that fades to the strength given: cleared, it is shown at once.
pub const DAMAGE_FADE: u32 = 1 << 21;
/// Of the model colour component: its flags (u32).
pub const MODEL_COLOR_FLAGS: u64 = 0x120;
/// The bit of [`MODEL_COLOR_FLAGS`] that says the damage colour changed.
pub const DAMAGE_CHANGED: u32 = 1 << 14;
