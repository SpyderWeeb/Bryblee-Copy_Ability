/* Bryblee SP1 read-only mask-state shell. */
#include "bryblee.h"
#include "flags.h"
#include "game_host.h"

#include <stddef.h>

#define BRYBLEE_WORN_MASK_FLAG 0xc27c80fbu
#define BRYBLEE_ASSIGNED_CHILD "PlayerStatus.AssignableItem.Child"

static BrybleeState bryblee_state = BRYBLEE_STATE_LINK;
static uint32_t bryblee_assigned_item;
static int bryblee_initialized;

static uint32_t bryblee_assigned_child_hash(void) {
    static uint32_t hash;
    if (!hash)
        hash = game_flag_hash(BRYBLEE_ASSIGNED_CHILD,
                              sizeof BRYBLEE_ASSIGNED_CHILD - 1);
    return hash;
}

void hos_bryblee_tick(void) {
    const uint64_t manager = game_flags_mgr();
    int worn = 0;
    int64_t assigned = 0;
    const int have_worn = game_flag_bool(manager, BRYBLEE_WORN_MASK_FLAG, &worn);
    const int have_assigned = game_flag_number(manager, GAME_FLAG_ENUM,
                                                bryblee_assigned_child_hash(),
                                                &assigned);
    const BrybleeState next = have_worn && worn
        ? BRYBLEE_STATE_BASE
        : BRYBLEE_STATE_LINK;

    bryblee_assigned_item = have_assigned ? (uint32_t)assigned : 0;

    if (!bryblee_initialized) {
        bryblee_initialized = 1;
        bryblee_state = next;
        hos_log("bryblee: SP1 state shell initialized: %s (assigned child item #%08x)",
                next == BRYBLEE_STATE_BASE ? "base" : "link",
                bryblee_assigned_item);
        return;
    }

    if (next == bryblee_state) return;

    bryblee_state = next;
    hos_log("bryblee: SP1 state changed: %s (assigned child item #%08x)",
            next == BRYBLEE_STATE_BASE ? "base" : "link",
            bryblee_assigned_item);
}

BrybleeState hos_bryblee_state(void) {
    return bryblee_state;
}

uint32_t hos_bryblee_assigned_item(void) {
    return bryblee_assigned_item;
}

void hos_bryblee_reset(void) {
    bryblee_state = BRYBLEE_STATE_LINK;
    bryblee_assigned_item = 0;
    bryblee_initialized = 0;
}
