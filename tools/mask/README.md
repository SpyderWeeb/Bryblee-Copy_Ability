Glimmerwing, Bryblee's own mask: its source and what makes the game's files of it.

glimmerwing.glb       the model, to open in Blender or any viewer
glimmerwing.npz       the same with its hair bones and pictures, as make_mask.py reads it
glimmerwing_icon.npz  its menu icon and the icon's shadow
designs.py, gen.py    what drew them (Python, numpy, Pillow): python3 gen.py glimmerwing
gendata.py            writes src/hairData.ts (the hair's strands) from the .glb and the .npz
make_mask.py          makes the game's files from your own copy of the game (worn model, held model, textures, icons):
                      make_mask.py <game romfs> glimmerwing.npz <mod romfs> glimmerwing_icon.npz
../mask_files.py      then the rows and texts: mask_files.py <game romfs> <mod romfs> <out romfs>

The files make_mask.py writes hold the game's own data: never share or commit them.
