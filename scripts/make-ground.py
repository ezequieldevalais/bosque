"""Builds public/imagery/ground.png: a spring-coloured ground texture derived from private/imagery/bosque.png (third-party satellite image, never published).
Small objects (cars, baked labels) are removed with a median filter; each area is classified
(ripio / césped / tierra / suelo de bosque) and repainted with the spec palette.
Needs: pip install opencv-python-headless numpy. Same UV space as bosque.png."""
import cv2, numpy as np
src = cv2.imread('private/imagery/bosque.png')            # BGR
h, w = src.shape[:2]
# map-viewer leftovers outside the ruler cut-out: thin near-white bars (+ their chevron) and the "Online Map Service" box at the bottom right
white = (src.min(axis=2) > 225).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(white, connectivity=8)
bad = np.zeros((h, w), np.uint8)
for i in range(1, n):
    x, y, cw, ch, a = st[i]
    if (cw >= 150 and ch <= 35) or (cw >= 800 and y > h - 140): bad[lab == i] = 255
bad = cv2.dilate(bad, np.ones((29, 29), np.uint8))   # also the grey border / blue text of the box and the bars' anti-aliasing
src = cv2.inpaint(src, bad, 7, cv2.INPAINT_TELEA)
den = cv2.medianBlur(src, 31)                              # ~6 m: erases cars, labels, small objects
den = cv2.GaussianBlur(den, (0, 0), 4)
hsv = cv2.cvtColor(den, cv2.COLOR_BGR2HSV).astype(np.float32)
H, S, V = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2]  # hue 0-360
lum = cv2.cvtColor(den, cv2.COLOR_BGR2GRAY).astype(np.float32)

hexc = lambda s: np.array([int(s[i:i + 2], 16) for i in (5, 3, 1)], np.float32)  # -> BGR
PAL = {
    'ripio':  [hexc('#a8a294'), hexc('#b9b4a6'), hexc('#8f897c')],
    'cesped': [hexc('#5f9a3c'), hexc('#7aa648'), hexc('#4f8a34')],
    'tierra': [hexc('#8a6a4a'), hexc('#9a7a56')],
    'bosque': [hexc('#33462a'), hexc('#2a3a24'), hexc('#3d4f2e')],
}
ripio = (S < 0.20) & (lum > 120)
tierra = (~ripio) & (H > 5) & (H < 30) & (S > 0.38) & (lum > 90)
bosque = (~ripio) & (~tierra) & (lum < 95)
cesped = ~(ripio | tierra | bosque)
masks = {k: cv2.GaussianBlur(m.astype(np.float32), (0, 0), 6) for k, m in
         dict(ripio=ripio, cesped=cesped, tierra=tierra, bosque=bosque).items()}
tot = sum(masks.values()) + 1e-6

rng = np.random.default_rng(7)
def noise(sigma, amp):
    n = cv2.GaussianBlur(rng.standard_normal((h, w)).astype(np.float32), (0, 0), sigma)
    return n / (n.std() + 1e-6) * amp
lo, hi = noise(40, 1.0), noise(2, 1.0)
out = np.zeros((h, w, 3), np.float32)
for k, cols in PAL.items():
    t = np.clip(0.5 + 0.3 * lo, 0, 1)[..., None]               # blend between palette tones by low-freq noise
    c = cols[0] * (1 - t) + cols[1 % len(cols)] * t
    out += (masks[k] / tot)[..., None] * c
shade = 0.9 + 0.2 * np.clip((lum - lum.mean()) / (lum.std() + 1e-6), -1.5, 1.5) / 1.5   # keep some of the real light/shade
out *= (shade + 0.04 * hi)[..., None]
cv2.imwrite('public/imagery/ground.png', np.clip(out, 0, 255).astype(np.uint8))
print('ground.png', w, h)
