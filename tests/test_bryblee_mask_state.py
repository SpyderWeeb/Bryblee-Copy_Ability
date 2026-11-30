"""Bryblee SP1 read-only mask-state shell regression test.

Compiles the production game/bryblee.c against synthetic flag services. No
checkout file is changed and no game data is required.
"""
import argparse
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUN_ALL_ARGS = ["--cc", "gcc"]

FIXTURE = r'''
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int fake_have_worn, fake_worn;
static int fake_have_assigned;
static int64_t fake_assigned;
static int log_count;
static char last_log[256];

#define GAME_FLAG_ENUM 2
static uint64_t game_flags_mgr(void) { return 1; }
static uint32_t game_flag_hash(const char *s, size_t n) {
    uint32_t h = 2166136261u;
    for (size_t i = 0; i < n; i++) h = (h ^ (unsigned char)s[i]) * 16777619u;
    return h;
}
static int game_flag_bool(uint64_t mgr, uint32_t hash, int *out) {
    (void)mgr;
    if (hash != 0xc27c80fbu || !fake_have_worn) return 0;
    *out = fake_worn;
    return 1;
}
static int game_flag_number(uint64_t mgr, int kind, uint32_t hash, int64_t *out) {
    (void)mgr; (void)hash;
    if (kind != GAME_FLAG_ENUM || !fake_have_assigned) return 0;
    *out = fake_assigned;
    return 1;
}
static void hos_log(const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(last_log, sizeof last_log, fmt, ap);
    va_end(ap);
    log_count++;
}

#include "bryblee.h"
#include "bryblee.c"

#define CHECK(x) do { if (!(x)) { fprintf(stderr, "FAIL:%d: %s\n", __LINE__, #x); return 1; } } while (0)

int main(void) {
    hos_bryblee_reset();
    hos_bryblee_tick();
    CHECK(hos_bryblee_state() == BRYBLEE_STATE_LINK);
    CHECK(hos_bryblee_assigned_item() == 0);
    CHECK(log_count == 1);

    fake_have_worn = 1;
    fake_worn = 0;
    fake_have_assigned = 1;
    fake_assigned = 0xf9e54315u;
    hos_bryblee_tick();
    CHECK(hos_bryblee_state() == BRYBLEE_STATE_LINK);
    CHECK(hos_bryblee_assigned_item() == 0xf9e54315u);
    CHECK(log_count == 1);

    fake_worn = 1;
    hos_bryblee_tick();
    CHECK(hos_bryblee_state() == BRYBLEE_STATE_BASE);
    CHECK(log_count == 2);
    CHECK(strstr(last_log, "state changed: base") != NULL);

    hos_bryblee_tick();
    CHECK(log_count == 2);

    fake_worn = 0;
    hos_bryblee_tick();
    CHECK(hos_bryblee_state() == BRYBLEE_STATE_LINK);
    CHECK(log_count == 3);
    CHECK(strstr(last_log, "state changed: link") != NULL);

    fake_have_worn = 0;
    fake_assigned = 0x12345678u;
    hos_bryblee_tick();
    CHECK(hos_bryblee_state() == BRYBLEE_STATE_LINK);
    CHECK(hos_bryblee_assigned_item() == 0x12345678u);
    CHECK(log_count == 3);

    hos_bryblee_reset();
    CHECK(hos_bryblee_state() == BRYBLEE_STATE_LINK);
    CHECK(hos_bryblee_assigned_item() == 0);

    puts("PASS: Bryblee SP1 mask-state shell is read-only and transition driven");
    return 0;
}
'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cc", default="gcc")
    args = parser.parse_args()

    source = (ROOT / "game" / "bryblee.c").read_text(encoding="utf-8")
    header = (ROOT / "game" / "bryblee.h").read_text(encoding="utf-8")
    tools = (ROOT / "game" / "oot_tools.c").read_text(encoding="utf-8")

    assert "game_flag_bool(manager, BRYBLEE_WORN_MASK_FLAG" in source
    assert "game_flag_number(manager, GAME_FLAG_ENUM" in source
    assert "game_flag_hash(BRYBLEE_ASSIGNED_CHILD" in source
    assert not any(token in source for token in (
        "game_flag_set", "queue_bool", "queue_enum", "recomp_store", "hos_hid"
    )), "Bryblee SP1 must not write game state or inject input"
    assert '#include "bryblee.h"' in tools
    assert "hos_bryblee_tick();" in tools
    assert "BRYBLEE_STATE_LINK" in header and "BRYBLEE_STATE_BASE" in header

    with tempfile.TemporaryDirectory(prefix="bryblee-sp1-") as folder:
        tmp = Path(folder)
        (tmp / "bryblee.c").write_text(source, encoding="utf-8")
        (tmp / "bryblee.h").write_text(header, encoding="utf-8")
        (tmp / "flags.h").write_text("", encoding="utf-8")
        (tmp / "game_host.h").write_text("", encoding="utf-8")
        fixture = tmp / "fixture.c"
        exe = tmp / "fixture.exe"
        fixture.write_text(FIXTURE, encoding="utf-8")
        subprocess.run([
            args.cc, "-std=c11", "-Wall", "-Wextra", "-Werror",
            "-I", str(tmp), str(fixture), "-o", str(exe)
        ], check=True)
        subprocess.run([str(exe)], check=True)


if __name__ == "__main__":
    main()
