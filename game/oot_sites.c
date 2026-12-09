/* (longshot) The engine's callbacks at the game's hook sites (game/sites/sites.toml, game/sites.def), where the
   feature itself lives in another file: each is what the old builder's text patch it replaced put at that place,
   with the answer the site's form reads (docs/dev/reference/hooks.md). */
#include "game_host.h"   /* (what the host gives the game: host/game_host.h) */
#include "sites.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "bryblee.h"
#include "bryblee_presentation.h"
#include "flags.h"
#include "game_call.h"

/* ---- build e0f3ccfa's addresses the callbacks read (docs/dev/reference/hooks.md: a callback naming an address belongs to that build) */
#define OOT_TIME_SLOT (0x80435000ULL + (int64_t)75927552 + 2192)   /* (the time object's pointer: 0x84c9e890) */
#define OOT_CLOTH_CLOCK (0x84d61fc8ULL)   /* (the cloth's clock word) */
#define OOT_SITES_BUILD "e0f3ccfaf50065ae4ea01eb5aeb13b1a45da3348"   /* (the build these values are of) */
#define OOT_BUTTON_WAIT_SCREEN 0xe8   /* (a screen button wait node's ScreenName input: [[node + 0xe8] & ~3] its name) */
/* ---- end of the build's addresses */

int hos_oot_opening(Ctx *c, int mode);   /* (game/oot_tools.c: Skip opening) */

/* opening.request (entry): mode 0 observes the request; the function goes on */
int hos_site_opening_request(Ctx *A64_NOESC c) {
    hos_oot_opening(c, 0);
    return 0;
}

/* opening.timeline (entry, can_return): non-zero leaves the timeline unstarted */
int hos_site_opening_timeline(Ctx *A64_NOESC c) { return hos_oot_opening(c, 1); }

/* opening.skipQuery (entry, can_return): non-zero answers the query (x0 set by hos_oot_opening) */
int hos_site_opening_skip_query(Ctx *A64_NOESC c) { return hos_oot_opening(c, 2); }

int hos_oot_autoload_watching(void);   /* (game/oot_autoload.c: Skip title screen waits for the title) */
void hos_oot_autoload_wait(const char *screen);

/* menu.buttonWait and menu.buttonWaitNoDecideAnim (entry): a sequence node starts waiting for a press of a screen's button
   (x0 the node). While Skip title screen waits for the title, the screen's name is read as the function reads it next, and
   told; otherwise nothing is read. The function goes on */
int hos_site_menu_button_wait(Ctx *A64_NOESC c) {
    if (!hos_oot_autoload_watching()) return 0;
    char name[48];
    size_t n = 0;
    const uint64_t input = recomp_load64(c, c->x[0] + OOT_BUTTON_WAIT_SCREEN) & ~3ULL;
    const uint64_t text = input ? recomp_load64(c, input) : 0;
    for (; text && n + 1 < sizeof name; n++)
        if (!(name[n] = (char)recomp_load8(c, text + n))) break;
    name[n] = 0;
    hos_oot_autoload_wait(name);
    return 0;
}

/* Whether the build running has the two sites, so Skip title screen hears the game's button waits: this build is the one
   the callback's offset is of */
int hos_oot_button_wait_sites(void) {
    /* (its table, game/sites/sites.toml, has menu.buttonWait and menu.buttonWaitNoDecideAnim, and a lift
       that cannot place a site of the table stops: builder/crates/sites resolve. So a game of this build has both) */
    return !strcmp(hos_main_build_id, OOT_SITES_BUILD);
}

int hos_oot_trace_save(Ctx *c);   /* (game/oot_tools.c) */

/* save.request (entry, can_return): non-zero drops the request, x0 = 0 set by hos_oot_trace_save */
int hos_site_save_request(Ctx *A64_NOESC c) { return hos_oot_trace_save(c); }

extern volatile float hos_camera_scale;   /* (host/nn_vi.c: the Insert menu's Camera speed, 1.0 as shipped) */

/* camera.yawSpeed and the three others (return): s0, the turn speed the function returns, times the menu's scale; at 100%
   the register as the game left it */
int hos_site_camera_turn_speed(Ctx *A64_NOESC c) {
    if (hos_camera_scale != 1.0f) {
        float t;
        uint32_t u;
        memcpy(&t, c->vreg[0], 4);
        t *= hos_camera_scale;
        memcpy(&u, &t, 4);
        c->vreg[0][0] = u;   /* (a write of s0: the rest of v0 zeroed, as the lift writes it) */
        c->vreg[0][1] = 0;
    }
    return 0;
}

void hos_mouse_camera(uint64_t cam);   /* (host/mouse_native.c: native mouse look) */

/* camera.update (entry): the player camera, before its update reads anything */
void hos_bryblee_transform_tick(Ctx *c);   /* (below: the Bryblee transform's) */
int hos_site_mouse_camera(Ctx *A64_NOESC c) {
    hos_bryblee_transform_tick(c);
    hos_mouse_camera(c->x[0]);
    return 0;
}

void hos_oot_menu_focus(Ctx *c, uint64_t screen, uint64_t pane, uint64_t lr);   /* (game/oot_menu.c: the menus' mouse) */
void hos_oot_menu_tick(Ctx *c, uint64_t screen);

/* menu.focus (entry): the screen, the pane and the caller's return address, before the handler runs */
int hos_site_menu_focus(Ctx *A64_NOESC c) {
    hos_oot_menu_focus(c, c->x[0], c->x[1], c->x[30]);
    return 0;
}

/* menu.update (entry): the screen, before its update runs */
int hos_site_menu_update(Ctx *A64_NOESC c) {
    hos_oot_menu_tick(c, c->x[0]);
    return 0;
}

void hos_prompts_text_draw(uint64_t box);   /* (host/prompts.c: the button prompts changed while the game runs) */
void hos_prompts_text_layout(uint64_t box);
void hos_prompts_glyph(uint64_t slot);

/* text.boxDraw (entry): the text box, before the game draws it */
int hos_site_text_box_draw(Ctx *A64_NOESC c) {
    hos_prompts_text_draw(c->x[0]);
    return 0;
}

/* text.boxLayout (entry): the text box, before its layout looks at its status */
int hos_site_text_box_layout(Ctx *A64_NOESC c) {
    hos_prompts_text_layout(c->x[0]);
    return 0;
}

/* font.glyphRender (entry): FreeType's glyph slot, before ft_smooth_render reads it */
int hos_site_glyph_render(Ctx *A64_NOESC c) {
    hos_prompts_glyph(c->x[1]);
    return 0;
}

int hos_zstd_stream(Ctx *c);   /* (host/hos_zstd.c: 1 when it did the call, x0 its result) */
int hos_zstd_frames(Ctx *c);

/* zstd.stream (entry, can_return): non-zero, the chunk was decoded by libzstd and the function returns with x0 */
int hos_site_zstd_stream(Ctx *A64_NOESC c) { return hos_zstd_stream(c); }

/* zstd.frames (entry, can_return): the same for the whole-buffer decode */
int hos_site_zstd_frames(Ctx *A64_NOESC c) { return hos_zstd_frames(c); }

int hos_oot_cloth_solve(uint32_t step_bits);   /* (game/oot_high_fps.c: HOS_FPS_CLOTH_60) */

/* cloth.solve (entry, can_return): the game's frame step (the float f_83b6ea90 writes at 0x84d61fc8) to the gate; a frame it
   holds returns at once with the job's own result, 0 */
int hos_site_cloth_solve(Ctx *A64_NOESC c) {
    if (hos_oot_cloth_solve((uint32_t)recomp_load32(c, OOT_CLOTH_CLOCK))) return 0;
    c->x[0] = 0;
    return 1;
}

uint32_t hos_movie_frames(uint64_t player);   /* (host/nn_vi.c: 1 while the host gives no frame time) */

/* movie.frameCount (replace add w8, w8, #1): the count steps by the frames' time in 60ths, a 32-bit add as the game's */
int hos_site_movie_frame_count(Ctx *A64_NOESC c) {
    c->x[8] = (uint32_t)(c->x[8] + hos_movie_frames(c->x[20]));
    return 0;
}

extern volatile int hos_scene_rgba16f;   /* (host/nn_vi.c: Native HDR with the PsychoV35 tone mapper) */

/* render.sceneFormat (replace mov w9, #0x1a): RGBA16F (44) in place of R11G11B10F (26) while the switch is on */
int hos_site_scene_format(Ctx *A64_NOESC c) {
    c->x[9] = hos_scene_rgba16f ? 0x2cULL : 0x1aULL;
    return 0;
}

uint32_t hos_oot_damage(uint32_t old, uint32_t next, uint32_t hit);   /* (game/oot_damage.c) */
int hos_oot_is_player(Ctx *c, uint64_t actor);   /* (game/oot_tools.c) */

/* A life write that lowers the player's own life (x19 the actor, x13 its life field: the pointer at +7184, plus 8) takes the
   host's new life in w12: Damage taken's scale, or the old life under heart protection */
static void life_write(Ctx *A64_NOESC c, uint32_t hit) {
    if ((uint32_t)c->x[12] < (uint32_t)c->x[11] && hos_oot_is_player(c, c->x[19]) &&
        c->x[13] == recomp_load64(c, c->x[19] + 7184) + 8)
        c->x[12] = hos_oot_damage((uint32_t)c->x[11], (uint32_t)c->x[12], hit);
}

/* player.lifeHit (before the damage's cas): the hit is x9, whole, before the game clamped the life at 0 */
int hos_site_life_hit(Ctx *A64_NOESC c) {
    life_write(c, (uint32_t)c->x[9]);
    return 0;
}

/* player.lifeWrite (before the other cas): the hit is what the write takes off */
int hos_site_life_write(Ctx *A64_NOESC c) {
    life_write(c, (uint32_t)c->x[11] - (uint32_t)c->x[12]);
    return 0;
}

void hos_oot_lift_player(Ctx *c, uint64_t actor);   /* (game/oot_tools.c: Link's update, the debug tools' flight) */
void hos_oot_flight_pose(Ctx *c, uint64_t actor, uint64_t matrix);
void hos_oot_flight_rotation(Ctx *c, uint64_t controller, uint64_t matrix);

/* player.update (before the movement update's tbnz w8, #1): the actor */
void hos_bryblee_note_player(Ctx *c, uint64_t actor);   /* (below: the Bryblee transform's) */
int hos_site_player_update(Ctx *A64_NOESC c) {
    hos_bryblee_note_player(c, c->x[19]);
    hos_oot_lift_player(c, c->x[19]);
    return 0;
}

/* player.pose (before +0x198, where the update's two paths meet): the actor and its pose matrix */
int hos_site_player_pose(Ctx *A64_NOESC c) {
    hos_oot_flight_pose(c, c->x[19], c->x[25]);
    return 0;
}

/* player.flightRotation (before the blr): the controller and its matrix */
int hos_site_flight_rotation(Ctx *A64_NOESC c) {
    hos_oot_flight_rotation(c, c->x[0], c->x[1]);
    return 0;
}

void hos_oot_free_view(Ctx *c, uint64_t view);   /* (game/oot_tools.c: the free camera) */

/* camera.view (before the head of the views' loop): the view, each time round */
int hos_site_camera_view(Ctx *A64_NOESC c) {
    hos_oot_free_view(c, c->x[20]);
    return 0;
}

void hos_oot_cct_speed(Ctx *c, uint64_t controller, int per_second);   /* (game/oot_tools.c: Movement speed) */

/* player.speedMove and player.speedMoveOther (after Link's move takes the controller): s0 in metres a frame */
int hos_site_speed_per_frame(Ctx *A64_NOESC c) {
    hos_oot_cct_speed(c, c->x[0], 0);
    return 0;
}

/* player.speedSet (the setter's entry) and player.speedSetComponent (after the component's controller is taken): s0 in metres
   a second */
int hos_site_speed_per_second(Ctx *A64_NOESC c) {
    hos_oot_cct_speed(c, c->x[0], 1);
    return 0;
}

int hos_oot_horse_whole_step(uint32_t step_bits, uint64_t slot);   /* (game/oot_high_fps.c) */

/* horse.jumpStep (branch, before the b.pl past the slow-motion branch): taken when the step is the whole frame's. The slot is
   the guest address of the pointer to the game's time object (its +0x10 the frame's step), as the patches named it */
int hos_site_horse_jump_step(Ctx *A64_NOESC c) {
    return hos_oot_horse_whole_step((uint32_t)c->vreg[10][0], OOT_TIME_SLOT);
}

int hos_oot_tex_compact_due(void);   /* (game/oot_tex_compact.c) */

/* texture.compactAsk (branch, before tbz w8, #1 past the ask): taken (no ask) when the flag is set but the host says not now;
   with the flag clear the tbz's own test takes it, and the host is not asked, as the patch's || had it */
int hos_site_tex_compact_ask(Ctx *A64_NOESC c) { return ((c->x[8] >> 1) & 1) && !hos_oot_tex_compact_due(); }

uint32_t hos_oot_solver_steps(uint32_t game, uint32_t scaled_bits, uint32_t per_frame_bits);   /* (game/oot_high_fps.c) */

/* physics.solverSteps and physics.solverStepsOther (after fcvtzs w1, s0): w1 the host's count, the game's at a cap of 60 */
int hos_site_solver_steps(Ctx *A64_NOESC c) {
    c->x[1] = hos_oot_solver_steps((uint32_t)c->x[1], (uint32_t)c->vreg[0][0], (uint32_t)c->vreg[1][0]);
    return 0;
}

int hos_oot_sound_gate(Ctx *c, uint32_t phase, uint64_t slot);   /* (game/oot_high_fps.c: the sound job at 60 Hz) */
uint32_t hos_oot_sound_step(uint32_t step_bits);
uint32_t hos_oot_sound_seconds(uint32_t seconds_bits, uint32_t step_bits);
void hos_oot_bgm_begin(void);
uint64_t hos_oot_bgm_flags(uint64_t at, uint64_t flags);

/* sound.job (entry, can_return): the gate holds the job (non-zero) or runs it. The slot is the guest address of the pointer to
   the game's time object, as the patches named it */
int hos_site_sound_job(Ctx *A64_NOESC c) {
    return !hos_oot_sound_gate(c, (uint32_t)c->x[2], OOT_TIME_SLOT);
}

/* sound.jobStep (after ldr s0, [x8, #0x10]): the step the engine gets, a whole one while the gate holds the job */
int hos_site_sound_job_step(Ctx *A64_NOESC c) {
    c->vreg[0][0] = hos_oot_sound_step((uint32_t)c->vreg[0][0]);
    return 0;
}

/* music.update (entry): the change flags held back since its last run are this run's */
int hos_site_music_update(Ctx *A64_NOESC c) {
    (void)c;
    hos_oot_bgm_begin();
    return 0;
}

/* music.time (after ldr s9, [x8, #0x18]): its step and its seconds, the seconds with the step as the game wrote it */
int hos_site_music_time(Ctx *A64_NOESC c) {
    c->vreg[8][0] = hos_oot_sound_step((uint32_t)c->vreg[8][0]);
    c->vreg[9][0] = hos_oot_sound_seconds((uint32_t)c->vreg[9][0], (uint32_t)recomp_load32(c, c->x[8] + 16));
    return 0;
}

/* music.changeFlags and the three after it (after ldrb w8, [x26, #0x898]): the byte with the flags the gate held back */
int hos_site_music_change_flags(Ctx *A64_NOESC c) {
    c->x[8] = hos_oot_bgm_flags(c->x[26] + 2200, c->x[8]);
    return 0;
}

void hos_oot_drive_target(uint64_t controller, uint64_t body, uint64_t slot);   /* (game/oot_high_fps.c) */

/* physics.driveTarget (after ldr x23, [x20, #0xf0]): the controller and its body, before the target is read; the slot is the
   guest address of the pointer to the game's time object */
int hos_site_drive_target(Ctx *A64_NOESC c) {
    hos_oot_drive_target(c->x[20], c->x[23], OOT_TIME_SLOT);
    return 0;
}

/* physics.driveTargetOther (after ldr x24, [x20, #0xf0]): the same on the path's other copy */
int hos_site_drive_target_other(Ctx *A64_NOESC c) {
    hos_oot_drive_target(c->x[20], c->x[24], OOT_TIME_SLOT);
    return 0;
}

uint32_t hos_oot_cloth_seconds(uint32_t seconds_bits, uint32_t step_bits);   /* (game/oot_high_fps.c) */

/* cloth.time (after ldr d0, [x22, #8]): its low half the host's time, by the game's frame step (the float at 0x84d61fc8); the
   high half as loaded */
int hos_site_cloth_time(Ctx *A64_NOESC c) {
    const uint64_t v = c->vreg[0][0];
    c->vreg[0][0] = (v & 0xffffffff00000000ULL) |
                    hos_oot_cloth_seconds((uint32_t)v, (uint32_t)recomp_load32(c, OOT_CLOTH_CLOCK));
    return 0;
}

uint32_t hos_frame_whole(uint64_t at, uint32_t amount_bits);   /* (host/nn_vi.c: the step's whole frames) */
uint32_t hos_frame_whole_times(uint64_t at, uint32_t amount_bits, uint32_t times);

/* frame.whole* (replace the cut of s0 to a whole number): the counter's whole frames, its fraction carried at its key (the
   address the patches named: the counter's own, or its object) */
int hos_site_whole_pickup(Ctx *A64_NOESC c) {
    c->x[12] = hos_frame_whole(c->x[19] + 864, (uint32_t)c->vreg[0][0]);
    return 0;
}

/* (the water's substeps carried: w9 the whole substeps, w8, which the game multiplies w9 by, 1) */
int hos_site_whole_water(Ctx *A64_NOESC c) {
    c->x[9] = hos_frame_whole_times(c->x[21], (uint32_t)c->vreg[0][0], (uint32_t)c->x[8]);
    c->x[8] = 1;
    return 0;
}

int hos_site_whole_time_of_day(Ctx *A64_NOESC c) {
    c->x[8] = hos_frame_whole(c->x[19] + 60, (uint32_t)c->vreg[0][0]);
    return 0;
}

/* (frame.wholeScarecrowPlay and frame.wholeScarecrowLast: the song's elapsed frames) */
int hos_site_whole_scarecrow(Ctx *A64_NOESC c) {
    c->x[8] = hos_frame_whole(c->x[19] + 0x265fc, (uint32_t)c->vreg[0][0]);
    return 0;
}

int hos_site_whole_scarecrow_record(Ctx *A64_NOESC c) {
    c->x[8] = hos_frame_whole(c->x[9], (uint32_t)c->vreg[0][0]);
    return 0;
}

int hos_site_whole_floor_web(Ctx *A64_NOESC c) {
    c->x[22] = hos_frame_whole(c->x[19] + 2296, (uint32_t)c->vreg[0][0]);
    return 0;
}

int hos_disable_camera_centering(void);   /* (host/mouse_native.c: the Controls row) */

/* camera.followYaw (jump, before the movement path's first instruction, to the other yaw paths' join): with the row on, x25 is
   its parameter base again, as the skipped path leaves it, and the path is skipped */
int hos_site_camera_follow_yaw(Ctx *A64_NOESC c) {
    if (!hos_disable_camera_centering()) return 0;
    c->x[25] = c->x[26];
    return 1;
}

int hos_oot_floor_carry_slow(uint32_t inv_dt_bits, uint64_t slot);   /* (game/oot_high_fps.c) */

/* physics.floorCarry and the two after it (allow, the b.gt to the tenth): asked only when the game's own test holds; the slot is
   the guest address of the pointer to the game's time object */
int hos_site_floor_carry(Ctx *A64_NOESC c) {
    return hos_oot_floor_carry_slow((uint32_t)c->vreg[0][0], OOT_TIME_SLOT);
}

void hos_oot_voice_option(Ctx *A64_NOESC c, A64Fn game);   /* (game/oot_voice.c) */

/* options.voiceWritten (replace bl f_80a9d1c0, x30 set): the host's wrapper, given the game's function */
int hos_site_voice_written(Ctx *A64_NOESC c) {
    hos_oot_voice_option(c, a64_lookup(hos_site_callee));
    return 0;
}

void hos_oot_gpu_alloc(Ctx *A64_NOESC c, A64Fn game);   /* (game/oot_heap_retry.c) */
extern int hos_oot_heap_test_enabled;
int hos_oot_heap_refuse(Ctx *c, uint64_t heap, uint64_t holder, uint64_t lr);
void hos_oot_heap_retry(Ctx *c, uint64_t heap, uint64_t size, uint64_t align, uint64_t lr, uint64_t holder);
void hos_oot_heap_rest_own(Ctx *c, uint64_t holder);
void hos_oot_heap_rest_end(Ctx *c, uint64_t holder);

/* heap.gpuAlloc and heap.gpuAllocOther (replace bl f_80522050, x30 set): the host's wrapper, given the game's function */
int hos_site_gpu_alloc(Ctx *A64_NOESC c) {
    hos_oot_gpu_alloc(c, a64_lookup(hos_site_callee));
    return 0;
}

/* The CPU allocations (replace blr x8, x30 set; x0 the heap, x1 the size, x2 the alignment): the heap's tryAlloc (not
   called while a test switch refuses it: x0 = 0), and a null tried in the heap's parents, which hands the rest of the
   build to the parent that had room through the heaps' holder, read as the place reads it, before the call */
static void heap_alloc(Ctx *A64_NOESC c, uint64_t holder) {
    const uint64_t heap = c->x[0], size = c->x[1], align = c->x[2], lr = c->x[30];
    if (hos_oot_heap_test_enabled && hos_oot_heap_refuse(c, heap, holder, lr)) c->x[0] = 0;
    else a64_icall(c, c->x[8]);
    if (!c->x[0]) hos_oot_heap_retry(c, heap, size, align, lr, holder);
}
/* heap.cpuAlloc and heap.cpuAllocOther, in f_804566e0: the holder is its second argument, kept at sp+56 */
int hos_site_heap_alloc(Ctx *A64_NOESC c) {
    heap_alloc(c, recomp_load64(c, c->x[31] + 56));
    return 0;
}
/* heap.objectAlloc, f_8044f420's 0x238-byte object: the holder is x21 */
int hos_site_heap_alloc_x21(Ctx *A64_NOESC c) {
    heap_alloc(c, c->x[21]);
    return 0;
}
/* heap.objectBuffer and heap.objectBufferOther, f_8044ed60's two buffers: the holder is x22 (its heap just loaded from x22+8) */
int hos_site_heap_alloc_x22(Ctx *A64_NOESC c) {
    heap_alloc(c, c->x[22]);
    return 0;
}
/* heap.blockBuffer and heap.blockObject, f_80443000's buffer and 0x310-byte object: the holder is its fourth argument, kept
   at sp+0 (its heap just loaded from there) */
int hos_site_heap_alloc_sp0(Ctx *A64_NOESC c) {
    heap_alloc(c, recomp_load64(c, c->x[31]));
    return 0;
}
/* heap.restOwn and heap.restEnd (before blr x8, f_804566e0's getFreeSize calls of its heap: x0 the heap, x8 the method,
   both just loaded through the holder at sp+56): a build handed to a parent reads its own heap */
int hos_site_heap_rest_own(Ctx *A64_NOESC c) {
    hos_oot_heap_rest_own(c, recomp_load64(c, c->x[31] + 56));
    return 0;
}
int hos_site_heap_rest_end(Ctx *A64_NOESC c) {
    hos_oot_heap_rest_end(c, recomp_load64(c, c->x[31] + 56));
    return 0;
}

uint64_t hos_oot_song_cue(uint32_t site, uint64_t game);   /* (game/oot_high_fps.c) */

/* song.noteCue (before the instruction after f_832b2af0's call of f_832b7b50): the flag through the host, as site 0 */
int hos_site_song_cue_played(Ctx *A64_NOESC c) {
    c->x[0] = hos_oot_song_cue(0, c->x[0]);
    return 0;
}

/* song.noteCueOther (the same after f_832b2dc0's call): site 1 */
int hos_site_song_cue_other(Ctx *A64_NOESC c) {
    c->x[0] = hos_oot_song_cue(1, c->x[0]);
    return 0;
}

extern volatile int hos_oc_wait, hos_oc_last_kind;   /* (host/nn_hid.c: the ocarina's note controls) */
extern volatile unsigned hos_oc_beat;
/* (the input kinds the note buttons are for: 1 and 3 the field ocarina, 2 a song lesson, 7 the Lost Woods skull kids' songs, 10
   the scarecrow's recording, 11 its recall; 13, a dialogue's, stays the game's) */
#define HOS_OC_BUTTONS(k) ((k) == 1 || (k) == 2 || (k) == 3 || (k) == 7 || (k) == 10 || (k) == 11)

/* ocarina.waitStart (after ldr w1, [x19, #0x20]): the wait began, for the note buttons or not by its kind */
int hos_site_oc_wait_start(Ctx *A64_NOESC c) {
    hos_oc_last_kind = (int)c->x[1], hos_oc_wait = HOS_OC_BUTTONS(c->x[1]) ? 1 : 2, hos_oc_beat++;
    return 0;
}

/* ocarina.waitTick (before tbz w8, #1 past the tick): not running, no wait; running, re-armed and the beat stamped */
int hos_site_oc_wait_tick(Ctx *A64_NOESC c) {
    if (!((c->x[8] >> 1) & 1)) hos_oc_wait = 0;
    else hos_oc_wait = HOS_OC_BUTTONS(hos_oc_last_kind) ? 1 : 2, hos_oc_beat++;
    return 0;
}

/* ocarina.waitMode (before the mode check's b.ne away): the mode refused (z clear), no wait */
int hos_site_oc_wait_mode(Ctx *A64_NOESC c) {
    if (!c->z) hos_oc_wait = 0;
    return 0;
}

/* ocarina.waitContext and ocarina.waitOwner (before the cbnz / cbz on the answer): none, no wait */
int hos_site_oc_wait_none(Ctx *A64_NOESC c) {
    if (!c->x[0]) hos_oc_wait = 0;
    return 0;
}

/* ocarina.waitDone (after the done store) and ocarina.waitReset (after the input reset's call): no wait */
int hos_site_oc_wait_end(Ctx *A64_NOESC c) {
    (void)c;
    hos_oc_wait = 0;
    return 0;
}

uint32_t hos_loop_step(uint64_t at, uint32_t step_bits, uint32_t start_bits, uint32_t end_bits);   /* (host/nn_vi.c) */
uint32_t hos_loop_pose(uint32_t time_bits, uint32_t start_bits, uint32_t end_bits);

uint64_t recomp_fpe_fma32(Ctx *A64_NOESC c, uint64_t a, uint64_t b, uint64_t z);   /* (the runtime's exact float helper) */

/* anim.loopStep and anim.loopStepOther (replace fmul s<d>, s8, s<m>): s<d> = the host's step for the entry at x20 times s<m>,
   its zero's sign from the operands', through the exact helper the lift's own falls back to; s8 keeps the game's step */
static void loop_step_mul(Ctx *A64_NOESC c, int d, int m) {
    uint64_t a = 0, b = 0;
    memcpy(&a, c->vreg[8], 4);
    a = hos_loop_step(c->x[20], (uint32_t)a, (uint32_t)recomp_load32(c, c->x[20] + 16), (uint32_t)recomp_load32(c, c->x[20] + 20));
    memcpy(&b, c->vreg[m], 4);
    const uint64_t v = recomp_fpe_fma32(c, a, b, (a ^ b) & 0x80000000ULL);
    c->vreg[d][0] = v, c->vreg[d][1] = 0;
}

/* anim.loopStep (replace fmul s2, s8, s1) */
int hos_site_loop_step(Ctx *A64_NOESC c) {
    loop_step_mul(c, 2, 1);
    return 0;
}

/* anim.loopStepOther (replace fmul s1, s8, s0) */
int hos_site_loop_step_other(Ctx *A64_NOESC c) {
    loop_step_mul(c, 1, 0);
    return 0;
}

/* anim.loopPose (replace str s0, [x22]): the host's time for drawing stored (the range at +4, +8 of x22); s0 kept */
int hos_site_loop_pose(Ctx *A64_NOESC c) {
    uint64_t v = 0;
    memcpy(&v, &c->vreg[0][0], 4);
    v = hos_loop_pose((uint32_t)v, (uint32_t)recomp_load32(c, c->x[22] + 4), (uint32_t)recomp_load32(c, c->x[22] + 8));
    recomp_store32(c, c->x[22] + 0ULL, v);
    return 0;
}

uint64_t recomp_fpe_div32(Ctx *A64_NOESC c, uint64_t a, uint64_t b);   /* (the runtime's exact float helpers: a64_suyu) */
uint64_t recomp_fpe_fma32(Ctx *A64_NOESC c, uint64_t a, uint64_t b, uint64_t z);

/* steer.rate* (replace fmul s<d>, s0, s<m>): s<d> = s0 / s<m> while 0 < s8 (the step) < 1, its bits tested as the patch did
   (no host float compare, no guest flag changed); else the game's multiply, s0 * s<m> (its zero's sign from the operands'),
   both through the exact helpers the lift's own fall back to, so the value and FPSR are the Arm ones */
static void turn_bound(Ctx *A64_NOESC c, int d, int m) {
    uint64_t a = 0, b = 0;
    memcpy(&a, c->vreg[0], 4);
    memcpy(&b, c->vreg[m], 4);
    const uint64_t z = (a ^ b) & 0x80000000ULL;
    const uint32_t step = (uint32_t)c->vreg[8][0];
    const uint64_t v = step > 0 && step < 0x3f800000u ? recomp_fpe_div32(c, a, b) : recomp_fpe_fma32(c, a, b, z);
    c->vreg[d][0] = v, c->vreg[d][1] = 0;
}

/* steer.rateLower (replace fmul s1, s0, s1) */
int hos_site_turn_rate_lower(Ctx *A64_NOESC c) {
    turn_bound(c, 1, 1);
    return 0;
}

/* steer.rateUpper (replace fmul s0, s0, s8) */
int hos_site_turn_rate_upper(Ctx *A64_NOESC c) {
    turn_bound(c, 0, 8);
    return 0;
}

int hos_oot_barrier_on(void);   /* (game/oot_barrier.c) */
int hos_oot_barrier_wait(uint64_t p, uint32_t off1, uint32_t seen1, uint32_t off2, uint32_t seen2, uint32_t full);
void hos_oot_barrier_wake(uint64_t p);

/* barrier.sleep* (replace bl SleepThread's stub, x30 set): the wait, its words read only when the switch is on, as the
   game's sleep when it is off or the wait answers 0 */
int hos_site_barrier_sleep_claim(Ctx *A64_NOESC c) {   /* (barrier.sleepClaim) */
    const uint64_t sleep = hos_site_callee;   /* (SleepThread, as the lift calls it from the jobs' sleeps) */
    if (!hos_oot_barrier_on() || !hos_oot_barrier_wait(c->x[24], 500, (uint32_t)recomp_load32(c, c->x[24] + 500), 508, (uint32_t)recomp_load32(c, c->x[24] + 508), (uint32_t)c->x[22]))
        a64_lookup(sleep)(c);
    return 0;
}

int hos_site_barrier_sleep_gather(Ctx *A64_NOESC c) {   /* (barrier.sleepGather) */
    const uint64_t sleep = hos_site_callee;   /* (SleepThread, as the lift calls it from the jobs' sleeps) */
    if (!hos_oot_barrier_on() || !hos_oot_barrier_wait(c->x[24], 512, (uint32_t)c->x[25], 512, (uint32_t)c->x[25], (uint32_t)c->x[22]))
        a64_lookup(sleep)(c);
    return 0;
}

int hos_site_barrier_sleep_done(Ctx *A64_NOESC c) {   /* (barrier.sleepDone) */
    const uint64_t sleep = hos_site_callee;   /* (SleepThread, as the lift calls it from the jobs' sleeps) */
    if (!hos_oot_barrier_on() || !hos_oot_barrier_wait(c->x[24], 520, (uint32_t)c->x[19], 520, (uint32_t)c->x[19], (uint32_t)recomp_load32(c, c->x[29] - 100)))
        a64_lookup(sleep)(c);
    return 0;
}

int hos_site_barrier_sleep_other(Ctx *A64_NOESC c) {   /* (barrier.sleepOther) */
    const uint64_t sleep = hos_site_callee;   /* (SleepThread, as the lift calls it from the jobs' sleeps) */
    if (!hos_oot_barrier_on() || !hos_oot_barrier_wait(c->x[19], 528, (uint32_t)c->x[25], 536, (uint32_t)c->x[28], (uint32_t)recomp_load32(c, c->x[31] + 16)))
        a64_lookup(sleep)(c);
    return 0;
}

int hos_site_barrier_sleep_third(Ctx *A64_NOESC c) {   /* (barrier.sleepThird) */
    const uint64_t sleep = hos_site_callee;   /* (SleepThread, as the lift calls it from the jobs' sleeps) */
    if (!hos_oot_barrier_on() || !hos_oot_barrier_wait(c->x[26], 544, (uint32_t)c->x[21], 544, (uint32_t)c->x[21], ~(uint32_t)c->x[28]))
        a64_lookup(sleep)(c);
    return 0;
}

/* barrier.or* (after the ldset into a polled word): the waiters on the job block woken, P the OR's base register */
int hos_site_barrier_wake_x24(Ctx *A64_NOESC c) {
    if (hos_oot_barrier_on()) hos_oot_barrier_wake(c->x[24]);
    return 0;
}

int hos_site_barrier_wake_x19(Ctx *A64_NOESC c) {
    if (hos_oot_barrier_on()) hos_oot_barrier_wake(c->x[19]);
    return 0;
}

int hos_site_barrier_wake_x26(Ctx *A64_NOESC c) {
    if (hos_oot_barrier_on()) hos_oot_barrier_wake(c->x[26]);
    return 0;
}

extern volatile int hos_fixed_resolution, hos_dynres_runs;   /* (host/nn_vi.c) */
extern volatile uint32_t hos_fixed_scale_bits;

/* dynres.fixedPath (branch, before tbz w8, #0 to the fixed path): taken while the host holds the fixed path */
int hos_site_dynres_fixed_path(Ctx *A64_NOESC c) {
    (void)c;
    return hos_fixed_resolution;
}

/* dynres.dynamicFrame (before the instruction after the test: the dynamic path's frames) */
int hos_site_dynres_dynamic_frame(Ctx *A64_NOESC c) {
    (void)c;
    hos_dynres_runs++;
    return 0;
}

/* dynres.fixedScale (replace mov w9, #0x3f800000): w9 = the fixed path's scale, 1.0 as shipped */
int hos_site_dynres_fixed_scale(Ctx *A64_NOESC c) {
    c->x[9] = hos_fixed_scale_bits;
    c->x[9] &= 0xFFFFFFFFULL;
    return 0;
}

extern volatile uint64_t hos_res_module;   /* (host/nn_vi.c: f_831f3200's object, whose +0xe5c is the 3D's scale) */

/* render.fixedScaleApply (before the update of +0xe2c): on the fixed path, a recompute asked for (w8 bit 3) while the 3D's
   scale (+0xe5c) is not the chosen one (scale * +0xe58 / +0xe50): a recompute every frame remade the targets */
int hos_site_fixed_scale_apply(Ctx *A64_NOESC c) {
    if (hos_fixed_resolution) {
        union { uint32_t u; float f; } now = {(uint32_t)recomp_load32(c, c->x[20] + 3676)}, want = {hos_fixed_scale_bits},
            e50 = {(uint32_t)recomp_load32(c, c->x[20] + 3664)}, e58 = {(uint32_t)recomp_load32(c, c->x[20] + 3672)};
        const float d = now.f - (e50.f != 0 ? want.f * e58.f / e50.f : want.f);
        if (d > 1e-4f || d < -1e-4f) c->x[8] |= 8;
    }
    return 0;
}

/* render.fixedScaleFlags (after ldr x8, [x20, #0xe20]): the object for the host; on the fixed path the flags' bits 3/4 (a
   hardcoded 0.75 / 0.5) not looked at */
int hos_site_fixed_scale_flags(Ctx *A64_NOESC c) {
    hos_res_module = c->x[20];
    if (hos_fixed_resolution) c->x[8] &= ~0x18ULL;
    return 0;
}

uint64_t hos_oot_ocb_pick(Ctx *c, uint64_t mgr, uint64_t chosen);   /* (game/oot_ocb_hold.c: HOS_OCB_HOLD_MS) */

/* preload.choice (before the update's test of its choice, tbnz w21, #31): x21 = the unit the update goes on with, the
   held neighbour while another choice has not lasted the hold (the game's own with HOS_OCB_HOLD_MS=0); x19 the manager */
int hos_site_preload_choice(Ctx *A64_NOESC c) {
    c->x[21] = hos_oot_ocb_pick(c, c->x[19], c->x[21]);
    return 0;
}

void hos_sprint_link(Ctx *c);     /* (game/oot_sprint.c: Sprint) */
void hos_sprint_stance(Ctx *c);

/* sprint.link (after Link's movement update loads his input flags into x10; x19 Link): the dash input ORed in while Sprint
   runs */
int hos_site_sprint_link(Ctx *A64_NOESC c) {
    hos_sprint_link(c);
    return 0;
}

/* sprint.stance (after the stance and camera update loads the flags' low byte into x8; x19 Link) */
int hos_site_sprint_stance(Ctx *A64_NOESC c) {
    hos_sprint_stance(c);
    return 0;
}

void hos_oot_jump_speed(uint64_t vec);   /* (game/oot_high_fps.c: a jump's takeoff above 60 fps) */
void hos_oot_takeoff_velocity(uint64_t object, uint64_t velocity, uint64_t slot);

/* jump.takeoffSpeed (after f_80b97d10's last store of the takeoff speed to the vector at x19): the speed kept */
int hos_site_jump_takeoff_speed(Ctx *A64_NOESC c) {
    hos_oot_jump_speed(c->x[19]);
    return 0;
}

/* jump.takeoffVelocity (before f_804f5030's set-velocity call: x19 the body's object, x2 its linear velocity) */
int hos_site_jump_takeoff_velocity(Ctx *A64_NOESC c) {
    hos_oot_takeoff_velocity(c->x[19], c->x[2], OOT_TIME_SLOT);
    return 0;
}

void hos_oot_fov(Ctx *c, uint64_t camera);           /* (game/crates/oot/src/fov.rs: the gameplay field of view, in Rust) */
void hos_oot_shadow(Ctx *c, uint64_t shadow);        /* (game/oot_shadow.c: the sun's shadow resolution) */
void hos_shadow_fit_basis(Ctx *c, uint64_t cascade); /* (game/oot_shadow_fit.c: steady sun shadows) */
int hos_shadow_fit_box(Ctx *c, uint64_t cascade, float b[4]);

/* camera.lens (after the camera update loads its vertical angle into s0; x19 the camera) */
int hos_site_camera_lens(Ctx *A64_NOESC c) {
    hos_oot_fov(c, c->x[19]);
    return 0;
}

/* shadow.cascadeSize (after the cascade size's rounding to a multiple of 8, before its store; x19 the shadow object) */
int hos_site_shadow_cascade_size(Ctx *A64_NOESC c) {
    hos_oot_shadow(c, c->x[19]);
    return 0;
}

/* shadow.fitBasis (after the basis builder's call; x19 the cascade) */
int hos_site_shadow_fit_basis(Ctx *A64_NOESC c) {
    hos_shadow_fit_basis(c, c->x[19]);
    return 0;
}

/* shadow.fitBox (where the box fit's modes meet; x20 the cascade): the slice's bounds, b[] = min x (s5), max x (s4), min y
   (s2), max y (s3), handed to the host, and written back as whole registers (the rest of each zeroed) when it changes them */
int hos_site_shadow_fit_box(Ctx *A64_NOESC c) {
    static const int reg[4] = {5, 4, 2, 3};
    float b[4];
    for (int i = 0; i < 4; i++) memcpy(&b[i], c->vreg[reg[i]], 4);
    if (hos_shadow_fit_box(c, c->x[20], b))
        for (int i = 0; i < 4; i++) {
            uint32_t u;
            memcpy(&u, &b[i], 4);
            a64_vset64(c->vreg[reg[i]], u);
        }
    return 0;
}

int hos_dlss_jitter_clip(uint64_t projection, float out[2]);   /* (host/rx_backend.c: the upscalers' camera jitter) */

/* The jitter added to the third lane (bytes 8 to 11) of the registers holding the projection's rows 0 (x) and 1 (y), -1 for a
   row not loaded at the site; the view is x28, its projection at +0x1a8 */
static void jitter_rows(Ctx *A64_NOESC c, int xreg, int yreg) {
    float j[2];
    if (!hos_dlss_jitter_clip(c->x[28] + 0x1a8, j)) return;
    const int rows[2] = {xreg, yreg};
    for (int axis = 0; axis < 2; axis++) {
        if (rows[axis] < 0) continue;
        float o;
        memcpy(&o, (uint8_t *)c->vreg[rows[axis]] + 8, 4);
        o += j[axis];
        memcpy((uint8_t *)c->vreg[rows[axis]] + 8, &o, 4);
    }
}

/* jitter.viewRows (after ldp q21, q22: rows 0 and 1 are in q19 and q20) */
int hos_site_jitter_view_rows(Ctx *A64_NOESC c) {
    jitter_rows(c, 19, 20);
    return 0;
}

/* jitter.viewRowX (after ldr q26: row 0) */
int hos_site_jitter_view_row_x(Ctx *A64_NOESC c) {
    jitter_rows(c, 26, -1);
    return 0;
}

/* jitter.viewRowY (after ldr q6: row 1) */
int hos_site_jitter_view_row_y(Ctx *A64_NOESC c) {
    jitter_rows(c, -1, 6);
    return 0;
}

/* The performance path forces every change of impostor view to finish in one
   update. Restore the scene's choice for that bit before the game selects its
   quality flags. This also preserves an explicit request to skip the fade. */
int hos_site_foliage_impostor_flags(Ctx *A64_NOESC c) {
    const uint32_t skip_fade = 1u << 16;
    const uint32_t scene = (uint32_t)c->x[8];
    const uint32_t performance = (uint32_t)c->x[9];
    c->x[9] = (performance & ~skip_fade) | (scene & skip_fade);
    return 0;
}

/* model.path (before the instruction after the "Model/%s.%s.bfres" format of f_809727c0): the path of a model component's
   resource sits formatted in the fixed string at sp + 424 (the pointer to its characters at [sp + 424], room for 128).
   While the Bryblee mask is worn, a player's project name is swapped for its Bryblee one
   (game/bryblee_presentation.c), so Model/Player_Child.Player_Child.bfres becomes
   Model/Player_Child_Bryblee.Player_Child.bfres: the same skeleton and FMDB, another body. Any other path is left. */
static void rc_body_seen(int bryblee);
static int bryblee_body_wanted(void);
/* Is the Bryblee mask worn now? The worn-mask flag read at the moment (game/bryblee.c's tick reads the same flag, but only
   as Link updates, which the pause menu stops: a sequence run as the menu closes would see the state before it). The
   tick's state when the flag cannot be read */
static int bryblee_worn_now(void) {
    int worn = 0;
    const uint64_t mgr = game_flags_mgr();
    if (mgr && game_flag_bool(mgr, 0xc27c80fbu, &worn)) return worn != 0;
    return hos_bryblee_state() == BRYBLEE_STATE_BASE;
}
/* The Soul last chosen in Quick Select (souls.rowTrace, below), and its form's body: the Souls that have one
   (work/Souls-staging gen_items.py --soul-body: Model/Player_Child_Soul_<id>.Player_Child.bfres, the creature's model
   renamed Player_Child). Any other Soul is the Bryblee body. */
static char souls_chosen[48];
static const char *const souls_with_body[] = {"Stalfos"};
static int souls_body_of(const char *item, char *out, size_t cap) {
    if (strncmp(item, "Item_Soul_", 10)) return 0;
    for (size_t i = 0; i < sizeof souls_with_body / sizeof souls_with_body[0]; i++)
        if (!strcmp(item + 10, souls_with_body[i])) return snprintf(out, cap, "Player_Child_Soul_%s", souls_with_body[i]) < (int)cap;
    return 0;
}
/* While the form's body is asked for, the worn mask's model is the empty default head under the mask's model name
   (Model/Bryblee_MaskHidden.Armor_Child_Mask_Amiibo2.bfres, gen_items.py --mask-hidden): the mask is hidden in a form */
static int mask_path_swap(Ctx *c, uint64_t text, const char *path, const char *where) {
    const int want = bryblee_body_wanted();
    static int seen;
    if (seen < 8) { seen++; hos_log("bryblee: mask model path (%s, %s): %s", where, want ? "hidden" : "shown", path); }
    if (!want) return 0;
    char out[128];
    if ((size_t)snprintf(out, sizeof out, "Model/Bryblee_MaskHidden%s", path + 30) >= 127) return 0;
    for (size_t i = 0;; i++) {
        recomp_store8_sp(c, text + i, (uint8_t)out[i]);
        if (!out[i]) break;
    }
    hos_log("bryblee: mask hidden (%s): %s -> %s", where, path, out);
    return 0;
}
/* While the form's body is asked for, Link's swords, shields and sheaths are drawn from copies whose bones are all marked
   not visible (Model/Bryblee_Hidden_<project>.<fmdb>.bfres, gen_items.py --hide-gear): the gear stays (its actors, hit
   boxes and bones), only unseen; the form's own weapons are part of its body */
static const char *const gear_hidden[] = {"Weapon_Sword_Kokiri", "Weapon_Shield_Deku", "Weapon_Shield_Hylian",
                                          "Weapon_Sheath_Kokiri", "Weapon_Sword_Master", "Weapon_Sheath_Master",
                                          "Weapon_Shield_Mirror", "Weapon_Sword_Biggoron", "Weapon_Sheath_Biggoron"};
static int gear_path_swap(Ctx *c, uint64_t text, const char *path, const char *where) {
    static int off = -1;   /* (HOS_BRYBLEE_HIDE_GEAR=0: the gear is shown in a form, to tell its part in a fault) */
    if (off < 0) { const char *e = getenv("HOS_BRYBLEE_HIDE_GEAR"); off = e && !strcmp(e, "0"); }
    const int want = bryblee_body_wanted() && !off;
    static int seen;
    if (seen < 12) { seen++; hos_log("bryblee: gear model path (%s, %s): %s", where, want ? "hidden" : "shown", path); }
    if (!want) return 0;
    const char *dot = strchr(path + 6, '.');
    if (!dot) return 0;
    const size_t len = (size_t)(dot - path - 6);
    int known = 0;
    for (size_t i = 0; i < sizeof gear_hidden / sizeof gear_hidden[0] && !known; i++)
        known = strlen(gear_hidden[i]) == len && !strncmp(path + 6, gear_hidden[i], len) && !strncmp(dot + 1, gear_hidden[i], len) &&
                !strcmp(dot + 1 + len, ".bfres");
    if (!known) return 0;
    char out[128];
    if ((size_t)snprintf(out, sizeof out, "Model/Bryblee_Hidden_%s", path + 6) >= 127) return 0;
    for (size_t i = 0;; i++) {
        recomp_store8_sp(c, text + i, (uint8_t)out[i]);
        if (!out[i]) break;
    }
    hos_log("bryblee: gear hidden (%s): %s -> %s", where, path, out);
    return 0;
}
static int model_path_swap(Ctx *c, uint64_t string_object, const char *where, int *calls) {
    const uint64_t text = recomp_load64(c, string_object);
    (void)calls;
    if (!text) return 0;
    char path[160];
    size_t n = 0;
    for (; n + 1 < sizeof path; n++)
        if (!(path[n] = (char)recomp_load8(c, text + n))) break;
    path[n] = 0;
    if (!strncmp(path, "Model/Armor_Child_Mask_Amiibo2.Armor_Child_Mask_Amiibo2.bfres", 61)) return mask_path_swap(c, text, path, where);
    if (!strncmp(path, "Model/Weapon_", 13)) return gear_path_swap(c, text, path, where);
    if (strncmp(path, "Model/Player_", 13)) return 0;
    static int seen;
    if (seen < 8) { seen++; hos_log("bryblee: model path (%s, %s): %s", where, bryblee_body_wanted() ? "Bryblee body" : "Link body", path); }
    const int want = bryblee_body_wanted();
    if (!strncmp(path, "Model/Player_Child.Player_Child.bfres", 37)) rc_body_seen(want);
    if (!want) return 0;
    char *dot = strchr(path + 6, '.');
    if (!dot) return 0;
    char project[64], rest[96];
    if ((size_t)(dot - path - 6) >= sizeof project || strlen(dot) >= sizeof rest) return 0;
    memcpy(project, path + 6, (size_t)(dot - path - 6));
    project[dot - path - 6] = 0;
    strcpy(rest, dot);                                  /* (".<fmdb>.bfres") */
    const HosBrybleeModelRoute route = hos_bryblee_route_model(project, rest, true);
    if (!route.substituted) return 0;
    char out[160];
    const char *body = route.project_name;
    char soul_body[64];
    if (!strcmp(project, "Player_Child") && souls_body_of(souls_chosen, soul_body, sizeof soul_body)) body = soul_body;
    if ((size_t)snprintf(out, sizeof out, "Model/%s%s", body, rest) >= 127) return 0;
    for (size_t i = 0;; i++) {
        recomp_store8_sp(c, text + i, (uint8_t)out[i]);
        if (!out[i]) break;
    }
    hos_log("bryblee: body swap (%s): %s -> %s", where, path, out);
    return 0;
}

static int calls_component;
static int calls_lookup;
static int calls_load;
static int calls_prefetch;
static int calls_actor;
static int calls_resource;
static int calls_twin;
static int calls_modelA;
static int calls_modelB;
static int calls_modelC;
static int calls_modelD;
int hos_site_model_path(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 424, "component", &calls_component); }
int hos_site_model_path_lookup(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31], "lookup", &calls_lookup); }
int hos_site_model_path_load(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 152, "load", &calls_load); }
int hos_site_model_path_prefetch(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 1080, "prefetch", &calls_prefetch); }
/* model.pathActor (f_8002f7a0, string at sp + 0x788), model.pathResource and its twin (f_80383a20 and f_83b3a010, sp + 0x70) */
int hos_site_model_path_actor(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 0x788, "actor", &calls_actor); }
int hos_site_model_path_resource(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 0x70, "resource", &calls_resource); }
int hos_site_model_path_resource_twin(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 0x70, "resourceTwin", &calls_twin); }
/* The four formatters left (f_83b17cf0, f_83b18c30, f_83b34ea0 twice): -mm-transform-masks redirects all twelve */
int hos_site_model_path_model_a(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 0x1f8, "modelA", &calls_modelA); }
int hos_site_model_path_model_b(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 0x48, "modelB", &calls_modelB); }
int hos_site_model_path_model_c(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 0x778, "modelC", &calls_modelC); }
int hos_site_model_path_model_d(Ctx *A64_NOESC c) { return model_path_swap(c, c->x[31] + 0x778, "modelD", &calls_modelD); }

/* ---- Bryblee transform: ZR with the mask worn turns Link into the form's body, B turns him back (the mask stays on);
   taking the mask off (D-pad up) turns him back too. The body is the model the player is made with (model_path_swap),
   so a change rebuilds the resident player: -mm-transform-masks' steps (its code for the scene's resident-actor
   recreate node), run here from the player camera's update instead of a sequence: remember Link's place, ask the
   scene's resident-actor manager to delete him and wait, then ask it to make him there again and wait. The manager is
   the one the scene's own recreate node finds (its enter runs as each scene loads; this build's enter is otherwise an
   empty ret), checked against the player actor before each use. */
#define RC_STATE 0x84ebaf80ULL      /* (past main's .bss, which ends at 0x84eba4c8: the mod's own block) */
#define RC_CAMERA_SLOT 0x84e40c08ULL
#define RC_PLAYER_VTABLE 0x84b45e18ULL
#define RC_FN_NODE_SCENE 0x80965110ULL
#define RC_FN_RESIDENT_MGR 0x80965170ULL
#define RC_FN_DELETE_PLAYER 0x809654c0ULL
#define RC_FN_DELETE_DONE 0x832cb8d0ULL
#define RC_FN_CREATE_PLAYER 0x80963550ULL
#define RC_LIVE_REBUILD 0   /* (the ZR rebuild: the game's own resident recreate request, then the place set) */
#define RC_FN_RECREATE_RESIDENT 0x80965610ULL   /* (mgr, is_child): SeqExecuteSceneRequestCreateResidentActors' request: 1 done */
#define RC_PAD_B (1ULL << 1)
#define RC_PAD_ZR (1ULL << 9)
static volatile int rc_body = 0;               /* the body the player was last made with: 1 the form's, 0 Link's */
static volatile int rc_transformed = 0;        /* ZR asked for the form (cleared by B or the mask taken off) */
static volatile uint64_t rc_mgr = 0;           /* the scene's resident-actor manager */
static volatile uint64_t rc_scene = 0;         /* the scene its getter was last asked with */
static volatile int rc_node_busy = 0;         /* (the recreate node is rebuilding Link) */
static volatile int rc_place_frames = 0;       /* (>0: the new Link is put back at rc_place, tried on this many updates) */
static float rc_place[3];                      /* where Link stood before the rebuild */
static volatile uint64_t rc_actor = 0;         /* the player actor, as his update last gave it */
static volatile uint32_t rc_updates = 0;       /* his updates, counted */

static int bryblee_body_wanted(void) { return rc_transformed && bryblee_worn_now(); }
static void rc_body_seen(int bryblee) { rc_body = bryblee; }

static uint64_t rc_call(Ctx *c, uint64_t fn, int nargs, uint64_t a0, uint64_t a1, uint64_t a2) {
    uint64_t r = 0;
    if (!game_call(c, fn, 0, nargs, (const uint64_t[]){a0, a1, a2}, &r)) {
        static int told;
        if (told++ < 4) hos_log("bryblee: transform: the game's function at %#llx could not be called", (unsigned long long)fn);
        return 0;
    }
    return r;
}
static uint64_t rc_player(uint64_t mgr) {   /* the player actor the resident manager holds, or 0 */
    const uint64_t h = recomp_load8(NULL, mgr + 0x70) == 1 ? mgr + 0x38 : mgr + 0x48;
    if (!recomp_load32(NULL, h)) return 0;
    const uint64_t ref = recomp_load64(NULL, h + 8);
    if (!ref) return 0;
    const uint32_t id = (uint32_t)recomp_load32(NULL, ref + 0x10);
    if (id == 0xffffffffu) return 0;
    const uint64_t slot = recomp_load64(NULL, ref + 8);
    if (!slot || (uint32_t)recomp_load32(NULL, slot + 0x48) != id) return 0;
    return recomp_load64(NULL, slot + 0x40);
}
static int rc_save_player(uint64_t mgr) {
    const uint64_t actor = rc_player(mgr);
    if (!actor || (uint32_t)recomp_load32(NULL, actor + 0x2c) - 7u < 5u) return 0;   /* (none, or going away) */
    recomp_store64(NULL, RC_STATE + 0x40, actor);
    for (int i = 0; i < 48; i += 8) recomp_store64(NULL, RC_STATE + 8 + i, recomp_load64(NULL, actor + 0x31c + i));
    recomp_store32(NULL, RC_STATE, 1);
    return 1;
}
static void rc_camera(uint64_t mgr) {
    const uint64_t actor = rc_player(mgr);
    uint64_t a = actor ? recomp_load64(NULL, actor + 0x270) : 0;
    a = a ? recomp_load64(NULL, a + 0x368) : 0;
    if (!a) return;
    uint64_t cam = recomp_load64(NULL, RC_CAMERA_SLOT);
    if (!cam) return;
    const uint32_t id = (uint32_t)recomp_load32(NULL, cam + 0x48);
    if (id == 0xffffffffu || !(cam = recomp_load64(NULL, cam + 0x40)) || (uint32_t)recomp_load32(NULL, cam + 0x48) != id) return;
    if (!(cam = recomp_load64(NULL, cam + 0x40)) || !(cam = recomp_load64(NULL, cam + 0x270)) || !(cam = recomp_load64(NULL, cam + 0x360))) return;
    recomp_store64(NULL, cam + 0xfe0, a);
}

/* The rebuilt Link put back where Link stood: the game's own move of his character controller (0x806d2530,
   OneShotPhysicsCctChangePosition, as game/oot_tools.c's oot_put_link and the Mark / Return cheats move him), from his
   update, so his physics body moves with him. Tried on his updates until he stands within a unit of the place */
static void rc_put_back(Ctx *c, uint64_t actor) {
    const uint64_t components = recomp_load64(c, actor + 624);
    uint64_t controller = components;
    const unsigned offsets[] = {80, 32, 16, 8};
    for (unsigned i = 0; controller && i < 4; i++) controller = recomp_load64(c, controller + offsets[i]);
    float now[3];
    for (int i = 0; i < 3; i++) {
        const uint32_t bits = (uint32_t)recomp_load32(c, actor + 0x31c + 4 * (uint64_t)i);
        memcpy(&now[i], &bits, 4);
    }
    const float dx = now[0] - rc_place[0], dy = now[1] - rc_place[1], dz = now[2] - rc_place[2];
    if (dx * dx + dy * dy + dz * dz < 1.0f) {
        hos_log("bryblee: transform: Link stands back at %.2f %.2f %.2f", rc_place[0], rc_place[1], rc_place[2]);
        rc_place_frames = 0;
        return;
    }
    if (!controller || recomp_load64(c, controller) != 0x84c54f10ULL || !game_has(0x806d2530ULL)) {
        if (--rc_place_frames == 0) hos_log("bryblee: transform: Link's controller never came; he stays where the game made him");
        return;
    }
    const uint64_t arg = c->x[31] - 16;   /* (the place below the stack, as oot_put_link puts it) */
    for (int i = 0; i < 3; i++) {
        uint32_t bits;
        memcpy(&bits, &rc_place[i], 4);
        recomp_store32_sp(c, arg + 4 * (uint64_t)i, bits);
    }
    recomp_store32_sp(c, arg + 12, 0);
    const GameCallMore lr = {.set_lr = 1, .lr = c->x[30]};
    game_call_more(c, 0x806d2530ULL, arg, 2, (const uint64_t[]){controller, arg}, NULL, &lr);
    if (--rc_place_frames == 0) hos_log("bryblee: transform: Link did not reach his place (%.2f %.2f %.2f, at %.2f %.2f %.2f)",
                                        rc_place[0], rc_place[1], rc_place[2], now[0], now[1], now[2]);
}

/* ---- Bryblee Souls ------------------------------------------------------------------------------------------------
   The Souls are pouch items sharing one item type the game never uses (SOULS_CARRIER, below), so the game's own code handles
   them; each is a candidate of a pause-menu/Quick Select slot (UI/Pouch/PouchTable, work/Souls-staging gen_items.py). */
/* souls.pouchAdd / souls.pouchAddDone (SP2.2S diagnosis): the pouch's own add, entry and return, logged for Souls (the
   name is noted per thread at the entry, so the return knows whose answer it is) */
static _Thread_local char souls_adding[64];
int hos_site_souls_pouch_add(Ctx *A64_NOESC c) {
    souls_adding[0] = 0;
    const uint64_t text = c->x[1] ? recomp_load64(c, c->x[1]) : 0;
    if (!text) return 0;
    char name[64];
    size_t n = 0;
    for (; n + 1 < sizeof name; n++) if (!(name[n] = (char)recomp_load8(c, text + n))) break;
    name[n] = 0;
    if (!strstr(name, "Soul_")) return 0;
    memcpy(souls_adding, name, n + 1);
    hos_log("bryblee: souls: pouch add asked: %s count %d (w3 %u, x4 %#llx, w5 %u, w6 %u, w7 %u)", name, (int)c->x[2],
            (unsigned)c->x[3], (unsigned long long)c->x[4], (unsigned)c->x[5], (unsigned)c->x[6], (unsigned)c->x[7]);
    return 0;
}
/* souls.addProbeA..D (SP2.2S diagnosis): which of the pouch add's ways to answer 0 a Soul takes (only during a Soul's add) */
static void souls_probe_text(Ctx *c, uint64_t string_object, char *out, size_t cap) {
    const uint64_t text = recomp_load64(c, string_object);
    size_t n = 0;
    if (text) for (; n + 1 < cap; n++) if (!(out[n] = (char)recomp_load8(c, text + n))) break;
    out[n] = 0;
}
int hos_site_souls_add_probe_a(Ctx *A64_NOESC c) {
    (void)c;
    if (souls_adding[0]) hos_log("bryblee: souls: probe A (%s): gave up early, the hand-item path", souls_adding);
    return 0;
}
int hos_site_souls_add_probe_b(Ctx *A64_NOESC c) {
    if (!souls_adding[0]) return 0;
    char name[96];
    souls_probe_text(c, c->x[31] + 0x1a8, name, sizeof name);
    hos_log("bryblee: souls: probe B (%s): PouchActorInfo row of \"%s\": %s", souls_adding, name, c->x[0] ? "found" : "NONE (answers 0)");
    return 0;
}
int hos_site_souls_add_probe_c(Ctx *A64_NOESC c) {
    if (!souls_adding[0]) return 0;
    char name[96];
    souls_probe_text(c, c->x[31] + 0x98, name, sizeof name);
    hos_log("bryblee: souls: probe C (%s): looking up \"%s\" (hash %08x) in the pouch map", souls_adding, name,
            game_flag_hash(name, strlen(name)));
    return 0;
}
int hos_site_souls_add_probe_d(Ctx *A64_NOESC c) {
    (void)c;
    if (souls_adding[0]) hos_log("bryblee: souls: probe D (%s): not in the pouch map or GameData: answers 0", souls_adding);
    return 0;
}
int hos_site_souls_pouch_add_done(Ctx *A64_NOESC c) {
    if (souls_adding[0]) hos_log("bryblee: souls: pouch add of %s answered %u", souls_adding, (unsigned)c->x[0]);
    souls_adding[0] = 0;
    return 0;
}

/* souls.countTrace / souls.rowTrace (SP2.2S diagnosis, HOS_SOULS_TRACE=1): the item names the game asks the pouch about,
   through its count (f_805b63e0: x1 a string object, its text at [x1]) and its PouchActorInfo row lookup (f_805aed10: x0 a
   string object), each name and caller logged the first time they meet, with the player-frame tick, so the names Quick
   Select asks about show up as the lines logged when it opens. (Our own count calls are left out.) */
static _Thread_local int souls_self_call;
static volatile unsigned long long souls_trace_tick;
#define SOULS_TRACE_SLOTS 2048
static uint64_t souls_trace_keys[SOULS_TRACE_SLOTS];
static int souls_trace_logged, souls_trace_lock;
static int souls_trace_on(void) {
    static int on = -1;
    if (on < 0) { const char *e = getenv("HOS_SOULS_TRACE"); on = e && *e && strcmp(e, "0"); }
    return on;
}
static void souls_trace(Ctx *c, const char *what, uint64_t string_object) {
    if (souls_self_call || !souls_trace_on() || souls_trace_logged >= 1500) return;
    uint64_t text = 0;
    const void *p = string_object >= 0x100000 ? hos_guest_range(string_object, 8) : NULL;
    if (p) memcpy(&text, p, 8);
    char name[72];
    size_t n = 0;
    for (; n + 1 < sizeof name; n++) {
        const char *q = text >= 0x100000 ? hos_guest_range(text + n, 1) : NULL;
        if (!q || !(name[n] = *q)) break;
        if ((unsigned char)name[n] < 0x20 || (unsigned char)name[n] > 0x7e) { n = 0; break; }
    }
    name[n] = 0;
    if (!n) return;
    const uint64_t caller = c->x[30];
    uint64_t key = (uint64_t)game_flag_hash(name, n) << 32 ^ caller ^ (what[0] == 'r' ? 0x8000000000000000ULL : 0);
    if (!key) key = 1;
    while (__atomic_test_and_set(&souls_trace_lock, __ATOMIC_ACQUIRE)) {}
    int fresh = 0;
    for (uint32_t i = (uint32_t)(key * 0x9e3779b97f4a7c15ULL >> 53), k = 0; k < SOULS_TRACE_SLOTS; k++, i = (i + 1) % SOULS_TRACE_SLOTS) {
        if (souls_trace_keys[i] == key) break;
        if (!souls_trace_keys[i]) { souls_trace_keys[i] = key; fresh = 1; souls_trace_logged++; break; }
    }
    __atomic_clear(&souls_trace_lock, __ATOMIC_RELEASE);
    if (fresh) hos_log("bryblee: souls: trace t=%llu %s \"%s\" from %#llx (x2 %#llx, w3 %u)", souls_trace_tick, what, name,
                       (unsigned long long)caller, (unsigned long long)c->x[2], (unsigned)c->x[3]);
}
int hos_site_souls_count_trace(Ctx *A64_NOESC c) { souls_trace(c, "count", c->x[1]); return 0; }
/* The text of a string object ([obj] its characters) into out: 0 when unreadable, or not printable */
static size_t souls_text_of(uint64_t string_object, char *out, size_t cap) {
    uint64_t text = 0;
    const void *p = string_object >= 0x100000 ? hos_guest_range(string_object, 8) : NULL;
    if (p) memcpy(&text, p, 8);
    size_t n = 0;
    for (; n + 1 < cap; n++) {
        const char *q = text >= 0x100000 ? hos_guest_range(text + n, 1) : NULL;
        if (!q || !(out[n] = *q)) break;
        if ((unsigned char)out[n] < 0x20 || (unsigned char)out[n] > 0x7e) { n = 0; break; }
    }
    out[n] = 0;
    return n;
}
static int souls_is_soul(const char *name) { return !strncmp(name, "Item_Soul_", 10) || !strncmp(name, "Pouch_Soul_", 11); }

/* The Soul last chosen in Quick Select: its row is looked up from f_833e98f0 (0x833e9a50) as it is chosen (SP2.2S trace:
   one lookup there before each ZR, the Soul then in hand) */
int hos_site_souls_row_trace(Ctx *A64_NOESC c) {
    souls_trace(c, "row", c->x[0]);
    if (c->x[30] == 0x833e9a50ULL) {
        char name[48];
        if (souls_text_of(c->x[0], name, sizeof name) && strcmp(name, souls_chosen)) {
            hos_log("bryblee: souls: Quick Select chose %s (was %s)", name, souls_chosen[0] ? souls_chosen : "nothing");
            snprintf(souls_chosen, sizeof souls_chosen, "%s", name);
        }
    }
    return 0;
}

/* Quick Select and the pause menu's item slots (UI/Pouch/PouchTable ItemArray, 24 slots, each a list of candidate items;
   the Souls are candidates of some of them, work/Souls-staging gen_items.py --slot-map):
   souls.slotCountName / souls.slotCountDone: a slot picks its first candidate the pouch holds (f_80a8ef20 asks the count,
     f_805b63e0, of each in turn): while the mask is worn only its Souls count, otherwise only its other items do;
   souls.listName / souls.listKeep: Quick Select's list (f_80a8e0d0) keeps a slot's item when f_805b6af0 says so: while the
     mask is worn only Souls are kept, otherwise no Soul is. */
static _Thread_local char souls_slot_name[64], souls_list_name[64];
static void souls_keep_only(Ctx *c, const char *name, const char *what) {
    if (!name[0]) return;
    const int worn = bryblee_worn_now(), soul = souls_is_soul(name);
    if (worn == soul || !(uint32_t)c->x[0]) return;
    static unsigned logged;
    if (logged < 60) logged++, hos_log("bryblee: souls: %s: %s left out (mask %s)", what, name, worn ? "worn" : "off");
    c->x[0] = 0;
}
int hos_site_souls_slot_count_name(Ctx *A64_NOESC c) { souls_text_of(c->x[1], souls_slot_name, sizeof souls_slot_name); return 0; }
int hos_site_souls_slot_count_done(Ctx *A64_NOESC c) { souls_keep_only(c, souls_slot_name, "slot"); souls_slot_name[0] = 0; return 0; }
int hos_site_souls_list_name(Ctx *A64_NOESC c) { souls_text_of(c->x[1], souls_list_name, sizeof souls_list_name); return 0; }
int hos_site_souls_list_keep(Ctx *A64_NOESC c) { souls_keep_only(c, souls_list_name, "Quick Select"); souls_list_name[0] = 0; return 0; }

/* The Souls share one item type the game never uses (as the 48 bottle contents share BottleA): every Soul item's
   AssignableItem is SOULS_CARRIER (work/Souls-staging gen_items.py --carrier), so the game's own code handles them.
 */
#define SOULS_CARRIER "SheikahWarp"
/* Whether a Soul is in Link's hand (PlayerStatus.AssignableItem.Child, as hos_bryblee_assigned_item reads it) */
static int souls_in_hand(void) {
    static uint32_t carrier;
    if (!carrier) carrier = game_flag_hash(SOULS_CARRIER, strlen(SOULS_CARRIER));
    const uint32_t h = hos_bryblee_assigned_item();
    return h && h == carrier;
}

/* The Souls test (SP2.2S): one Soul given while the mask is worn and Link holds none, the game's own pouch add
   (OneShotAddOrRemovePouchContent, f_828d4a70) and count (f_805b63e0), as game/oot_tools.c's inventory editor makes
   them. HOS_SOULS_TEST_GRANT names another (Item_Soul_<id>); "0" gives none. */
static int souls_pouch_count(Ctx *c, const char *name) {
    const uint64_t manager = recomp_load64(c, 0x84e98e28ULL);
    if (!manager || !game_has(0x805b63e0ULL) || strlen(name) >= 0x60) return -1;
    const uint64_t frame = (c->x[31] - 0x80) & ~0xfULL;
    hos_guest_copy(frame + 0x10, name, strlen(name) + 1);
    recomp_store64_sp(c, frame, frame + 0x10);
    uint64_t n;
    souls_self_call = 1;
    const int called = game_call(c, 0x805b63e0ULL, frame, 4, (const uint64_t[]){manager, frame, 0, 0}, &n);
    souls_self_call = 0;
    if (!called) return -1;
    return (int)(int32_t)n;
}
static int souls_pouch_add(Ctx *c, const char *name) {
    const uint64_t pouch_singleton = recomp_load64(c, 0x84c9e0d0ULL);
    const uint64_t state_singleton = recomp_load64(c, 0x84c9e2a8ULL);
    if (!game_has(0x828d4a70ULL) || !pouch_singleton || !recomp_load64(c, pouch_singleton) || !state_singleton ||
        !recomp_load64(c, state_singleton) || !recomp_load64(c, 0x84eb6888ULL) || !recomp_load64(c, 0x84e8c060ULL) ||
        strlen(name) >= 0x60) return -1;
    const uint64_t event = (c->x[31] - 0xe0) & ~0xfULL;
    hos_guest_fill(event, 0, 0xe0);
    hos_guest_copy(event + 0x80, name, strlen(name) + 1);
    recomp_store64_sp(c, event + 0x20, event + 0x60);
    recomp_store64_sp(c, event + 0x30, event + 0x70);
    recomp_store64_sp(c, event + 0x38, event + 0x68);
    recomp_store64_sp(c, event + 0x48, event + 0x74);
    recomp_store64_sp(c, event + 0x50, event + 0x74);
    recomp_store64_sp(c, event + 0x60, event + 0x80);
    recomp_store64_sp(c, event + 0x68, 0x83f0a6d8ULL);   /* (Script) */
    recomp_store32_sp(c, event + 0x70, 1u);
    uint64_t ret = 0;
    if (!game_call(c, 0x828d4a70ULL, event, 1, (const uint64_t[]){event}, &ret)) return -1;
    return (int)(recomp_load32(c, event + 0x18) >> 30);
}
/* The Souls the test gives: HOS_SOULS_TEST_GRANT, comma-separated actor names ("0": none) */
#define SOULS_TEST_DEFAULT "Item_Soul_Stalfos,Item_Soul_Moblin"
static int souls_test_names(char names[][48], int cap) {
    const char *list = getenv("HOS_SOULS_TEST_GRANT");
    if (!list || !*list) list = SOULS_TEST_DEFAULT;
    if (!strcmp(list, "0")) return 0;
    int n = 0;
    while (*list && n < cap) {
        const char *end = strchr(list, ',');
        size_t len = end ? (size_t)(end - list) : strlen(list);
        if (len && len < 48) { memcpy(names[n], list, len); names[n][len] = 0; n++; }
        list += len + (end ? 1 : 0);
    }
    return n;
}
static int souls_test_given;   /* (set once the test grant has run: the reports follow it) */
static void souls_test_report(Ctx *c) {
    static int frames, reports;
    if (!souls_test_given || reports >= 20 || ++frames < 180) return;
    frames = 0, reports++;
    char names[4][48], held[160] = "";
    const int n = souls_test_names(names, 4);
    for (int i = 0; i < n; i++) {
        const size_t at = strlen(held);
        snprintf(held + at, sizeof held - at, "%s%s %d", i ? ", " : "", names[i], souls_pouch_count(c, names[i]));
    }
    hos_log("bryblee: souls: report %d: held: %s; Link's item #%08x (%s)", reports, n ? held : "(no test Souls)",
            hos_bryblee_assigned_item(), souls_in_hand() ? "a Soul" : "not a Soul");
}
static void souls_test_grant(Ctx *c) {
    static int done;
    if (done) return;
    char names[4][48];
    const int n = souls_test_names(names, 4);
    if (!n) { done = 1; return; }
    if (souls_pouch_count(c, names[0]) < 0) return;   /* (the pouch not ready yet: next frame) */
    done = 1, souls_test_given = 1;
    for (int i = 0; i < n; i++) {
        const int held = souls_pouch_count(c, names[i]);
        if (held > 0) hos_log("bryblee: souls: test: Link already holds %s (%d)", names[i], held);
        else hos_log("bryblee: souls: test: gave %s (event status %d: 2 done, 3 refused)", names[i], souls_pouch_add(c, names[i]));
    }
}

/* player.update's callback, first (Link's update, on a job worker): his actor noted and his updates counted, so the frame
   phase acts only while he is playing (never in the pause menu, whose B closes it); the phase added the first time */
void hos_bryblee_note_player(Ctx *c, uint64_t actor) {
    if (recomp_load64(c, actor) != RC_PLAYER_VTABLE) return;
    {   /* (Link alone, as game/oot_tools.c's hos_oot_lift_player picks him: other actors share his class) */
        const uint64_t components = recomp_load64(c, actor + 624);
        const uint64_t movement = components ? recomp_load64(c, components + 800) : 0;
        if (movement < HOS_HEAP_BASE + 0x1d50 || recomp_load64(c, movement + 24) != actor ||
            !hos_oot_is_player(c, movement - 0x1d50)) return;
    }
    rc_actor = actor;
    rc_updates++;
    if (rc_place_frames > 0) rc_put_back(c, actor);
}

/* camera.update's callback, first (the player camera's update, on a job worker, once a frame in play): the buttons read,
   and a rebuild driven while the body differs. A guest thread with its context, so the game's functions can be called
   (game_call refuses a frame phase's host callback: no context); the camera keeps updating while Link is deleted */
void hos_bryblee_transform_tick(Ctx *c) {
    static uint64_t last_pad;
    static uint32_t seen_updates;
    static int idle_frames, step, step_frames, cooldown;
    const uint64_t pad = hos_hid_buttons, pressed = pad & ~last_pad;
    last_pad = pad;
    const uint32_t updates = rc_updates;
    idle_frames = updates != seen_updates ? 0 : idle_frames + 1;
    seen_updates = updates;
    const int playing = idle_frames <= 2;
    const int worn = bryblee_worn_now();

    if (!worn && rc_transformed) { rc_transformed = 0; hos_log("bryblee: transform: mask off, back to Link"); }
    if (worn && playing && step == 0) souls_test_grant(c);
    if (playing) souls_trace_tick++, souls_test_report(c);
    if (playing && step == 0) {
        if ((pressed & RC_PAD_ZR) && worn && !rc_transformed) {
            /* (a Soul in hand: its form; the only body so far is the placeholder, so every Soul takes it) */
            if (souls_in_hand()) { rc_transformed = 1; hos_log("bryblee: transform: ZR with a Soul in hand (%s): %s, to its form", SOULS_CARRIER, souls_chosen[0] ? souls_chosen : "which one not known"); }
            else hos_log("bryblee: transform: ZR with item #%08x in hand, not a Soul: no transform", hos_bryblee_assigned_item());
        }
        else if ((pressed & RC_PAD_B) && rc_transformed) { rc_transformed = 0; hos_log("bryblee: transform: B, back to Link"); }
    }
    if (cooldown) { cooldown--; return; }

    uint64_t mgr = rc_mgr;
    if (step == 0 && rc_scene) {   /* (the manager fresh from the scene its getter was last asked with) */
        const uint64_t m = rc_call(c, RC_FN_RESIDENT_MGR, 1, rc_scene, 0, 0);
        if (m) mgr = rc_mgr = m;
    }
    /* (off until the rebuild runs inside the game's pause chain: outside it the create is refused for good and Link stays
       deleted. ZR and B still choose the body; nothing rebuilds him from here) */
    if (step == 0 && !RC_LIVE_REBUILD) {
        /* (the rebuild is the pause menu's close sequence's (MinusMenuToMain, the recreate node below): the menu opened and
           closed for it, once a press. The live rebuild left the new Link unstarted: his update never ran) */
        static volatile int pulsed_for = -1;
        static volatile int64_t pulsed_at;   /* (the camera updates on two workers at once: one tap a request) */
        if (pressed & (RC_PAD_ZR | RC_PAD_B) || !worn) pulsed_for = -1;
        const int want = bryblee_body_wanted();
        const int was = pulsed_for;
        if (want != rc_body && playing && was != want && !rc_node_busy && hos_now_ns() - pulsed_at > 1500000000LL &&
            __sync_bool_compare_and_swap(&pulsed_for, was, want)) {
            pulsed_at = hos_now_ns();
            hos_log("bryblee: transform: %s body asked: the pause menu opened and closed for its rebuild", want ? "the form's" : "Link's");
            hos_hid_tap("0:MINUS/100,0.9:B/100");
        }
        return;
    }
    static int tried_for = -1;   /* (the body the last rebuild was for: one attempt a press, no retry loop) */
    if (pressed & (RC_PAD_ZR | RC_PAD_B) || !worn) tried_for = -1;
    if (step == 0) {
        if (bryblee_body_wanted() == rc_body || !playing || !mgr) return;
        if (tried_for == bryblee_body_wanted()) return;
        const uint64_t held = rc_player(mgr);
        if (!held) {   /* (the manager holds no player: not this scene's yet, or between scenes) */
            static int told;
            if (told++ < 4) hos_log("bryblee: transform: the scene's manager holds no player yet; waiting");
            cooldown = 30;
            return;
        }
        if (!rc_save_player(mgr)) { cooldown = 30; return; }
        if (rc_actor) {   /* (Link's place as Longshot's tools read it: his update's object, +0x31c) */
            for (int i = 0; i < 3; i++) {
                const uint32_t bits = (uint32_t)recomp_load32(NULL, rc_actor + 0x31c + 4 * (uint64_t)i);
                memcpy(&rc_place[i], &bits, 4);
            }
            hos_log("bryblee: transform: Link's place %.2f %.2f %.2f", rc_place[0], rc_place[1], rc_place[2]);
        }
        hos_log("bryblee: transform: rebuilding Link (%s body)", bryblee_body_wanted() ? "the form's" : "Link's");
        tried_for = bryblee_body_wanted();
        step = 1, step_frames = 0;
    }
    step_frames++;
    if (step == 1) {   /* Link deleted: asked again each frame until the manager says he is gone */
        const uint64_t asked = rc_call(c, RC_FN_DELETE_PLAYER, 1, mgr, 0, 0);
        const uint64_t gone = rc_call(c, RC_FN_DELETE_DONE, 1, mgr, 0, 0);
        if (asked & gone & 1) { hos_log("bryblee: transform: Link deleted after %d frames", step_frames); step = 2, step_frames = 0; }
        else if (step_frames == 300) { hos_log("bryblee: transform: the delete has waited 300 frames; given up"); recomp_store32(NULL, RC_STATE, 0); step = 0; }
        return;
    }
    if (step == 2) {   /* the game's own resident create (SeqExecuteSceneRequestCreateResidentActors' request), Link gone */
        int child = 1;
        const uint64_t flags = game_flags_mgr();
        if (flags) game_flag_bool(flags, 0xcea220d3u, &child);   /* (Sequence_IsChildhood) */
        if (rc_call(c, RC_FN_RECREATE_RESIDENT, 2, mgr, child ? 1 : 0, 0) & 1) {
            hos_log("bryblee: transform: the resident create asked after %d frames; the new Link is put back by his update",
                    step_frames);
            recomp_store32(NULL, RC_STATE, 0);
            rc_place_frames = 600;
            step = 0, cooldown = 20;
        } else if (step_frames == 300) hos_log("bryblee: transform: the resident create has been refused for 300 frames");
        return;
    }
    if (step == 3) {   /* Link put back where he was (the mod's place set), until it takes or 300 frames pass */
        if (step_frames == 1) rc_camera(mgr);
        if (rc_call(c, RC_FN_CREATE_PLAYER, 3, mgr, RC_STATE + 8, RC_STATE + 0x14) & 1) {
            hos_log("bryblee: transform: Link placed back after %d frames (%s body)", step_frames, rc_body ? "the form's" : "Link's");
            recomp_store32(NULL, RC_STATE, 0);
            step = 0, cooldown = 20;
        } else if (step_frames == 300) {
            hos_log("bryblee: transform: the place set refused for 300 frames (%s body); Link stays where the game made him",
                    rc_body ? "the form's" : "Link's");
            recomp_store32(NULL, RC_STATE, 0);
            step = 0, cooldown = 20;
        }
    }
}

void hos_hid_tap(const char *presses);   /* (host/nn_hid.c) */
static void rc_node_done(Ctx *c, uint64_t node) {
    recomp_store32(c, node + 0x18, 0x80000000u | ((uint32_t)recomp_load32(c, node + 0x18) & 0x3fffffffu));
}
static int rc_node_needed(Ctx *c) { return bryblee_body_wanted() != rc_body || recomp_load32(c, RC_STATE); }
/* The recreate node's run (the sequence's first run, bool input 0: Link's place saved and he is deleted; its second,
   input 1: he is put back there, made again by the game's resident create between them), as -mm-transform-masks has it */
static void rc_node_run(Ctx *c, uint64_t node) {
    const uint64_t in = recomp_load64(c, node + 0x20);
    const int create = in && recomp_load8(c, in);
    const uint64_t scene = rc_call(c, RC_FN_NODE_SCENE, 1, node, 0, 0);
    const uint64_t mgr = scene ? rc_call(c, RC_FN_RESIDENT_MGR, 1, scene, 0, 0) : 0;
    if (!mgr) { hos_log("bryblee: transform: the node has no resident manager"); rc_node_done(c, node); rc_node_busy = 0; return; }
    rc_mgr = mgr;
    rc_node_busy = 1;
    if (!create) {
        rc_save_player(mgr);
        const uint64_t asked = rc_call(c, RC_FN_DELETE_PLAYER, 1, mgr, 0, 0);
        const uint64_t gone = rc_call(c, RC_FN_DELETE_DONE, 1, mgr, 0, 0);
        if (!(asked & gone & 1)) return;
        hos_log("bryblee: transform: (menu close) Link deleted (place saved: %s)", recomp_load32(c, RC_STATE) ? "yes" : "no");
        rc_node_done(c, node);
        return;
    }
    if (!recomp_load32(c, RC_STATE)) rc_save_player(mgr);
    if (!recomp_load32(c, RC_STATE)) { hos_log("bryblee: transform: (menu close) no saved place"); rc_node_done(c, node); rc_node_busy = 0; return; }
    rc_camera(mgr);
    if (!(rc_call(c, RC_FN_CREATE_PLAYER, 3, mgr, RC_STATE + 8, RC_STATE + 0x14) & 1)) return;
    recomp_store32(c, RC_STATE, 0);
    hos_log("bryblee: transform: (menu close) Link made again (%s body)", rc_body ? "the form's" : "Link's");
    rc_node_done(c, node);
    rc_node_busy = 0;
}
/* player.recreateEnter (entry; the function is an empty ret after it, SeqExecuteWaitInitializeEventMgr's in this build):
   the scene's manager noted; while the body differs from the one asked for, the node is ours */
int hos_site_player_recreate_enter(Ctx *A64_NOESC c) {
    const uint64_t node = c->x[0];
    const uint64_t scene = rc_call(c, RC_FN_NODE_SCENE, 1, node, 0, 0);
    const uint64_t mgr = scene ? rc_call(c, RC_FN_RESIDENT_MGR, 1, scene, 0, 0) : 0;
    if (mgr && mgr != rc_mgr) { rc_mgr = mgr; hos_log("bryblee: transform: the scene's resident manager noted"); }
    if (!rc_node_needed(c)) return 0;
    recomp_store32(c, node + 0x18, (uint32_t)recomp_load32(c, node + 0x18) & 0x3fffffffu);
    rc_node_run(c, node);
    return 0;
}
/* player.recreateUpdate (entry, can_return): ours while a rebuild is needed, else the game's own update */
int hos_site_player_recreate_update(Ctx *A64_NOESC c) {
    const uint64_t node = c->x[0];
    if (!rc_node_needed(c)) return 0;
    if (((uint32_t)recomp_load32(c, node + 0x18) >> 30) != 2) rc_node_run(c, node);
    return 1;
}
/* player.residentScene (entry): the scene the resident-actor manager is asked for, noted */
int hos_site_player_resident_scene(Ctx *A64_NOESC c) {
    if (c->x[0]) rc_scene = c->x[0];
    return 0;
}


/* Bryblee Soul forms, animation trace (HOS_ANIM_TRACE=1: every actor; =player: only actors whose first animation archive is
   Player_*): the AS commands played (anim.asPlay, f_802222a0) and the skeletal clips looked up by name in the animation
   archives (anim.clipFindA..O: the bl to strlen inside each lookup, x0 the name; the archive holder's resource +0x10, its
   name at resource +0x20). Each (name, site, archive) is logged once, at most 4000 lines. */
static int anim_trace_mode(void) {
    static int mode = -1;
    if (mode < 0) {
        const char *e = getenv("HOS_ANIM_TRACE");
        mode = !e || !*e || !strcmp(e, "0") ? 0 : !strcmp(e, "player") ? 2 : 1;
    }
    return mode;
}
static size_t anim_cstr(uint64_t p, char *out, size_t cap) {
    size_t n = 0;
    for (; n + 1 < cap; n++) {
        const char *q = p >= 0x100000 ? hos_guest_range(p + n, 1) : NULL;
        if (!q || !(out[n] = *q)) break;
        if ((unsigned char)out[n] < 0x20 || (unsigned char)out[n] > 0x7e) { n = 0; break; }
    }
    out[n] = 0;
    return n;
}
static uint64_t anim_u64(uint64_t p) {
    uint64_t v = 0;
    const void *q = p >= 0x100000 ? hos_guest_range(p, 8) : NULL;
    if (q) memcpy(&v, q, 8);
    return v;
}
/* A resource's name ([res + 0x20] points at a u16 length, then the characters) */
static size_t anim_res_name(uint64_t res, char *out, size_t cap) {
    out[0] = 0;
    const uint64_t s = anim_u64(res + 0x20);
    return s ? anim_cstr(s + 2, out, cap) : 0;
}
/* The first animation archive of an actor (actor +0x270 -> +0x8 -> +0x18 -> +0x40: the archive set, +0xd8 count, +0xe0 array) */
static size_t anim_actor_archive(uint64_t actor, char *out, size_t cap) {
    out[0] = 0;
    uint64_t p = anim_u64(actor + 0x270);
    if (p) p = anim_u64(p + 0x8);
    if (p) p = anim_u64(p + 0x18);
    if (p) p = anim_u64(p + 0x40);
    if (!p) return 0;
    const uint64_t arr = anim_u64(p + 0xe0), holder = arr ? anim_u64(arr) : 0;
    return holder ? anim_res_name(anim_u64(holder + 0x10), out, cap) : 0;
}
#define ANIM_TRACE_SLOTS 8192
static uint64_t anim_trace_keys[ANIM_TRACE_SLOTS];
static unsigned anim_trace_logged;
static volatile int anim_trace_lock;
static int anim_trace_fresh(const char *a, const char *b, const char *c) {
    uint64_t key = (uint64_t)game_flag_hash(a, strlen(a)) << 32 ^ game_flag_hash(b, strlen(b)) ^ (uint64_t)game_flag_hash(c, strlen(c)) << 11;
    if (!key) key = 1;
    int fresh = 0;
    while (__atomic_test_and_set(&anim_trace_lock, __ATOMIC_ACQUIRE)) {}
    if (anim_trace_logged < 4000)
        for (uint32_t i = (uint32_t)(key * 0x9e3779b97f4a7c15ULL >> 51), k = 0; k < ANIM_TRACE_SLOTS; k++, i = (i + 1) % ANIM_TRACE_SLOTS) {
            if (anim_trace_keys[i] == key) break;
            if (!anim_trace_keys[i]) { anim_trace_keys[i] = key; fresh = 1; anim_trace_logged++; break; }
        }
    __atomic_clear(&anim_trace_lock, __ATOMIC_RELEASE);
    return fresh;
}
static void anim_trace_find(Ctx *c, const char *site, uint64_t holder) {
    const int mode = anim_trace_mode();
    if (!mode) return;
    char name[80], arch[80];
    if (!anim_cstr(c->x[0], name, sizeof name)) return;
    arch[0] = 0;
    if (holder) anim_res_name(anim_u64(holder + 0x10), arch, sizeof arch);
    if (mode == 2 && strncmp(arch, "Player_", 7)) return;
    if (anim_trace_fresh(name, site, arch))
        hos_log("bryblee: anim: clip \"%s\" site %s archive %s from %#llx t=%llu", name, site, arch[0] ? arch : "?",
                (unsigned long long)c->x[30], souls_trace_tick);
}
int hos_site_anim_as_play(Ctx *A64_NOESC c) {
    const int mode = anim_trace_mode();
    if (!mode) return 0;
    const uint64_t req = c->x[0], actor = anim_u64(req);
    char name[80], arch[80];
    if (!actor || !anim_cstr(anim_u64(req + 8), name, sizeof name)) return 0;
    anim_actor_archive(actor, arch, sizeof arch);
    if (mode == 2 && strncmp(arch, "Player_", 7)) return 0;
    uint32_t slot = 0;
    const void *q = hos_guest_range(req + 0x10, 4);
    if (q) memcpy(&slot, q, 4);
    char where[24];
    snprintf(where, sizeof where, "as%u", slot);
    if (anim_trace_fresh(name, where, arch))
        hos_log("bryblee: anim: command \"%s\" slot %u actor %#llx (%s) from %#llx t=%llu", name, slot, (unsigned long long)actor,
                arch[0] ? arch : "?", (unsigned long long)c->x[30], souls_trace_tick);
    return 0;
}
int hos_site_anim_clip_find_a(Ctx *A64_NOESC c) { anim_trace_find(c, "A", c->x[24]); return 0; }
int hos_site_anim_clip_find_b(Ctx *A64_NOESC c) { anim_trace_find(c, "B", c->x[20]); return 0; }
int hos_site_anim_clip_find_c(Ctx *A64_NOESC c) { anim_trace_find(c, "C", c->x[20]); return 0; }
int hos_site_anim_clip_find_d(Ctx *A64_NOESC c) { anim_trace_find(c, "D", c->x[23]); return 0; }
int hos_site_anim_clip_find_e(Ctx *A64_NOESC c) { anim_trace_find(c, "E", c->x[26]); return 0; }
int hos_site_anim_clip_find_f(Ctx *A64_NOESC c) { anim_trace_find(c, "F", c->x[20]); return 0; }
int hos_site_anim_clip_find_g(Ctx *A64_NOESC c) { anim_trace_find(c, "G", c->x[20]); return 0; }
int hos_site_anim_clip_find_h(Ctx *A64_NOESC c) { anim_trace_find(c, "H", c->x[20]); return 0; }
int hos_site_anim_clip_find_i(Ctx *A64_NOESC c) { anim_trace_find(c, "I", c->x[20]); return 0; }
int hos_site_anim_clip_find_j(Ctx *A64_NOESC c) { anim_trace_find(c, "J", c->x[20]); return 0; }
int hos_site_anim_clip_find_k(Ctx *A64_NOESC c) { anim_trace_find(c, "K", c->x[20]); return 0; }
int hos_site_anim_clip_find_l(Ctx *A64_NOESC c) { anim_trace_find(c, "L", c->x[20]); return 0; }
int hos_site_anim_clip_find_m(Ctx *A64_NOESC c) { anim_trace_find(c, "M", c->x[20]); return 0; }
int hos_site_anim_clip_find_n(Ctx *A64_NOESC c) { anim_trace_find(c, "N", c->x[19]); return 0; }
int hos_site_anim_clip_find_o(Ctx *A64_NOESC c) { anim_trace_find(c, "O", 0); return 0; }
