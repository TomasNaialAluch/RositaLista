"""Vectoriza la rosa dibujada a mano del logo (public/logo.png) y la guarda como public/rosa.svg.

Sigue el borde de la transparencia con precisión de subpíxel (marching squares), reduce los puntos
y suaviza las curvas sin redondear las puntas. Uso, desde next/:  python scripts/rosa-a-svg.py
Requiere Pillow.
"""
import math
from PIL import Image

# Recorte que contiene solo la rosa (sin las letras), en píxeles del logo original.
CROP = (1100, 0, 2300, 990)
LEVEL = 127.5
TOLERANCE = 0.9  # píxeles de desvío permitido al reducir puntos
CORNER = 48  # grados de giro a partir de los cuales un punto es una punta
COLOR = "#c04f67"

alpha = Image.open("public/logo.png").crop(CROP).getchannel("A")
width, height = alpha.size
pixels = alpha.load()


def value(x, y):
    return pixels[x, y] if 0 <= x < width and 0 <= y < height else 0


# Cada celda aporta segmentos entre cruces de borde; el cruce se identifica por la arista que corta.
def crossing(a, b):
    va, vb = value(*a), value(*b)
    t = (LEVEL - va) / (vb - va)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


links, points = {}, {}
for y in range(-1, height):
    for x in range(-1, width):
        corners = [(x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1)]
        inside = [value(*c) > LEVEL for c in corners]
        if all(inside) or not any(inside):
            continue
        cut = []
        for i in range(4):
            if inside[i] != inside[(i + 1) % 4]:
                edge = tuple(sorted((corners[i], corners[(i + 1) % 4])))
                points[edge] = crossing(*edge)
                cut.append((i, edge))
        pairs = [(cut[0][1], cut[1][1])]
        if len(cut) == 4:  # silla: se decide con el promedio del centro
            centre = sum(value(*c) for c in corners) / 4 > LEVEL
            e = [c[1] for c in cut]
            pairs = [(e[0], e[1]), (e[2], e[3])] if centre == inside[0] else [(e[3], e[0]), (e[1], e[2])]
        for a, b in pairs:
            links.setdefault(a, []).append(b)
            links.setdefault(b, []).append(a)

contours, seen = [], set()
for start in links:
    if start in seen:
        continue
    loop, previous, current = [], None, start
    while current not in seen:
        seen.add(current)
        loop.append(points[current])
        options = [n for n in links[current] if n != previous and n not in seen]
        if not options:
            break
        previous, current = current, options[0]
    if len(loop) > 20:  # descarta motas
        contours.append(loop)


def simplify(line):
    """Douglas-Peucker sin recursión."""
    keep = {0, len(line) - 1}
    stack = [(0, len(line) - 1)]
    while stack:
        i, j = stack.pop()
        (ax, ay), (bx, by) = line[i], line[j]
        length = math.hypot(bx - ax, by - ay) or 1e-9
        worst, at = 0, None
        for k in range(i + 1, j):
            px, py = line[k]
            d = abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length
            if d > worst:
                worst, at = d, k
        if worst > TOLERANCE:
            keep.add(at)
            stack += [(i, at), (at, j)]
    return [line[k] for k in sorted(keep)]


def closed(loop):
    far = max(range(len(loop)), key=lambda k: math.dist(loop[0], loop[k]))
    return simplify(loop[: far + 1])[:-1] + simplify(loop[far:] + [loop[0]])[:-1]


def turn(a, b, c):
    d = math.degrees(math.atan2(c[1] - b[1], c[0] - b[0]) - math.atan2(b[1] - a[1], b[0] - a[0]))
    return abs((d + 180) % 360 - 180)


outline = [closed(c) for c in contours]
xs = [p[0] for c in outline for p in c]
ys = [p[1] for c in outline for p in c]
pad = 4
ox, oy = min(xs) - pad, min(ys) - pad


def f(p):
    return f"{p[0] - ox:.1f} {p[1] - oy:.1f}"


parts = []
for c in outline:
    n = len(c)
    sharp = [turn(c[i - 1], c[i], c[(i + 1) % n]) > CORNER for i in range(n)]
    d = [f"M{f(c[0])}"]
    for i in range(n):
        p0, p1, p2, p3 = c[i - 1], c[i], c[(i + 1) % n], c[(i + 2) % n]
        # Catmull-Rom; en las puntas la manija se anula para no redondearlas.
        k1 = 0 if sharp[i] else 1 / 6
        k2 = 0 if sharp[(i + 1) % n] else 1 / 6
        chord = math.dist(p1, p2)
        h1 = (p1[0] + (p2[0] - p0[0]) * k1, p1[1] + (p2[1] - p0[1]) * k1)
        h2 = (p2[0] - (p3[0] - p1[0]) * k2, p2[1] - (p3[1] - p1[1]) * k2)
        # Las manijas no pueden ser más largas que un tercio del tramo (evita lazos).
        for anchor, handle in ((p1, "h1"), (p2, "h2")):
            h = h1 if handle == "h1" else h2
            reach = math.dist(anchor, h)
            if reach > chord / 3 > 0:
                s = chord / 3 / reach
                h = (anchor[0] + (h[0] - anchor[0]) * s, anchor[1] + (h[1] - anchor[1]) * s)
                if handle == "h1":
                    h1 = h
                else:
                    h2 = h
        d.append(f"C{f(h1)} {f(h2)} {f(p2)}")
    parts.append("".join(d) + "Z")

box = f"0 0 {max(xs) - ox + pad:.0f} {max(ys) - oy + pad:.0f}"
svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">'
    f'<path fill="{COLOR}" fill-rule="evenodd" d="{"".join(parts)}"/></svg>\n'
)
with open("public/rosa.svg", "w", encoding="utf-8", newline="\n") as out:
    out.write(svg)


def area(c):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(c, c[1:] + c[:1]))) / 2


# Solo el borde de afuera (sin los pétalos): es la forma de las tarjetas.
outer = max(range(len(outline)), key=lambda i: area(outline[i]))
shape = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" preserveAspectRatio="none">'
    f'<path fill="{COLOR}" d="{parts[outer]}"/></svg>\n'
)
with open("public/rosa-contorno.svg", "w", encoding="utf-8", newline="\n") as out:
    out.write(shape)
# Solo el borde del contorno: el filo de vidrio del Orbe.
with open("public/rosa-borde.svg", "w", encoding="utf-8", newline="\n") as out:
    out.write(shape.replace(f'fill="{COLOR}"', 'fill="none" stroke="#ffffff" stroke-opacity="0.9" stroke-width="56"'))
# La rosa completa en blanco suave: marca de agua sobre fondos de color.
with open("public/rosa-marca.svg", "w", encoding="utf-8", newline="\n") as out:
    out.write(svg.replace(f'fill="{COLOR}"', 'fill="#ffffff" fill-opacity="0.5"'))
# El contorno muy tenue, para fondos claros donde va texto encima.
with open("public/rosa-sombra.svg", "w", encoding="utf-8", newline="\n") as out:
    out.write(shape.replace(f'fill="{COLOR}"', f'fill="{COLOR}" fill-opacity="0.08"').replace(' preserveAspectRatio="none"', ""))
print(box, "contornos:", len(outline), "puntos:", sum(map(len, outline)), "bytes:", len(svg))
