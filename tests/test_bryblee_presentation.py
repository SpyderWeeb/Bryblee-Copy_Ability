#!/usr/bin/env python3
"""SP2.1 Bryblee presentation-routing regression contract."""

from __future__ import annotations

import argparse
import pathlib
import subprocess
import tempfile
import textwrap


ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = ROOT / "game" / "bryblee_presentation.c"
HEADER = ROOT / "game" / "bryblee_presentation.h"


HARNESS = r"""
#include "bryblee_presentation.h"

#include <assert.h>
#include <stdbool.h>
#include <stddef.h>
#include <string.h>

static void expect_route(
    const char* project,
    const char* fmdb,
    bool active,
    const char* expected_project,
    const char* expected_fmdb,
    HosBrybleePlayerAge expected_age,
    bool expected_substituted
) {
    HosBrybleeModelRoute route =
        hos_bryblee_route_model(project, fmdb, active);

    assert(route.project_name == expected_project ||
           strcmp(route.project_name, expected_project) == 0);

    assert(route.fmdb_name == expected_fmdb ||
           strcmp(route.fmdb_name, expected_fmdb) == 0);

    assert(route.age == expected_age);
    assert(route.substituted == expected_substituted);
}

int main(void) {
    expect_route(
        "Player_Child",
        "Player_Child",
        false,
        "Player_Child",
        "Player_Child",
        HOS_BRYBLEE_PLAYER_AGE_CHILD,
        false
    );

    expect_route(
        "Player_Adult",
        "Player_Adult",
        false,
        "Player_Adult",
        "Player_Adult",
        HOS_BRYBLEE_PLAYER_AGE_ADULT,
        false
    );

    expect_route(
        "Player_Child",
        "Player_Child",
        true,
        "Player_Child_Bryblee",
        "Player_Child",
        HOS_BRYBLEE_PLAYER_AGE_CHILD,
        true
    );

    expect_route(
        "Player_Adult",
        "Player_Adult",
        true,
        "Player_Adult_Bryblee",
        "Player_Adult",
        HOS_BRYBLEE_PLAYER_AGE_ADULT,
        true
    );

    expect_route(
        "Player_Child_Op",
        "Player_Child_Op",
        true,
        "Player_Child_Op",
        "Player_Child_Op",
        HOS_BRYBLEE_PLAYER_AGE_NONE,
        false
    );

    expect_route(
        "Player_Adult_Dark",
        "Player_Adult_Dark",
        true,
        "Player_Adult_Dark",
        "Player_Adult_Dark",
        HOS_BRYBLEE_PLAYER_AGE_NONE,
        false
    );

    expect_route(
        "Npc_Kokiri_WC_Saria",
        "Npc_Kokiri_WC_Saria",
        true,
        "Npc_Kokiri_WC_Saria",
        "Npc_Kokiri_WC_Saria",
        HOS_BRYBLEE_PLAYER_AGE_NONE,
        false
    );

    HosBrybleeModelRoute null_route =
        hos_bryblee_route_model(NULL, NULL, true);

    assert(null_route.project_name == NULL);
    assert(null_route.fmdb_name == NULL);
    assert(
        null_route.age ==
        HOS_BRYBLEE_PLAYER_AGE_NONE
    );
    assert(!null_route.substituted);

    return 0;
}
"""


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--cc",
        default="gcc",
        help="C compiler command",
    )
    args = parser.parse_args()

    for path in (SOURCE, HEADER):
        if not path.is_file():
            raise SystemExit(f"missing source file: {path}")

    source_text = SOURCE.read_text(encoding="utf-8")
    header_text = HEADER.read_text(encoding="utf-8")

    forbidden = (
        "game_flag_set",
        "queue_bool",
        "queue_enum",
        "recomp_store",
        "hos_hid",
        "WriteFile",
        "fwrite",
    )

    combined = source_text + "\n" + header_text

    for term in forbidden:
        if term in combined:
            raise SystemExit(
                f"presentation route contains forbidden term: {term}"
            )

    required = (
        "Player_Child",
        "Player_Adult",
        "Player_Child_Bryblee",
        "Player_Adult_Bryblee",
        "hos_bryblee_route_model",
    )

    for term in required:
        if term not in combined:
            raise SystemExit(
                f"presentation route is missing required term: {term}"
            )

    with tempfile.TemporaryDirectory(
        prefix="bryblee-presentation-"
    ) as temporary:
        temp = pathlib.Path(temporary)
        harness = temp / "harness.c"
        program = temp / "harness.exe"

        harness.write_text(
            textwrap.dedent(HARNESS),
            encoding="utf-8",
        )

        command = [
            args.cc,
            "-std=c11",
            "-Wall",
            "-Wextra",
            "-Werror",
            "-pedantic",
            "-I",
            str(ROOT / "game"),
            str(SOURCE),
            str(harness),
            "-o",
            str(program),
        ]

        subprocess.run(
            command,
            check=True,
            cwd=ROOT,
        )

        subprocess.run(
            [str(program)],
            check=True,
            cwd=ROOT,
        )

    print(
        "PASS: Bryblee SP2.1 presentation route is "
        "player-only, reversible, and side-effect free"
    )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
