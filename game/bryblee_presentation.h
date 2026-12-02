#ifndef HOS_BRYBLEE_PRESENTATION_H
#define HOS_BRYBLEE_PRESENTATION_H

#include <stdbool.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

/*
 * SP2 presentation routing contract.
 *
 * The game formats player model paths from a project name and an FMDB name:
 *
 *     Model/<project>.<fmdb>.bfres
 *
 * Bryblee changes only the project name. The FMDB name remains the original
 * Player_Child or Player_Adult value so the selected resource continues to
 * expose the player model expected by the game.
 *
 * This module is deliberately independent of the model-format hook. It can be
 * regression-tested before the hook and player-recreation path are enabled.
 */

typedef enum HosBrybleePlayerAge {
    HOS_BRYBLEE_PLAYER_AGE_NONE = 0,
    HOS_BRYBLEE_PLAYER_AGE_CHILD,
    HOS_BRYBLEE_PLAYER_AGE_ADULT,
} HosBrybleePlayerAge;

typedef struct HosBrybleeModelRoute {
    const char* project_name;
    const char* fmdb_name;
    HosBrybleePlayerAge age;
    bool substituted;
} HosBrybleeModelRoute;

/*
 * Identify the two player model-project names supported by the presentation
 * route. All other project names return HOS_BRYBLEE_PLAYER_AGE_NONE.
 */
HosBrybleePlayerAge hos_bryblee_player_age(
    const char* project_name
);

/*
 * Route one model request.
 *
 * activate_bryblee == false:
 *     Return the original project and FMDB names unchanged.
 *
 * activate_bryblee == true:
 *     Player_Child -> Player_Child_Bryblee
 *     Player_Adult -> Player_Adult_Bryblee
 *
 * Every non-player request passes through unchanged.
 *
 * Null values also pass through without substitution.
 */
HosBrybleeModelRoute hos_bryblee_route_model(
    const char* project_name,
    const char* fmdb_name,
    bool activate_bryblee
);

#ifdef __cplusplus
}
#endif

#endif
