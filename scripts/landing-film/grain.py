"""Film grain for the landing page's pictures: python grain.py <out.png>

One tile of black and white specks, at most 8 levels of alpha.
"""
import sys
import numpy as np
from PIL import Image

noise = np.random.default_rng(3).normal(0, 1, (128, 128))
tile = np.stack([np.where(noise > 0, 255, 0), np.minimum(np.abs(noise) * 3, 8)], -1)
Image.fromarray(tile.astype(np.uint8), 'LA').save(sys.argv[1])
