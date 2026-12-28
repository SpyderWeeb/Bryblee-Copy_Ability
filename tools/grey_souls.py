"""Bryblee v0.9.21: each Soul's own icon made grey, for its tile while it rests (Item_M034d9bfb_Grey<id>, shown by
items.setUsableIcon, Longshot patch 0004). Run on Windows, after tools/rest_icons.py has unpacked the Souls' icons and
the game's zstd dictionary into work/grey/ (game files: never committed). The icons are ASTC: decoded, made grey and
encoded again by the reference repo's texrecolor.py (texture2ddecoder, astc-encoder-py); their shadows are only
renamed. Written into the mod's romfs and the profile's, over the bottle that rest_icons.py put there meanwhile.

    pip install numpy zstandard texture2ddecoder astc-encoder-py
    python D:\\LongShot4.0\\Bryblee-Complete\\Dev\\Bryblee\\tools\\grey_souls.py   (not -I: pip put the packages in the user site, which -I leaves out)
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.dirname(HERE)
PROFILE = r"D:\LongShot4.0\Bryblee-Complete\Profile\mods\bryblee"
REF = r"D:\LongShot4.0\Bryblee-Complete\Dev\from-3.0\reference\OoT-Character-Select\tools"
SOULS = ["Stalfos", "PhantomGanon", "Lizalfos",   # (v0.10.0: and the new forms)
         "Moblin", "GreatMoblin", "Dinolfos", "SkullKid", "Wolfos", "DarkLink", "GerudoThief", "IronKnuckle", "Kotake", "Koume",
         "Twinrova", "Ganondorf", "Ganon", "Stalchild", "KingDodongo", "Dodongo", "Tektite",
         # (v0.12.0: group 2)
         "Keese", "GohmaLarva", "BabyDodongo", "TorchSlug", "Freezard", "Floormaster", "Guay", "Poe", "Biri", "Peahat", "Leever", "Stinger"]
WORK = os.path.join(MOD, "work", "grey")
sys.path.insert(0, REF)

import numpy as np  # noqa: E402
import zstandard  # noqa: E402
import texrecolor  # noqa: E402


def grey(rgb):
    """(n, 3) colours 0..1 -> their brightness, a little darker, as grey."""
    light = (rgb @ np.array([0.299, 0.587, 0.114])) * 0.85
    return np.stack([light, light, light], axis=1)


def main():
    zdict = zstandard.ZstdCompressionDict(open(os.path.join(WORK, "zs.zsdic"), "rb").read())
    pack = zstandard.ZstdCompressor(level=19, dict_data=zdict, write_content_size=True)
    unpack = zstandard.ZstdDecompressor(dict_data=zdict)
    for soul in SOULS:
        old, new = f"Item_M034d9bfb_Soul{soul}", f"Item_M034d9bfb_Grey{soul}"
        for sub, suf in (("Icon", ""), ("IconSh", "_Sh")):
            data = open(os.path.join(WORK, f"{old}{suf}.bntx"), "rb").read()
            if sub == "Icon":
                out = texrecolor.recolour(data, new + suf, grey)
            else:
                d = bytearray(data)
                texrecolor.rename(d, old + suf, new + suf)
                out = bytes(d)
            z = pack.compress(out)
            assert unpack.decompress(z) == out
            for root in (MOD, PROFILE):
                path = os.path.join(root, "romfs", "UI", "Tex", sub, f"{new}{suf}.bntx.zs")
                with open(path, "wb") as f:
                    f.write(z)
            print(f"{new}{suf}: {len(out)} -> {len(z)} bytes, in the mod and the profile")


if __name__ == "__main__":
    main()
