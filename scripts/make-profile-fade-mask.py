"""Small deterministic dithered alpha strips for UI edge fades (stdlib only)."""
import math
from pathlib import Path
import random
import struct
import zlib

TILE, DEPTH = 288, 540
OUT = Path(__file__).resolve().parents[1] / "public"
PROFILES = {
    "profile-top": (.975, .07, .97, "down"),
    "home-top": (.65, 0, .98, "down"),
    "home-bottom": (.74, 0, .98, "up"),
    "home-hero": (1, .04, .98, "up"),
    "home-banner": (.88, 0, .80, "right"),
    "gallery-video": (.55, 0, .98, "up"),
}

def chunk(tag, data):
    return struct.pack(">I",len(data)) + tag + data + struct.pack(">I",zlib.crc32(tag+data))

def write_mask(name, peak, start, end, direction):
    rng = random.Random(48216)
    bands = []
    for y in range(DEPTH):
        raw = y / (DEPTH - 1)
        t = max(0.,min(1.,(raw-start)/(end-start)))
        alpha = peak*(1-t**3*(10+t*(-15+t*6)))
        # Near-black cards span 18 display levels. Blend two neighboring
        # levels at the pixel scale rather than leaving full-width stripes.
        target=18*alpha
        lo=math.floor(target)
        high=round((target-lo)*TILE)
        row=[round(255*lo/18)]*(TILE-high)+[round(255*min(18,lo+1)/18)]*high
        rng.shuffle(row)
        bands.append(row)
    if direction=="up":
        bands.reverse()
    if direction=="right":
        bands=list(zip(*bands))
    width,height=len(bands[0]),len(bands)
    data=b"".join(b"\0"+b"".join(bytes((0,v)) for v in row) for row in bands)
    png=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",width,height,8,4,0,0,0))
    (OUT/f"{name}-fade-mask.png").write_bytes(png+chunk(b"IDAT",zlib.compress(data,9))+chunk(b"IEND",b""))

for key, profile in PROFILES.items():
    write_mask(key,*profile)
