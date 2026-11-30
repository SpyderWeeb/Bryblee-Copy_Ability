#ifndef LONGSHOT_GAME_BRYBLEE_H
#define LONGSHOT_GAME_BRYBLEE_H

#include <stdint.h>

typedef enum BrybleeState {
    BRYBLEE_STATE_LINK = 0,
    BRYBLEE_STATE_BASE = 1
} BrybleeState;

/*
 * Read-only SP1 state observer.
 *
 * The diagnostic shell observes the game's normal child-mask flow. It does
 * not change input, inventory, models, movement, collision, or save data.
 */
void hos_bryblee_tick(void);
BrybleeState hos_bryblee_state(void);
uint32_t hos_bryblee_assigned_item(void);
void hos_bryblee_reset(void);

#endif
