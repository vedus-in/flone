"""Fog, bloom and tone for the frames `scene.py` renders.

  python grade.py <shot> <exr dir> <png dir>

The fog is worked out here instead of in the render, where it would be all
noise: a flat haze by distance, plus the light each lamp scatters towards the
camera on its way through (the closed form for a point light in still air).
"""
import glob, math, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import OpenEXR
from PIL import Image

SHOT, SRC, DST = sys.argv[1:4]
NEAR = 30 if SHOT != 'closing' else 16  # the air is clear up to the three columns
FPS = 24
CARD_W, CARD_H, STEP = 4.2, 1.5, 1.66
COLUMNS = [(2.4, 2.3), (7.7, 2.3 + 2 * STEP), (13.0, 2.3 + 4 * STEP)]
WHITE, BLUE, GREEN = np.array([.847] * 3), np.array([.084, .392, 1.0]), np.array([.122, .527, .171])


def ease(t, a, b):
    k = min(1.0, max(0.0, (t - a) / (b - a)))
    return k * k * k * (k * (k * 6 - 15) + 10)


def card_at(t):
    s = [np.array([x, -.75, z + CARD_H / 2]) for x, z in COLUMNS]
    a, b = ease(t, .55, 2.05), ease(t, 2.45, 3.95)
    p = s[0] + (s[1] - s[0]) * a + (s[2] - s[1]) * b
    p[1] -= 1.5 * (math.sin(math.pi * a) + math.sin(math.pi * b))
    c1, c2 = ease(t, 1.25, 2.05), ease(t, 3.15, 3.95)
    c = WHITE + (BLUE - WHITE) * c1
    return p, c + (GREEN - c) * c2


def camera(t):
    push = ease(t, -1.0, 5.6)
    if SHOT == 'landscape':
        return np.array([0, -27 + .9 * push, 1.5]), 28, .085, 0, 0
    if SHOT == 'portrait':
        return np.array([7.7, -31 + .9 * push, 1.5]), 62, .22, 0, 0
    return np.array([6.2, -8.4, 1.0]), 19, 0, math.radians(34), math.radians(-14)


def blur(img, sigma):
    """Gaussian by shrinking first, which is all a wide bloom needs."""
    h, w, _ = img.shape
    k = max(1, int(sigma / 3))
    pad = (-h % k, -w % k)
    small = np.pad(img, ((0, pad[0]), (0, pad[1]), (0, 0)), 'edge')
    small = small.reshape(small.shape[0] // k, k, small.shape[1] // k, k, 3).mean((1, 3))
    s = sigma / k
    r = int(3 * s) + 1
    g = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * s * s)); g /= g.sum()
    for axis in (0, 1):
        q = np.pad(small, [(r, r) if i == axis else (0, 0) for i in range(3)], 'edge')
        small = np.apply_along_axis(lambda v: np.convolve(v, g, 'valid'), axis, q)
    out = np.stack([np.asarray(Image.fromarray(small[..., c].astype(np.float32)).resize((small.shape[1] * k, small.shape[0] * k), Image.BICUBIC)) for c in range(3)], -1)
    return np.maximum(out[:h, :w], 0)


def grade(path):
    frame = int(os.path.basename(path)[:4])
    t = 4.5 if SHOT == 'closing' else frame / FPS
    ch = {}
    for part in OpenEXR.File(path, separate_channels=True).parts:
        ch.update({k.split('.', 1)[1]: v.pixels for k, v in part.channels.items()})
    img = np.stack([ch['Combined.' + c] for c in 'RGB'], -1).astype(np.float64)
    z = ch['Depth.Z'].astype(np.float64)
    h, w, _ = img.shape
    eye, lens, shift, pitch, yaw = camera(t)
    x = ((np.arange(w) + .5) / w - .5) * 36 / lens
    y = (-((np.arange(h) + .5) / h - .5) * h / w + shift) * 36 / lens
    X, Y = np.meshgrid(x, y)
    ray = np.stack([X, np.ones_like(X), Y], -1)
    if pitch:
        c, s = math.cos(pitch), math.sin(pitch)
        ray = np.stack([ray[..., 0], ray[..., 1] * c - ray[..., 2] * s, ray[..., 1] * s + ray[..., 2] * c], -1)
        c, s = math.cos(yaw), math.sin(yaw)
        ray = np.stack([ray[..., 0] * c - ray[..., 1] * s, ray[..., 0] * s + ray[..., 1] * c, ray[..., 2]], -1)
    length = np.linalg.norm(ray, axis=-1)
    ray /= length[..., None]
    dist = np.minimum(z * length, 260.0)

    # Haze: hides the far rows and is lightest low down, where the hall ends.
    clear = np.exp(-np.maximum(dist - NEAR, 0) / 26.0)
    up = ray[..., 2]
    side = np.exp(-((np.arctan2(ray[..., 0], ray[..., 1]) - .28) / .42) ** 2)
    haze = np.where(up > 0, (.004 + .013 * side) * np.exp(-np.maximum(up, 0) / .13) + .0004, .002 + .004 * side)
    img = img * clear[..., None] + (haze * (1 - clear))[..., None] * np.array([.93, .97, 1.06])

    # What the lit card scatters on the way: five points along it.
    p, colour = card_at(t)
    air = np.zeros((h, w))
    for off in np.linspace(-.42, .42, 5):
        v = p + np.array([off * CARD_W, 0, 0]) - eye
        b = ray @ v
        d = np.sqrt(np.maximum((v @ v) - b * b, 0) + .75 ** 2)
        air += (np.arctan((dist - b) / d) + np.arctan(b / d)) / d
    img += (air / 5 * .026)[..., None] * colour

    glare = np.maximum(img - .25, 0)
    s = w / 1920
    img += .22 * blur(glare, 6 * s) + .13 * blur(glare, 26 * s) + .10 * blur(glare, 90 * s)

    # The page around it is black, so the picture falls off to black as well.
    edge = np.clip(np.hypot((X - X.mean()) / np.ptp(x) * 1.15, (Y - Y.min()) / np.ptp(y) - .42) / .78, 0, 1)
    img = np.maximum(img * (1.42 - .62 * edge ** 2)[..., None] - .0016, 0)
    img = np.where(img < .6, img, .6 + .4 * (1 - np.exp(-(img - .6) / .4)))
    srgb = np.where(img <= .0031308, img * 12.92, 1.055 * np.power(np.maximum(img, 1e-9), 1 / 2.4) - .055)
    rng = np.random.default_rng(frame)
    srgb += rng.normal(0, .0052, (h, w, 1)) + rng.uniform(-.5, .5, (h, w, 3)) / 255
    Image.fromarray((np.clip(srgb, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{DST}/{frame:04d}.png')


if __name__ == '__main__':
    os.makedirs(DST, exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        list(pool.map(grade, sorted(glob.glob(SRC + '/*.exr'))))
