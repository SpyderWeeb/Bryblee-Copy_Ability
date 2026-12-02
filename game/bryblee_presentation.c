#include "bryblee_presentation.h"

#include <string.h>

static const char kPlayerChild[] = "Player_Child";
static const char kPlayerAdult[] = "Player_Adult";

static const char kBrybleeChild[] = "Player_Child_Bryblee";
static const char kBrybleeAdult[] = "Player_Adult_Bryblee";

HosBrybleePlayerAge hos_bryblee_player_age(
    const char* project_name
) {
    if (project_name == NULL) {
        return HOS_BRYBLEE_PLAYER_AGE_NONE;
    }

    if (strcmp(project_name, kPlayerChild) == 0) {
        return HOS_BRYBLEE_PLAYER_AGE_CHILD;
    }

    if (strcmp(project_name, kPlayerAdult) == 0) {
        return HOS_BRYBLEE_PLAYER_AGE_ADULT;
    }

    return HOS_BRYBLEE_PLAYER_AGE_NONE;
}

HosBrybleeModelRoute hos_bryblee_route_model(
    const char* project_name,
    const char* fmdb_name,
    bool activate_bryblee
) {
    HosBrybleeModelRoute route = {
        .project_name = project_name,
        .fmdb_name = fmdb_name,
        .age = hos_bryblee_player_age(project_name),
        .substituted = false,
    };

    if (!activate_bryblee) {
        return route;
    }

    switch (route.age) {
        case HOS_BRYBLEE_PLAYER_AGE_CHILD:
            route.project_name = kBrybleeChild;
            route.substituted = true;
            break;

        case HOS_BRYBLEE_PLAYER_AGE_ADULT:
            route.project_name = kBrybleeAdult;
            route.substituted = true;
            break;

        case HOS_BRYBLEE_PLAYER_AGE_NONE:
        default:
            break;
    }

    return route;
}
