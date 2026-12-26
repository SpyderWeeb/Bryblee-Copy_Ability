"""What of the mod's folder does not go in the release, and why."""
import re
RULES=[
 ('3.0 body models, not used by the 4.x mod',r'^Model/Player_Child_(Soul_|Bryblee)|^Model/Bryblee_Hidden_Weapon_|^Pack/Actor/Player_Child'),
 ('the winged Npc, never made in the game',r'Npc_Bryblee|^Model/Bryblee_\.Bryblee_|^Tex/Bryblee__'),
 ('forms taken out of the mod',r'Enemy_Stalfos_BrybleeFormL|Bryblee_Stalfos_L|Enemy_GreatMoblin_BrybleeForm'),
 ('hidden mask, not used',r'Bryblee_MaskHidden'),
 ('of another mod (Majora\'s Mask v1.0.2)',r'Mask_Amiibo2|Npc_Kokiri_Saria_Child\.bfevfl'),
 ('grey icon, made on the player\'s PC',r'^UI/Tex/Icon/Item_\w+_Grey'),
]
def why(rel): return next((w for w,p in RULES if re.search(p,rel)),None)
DROP=RULES
