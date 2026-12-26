#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Генератор фирменной иконки EasyDTO.

Рисует симметричный знак EasyDTO: тёмный скруглённый «тайл» с бирюзовой
рамкой и свечением, строго симметричные фигурные скобки { } вокруг
центрированного документа, небольшую волшебную палочку в правом нижнем
углу документа и две бирюзовые искры. Сохраняет рядом с собой:

  * EasyDTO.png  — мастер-изображение 1024x1024;
  * EasyDTO.ico  — многоразмерная иконка (16, 32, 48, 64, 128, 256).

Иконка используется как ресурс WPF-приложения EasyDTO.Desktop
(иконка .exe и иконка главного окна).

Композиция строится в системе координат 1024x1024 с центром (512, 512):
все элементы рассчитываются от центра, поэтому скобки симметричны, а
документ центрирован.

Зависимость: Pillow.
    python -m pip install pillow
Запуск (из папки Assets):
    python generate_icon.py
"""

from __future__ import annotations

import io
import math
import os
import struct

from PIL import Image, ImageDraw, ImageFilter, ImageFont

# --- Палитра -----------------------------------------------------------------

TEAL = (45, 230, 196, 255)          # основной бирюзовый акцент
TEAL_GLOW = (45, 230, 196, 70)      # мягкое свечение рамки
TILE_TOP = (18, 35, 31, 255)        # верх тёмного тайла (лёгкий сине-зелёный)
TILE_BOTTOM = (7, 15, 13, 255)      # низ тёмного тайла
BORDER = (45, 230, 196, 255)        # рамка тайла
DOC = (240, 245, 244, 255)          # светлый документ
DOC_FOLD = (204, 216, 214, 255)     # загнутый уголок
DOC_LINE = (26, 50, 46, 255)        # строки документа
WAND_HANDLE = (38, 38, 42, 255)     # рукоятка волшебной палочки
WAND_TIP = (238, 242, 241, 255)     # светлый наконечник палочки

BASE = 1024
CENTER = 512
HERE = os.path.dirname(os.path.abspath(__file__))

# --- Геометрия документа (в системе 1024x1024) -------------------------------

DOC_W = 224
DOC_H = 300
DOC_FOLD = 66
DOC_RADIUS = 26

FONT_CANDIDATES = (
    "C:/Windows/Fonts/seguisb.ttf",   # Segoe UI Semibold
    "C:/Windows/Fonts/segoeuib.ttf",  # Segoe UI Bold
    "C:/Windows/Fonts/arialbd.ttf",   # Arial Bold
    "C:/Windows/Fonts/arial.ttf",
)


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def fit_font(glyph: str, target_ink_h: float):
    """Подбирает размер шрифта так, чтобы высота чернил глифа ≈ target_ink_h."""
    probe = load_font(200)
    bbox = probe.getbbox(glyph)
    ratio = (bbox[3] - bbox[1]) / 200.0
    size = max(8, int(round(target_ink_h / ratio)))
    font = load_font(size)
    box = font.getbbox(glyph)
    return font, box[2] - box[0], box[3] - box[1]


def make_gradient(size: int, top, bottom) -> Image.Image:
    strip = Image.new("RGBA", (1, size))
    for y in range(size):
        t = y / (size - 1) if size > 1 else 0.0
        strip.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(4)))
    return strip.resize((size, size))


def draw_star(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float, fill, inner: float = 0.34) -> None:
    points = []
    for i in range(8):
        ang = math.radians(i * 45 - 90)
        r = radius if i % 2 == 0 else radius * inner
        points.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    draw.polygon(points, fill=fill)


def draw_braces(img: Image.Image, k: float, compact: bool) -> None:
    """Симметричные фигурные скобки вокруг документа.

    Обе скобки одинакового размера и расположены на равном расстоянии от
    центра по горизонтали; вертикальный центр совпадает с центром иконки.
    """
    d = ImageDraw.Draw(img)
    target_h = (430 if not compact else 470) * k
    font, glyph_w, _ = fit_font("{", target_h)
    stroke = max(1, int((10 if not compact else 18) * k))
    eff_w = glyph_w + 2 * stroke

    doc_half = ((DOC_W / 2) if not compact else 112) * k
    gap = (64 if not compact else 44) * k

    center = CENTER * k
    cy = CENTER * k
    right_inner = center + doc_half + gap
    left_inner = center - doc_half - gap
    cx_right = right_inner + eff_w / 2
    cx_left = left_inner - eff_w / 2

    for cx, glyph in ((cx_left, "{"), (cx_right, "}")):
        bx0, by0, bx1, by1 = font.getbbox(glyph)
        # getbbox измеряется от левого верхнего угла (anchor "la") — совмещаем.
        pos = (cx - (bx0 + bx1) / 2, cy - (by0 + by1) / 2)
        d.text(pos, glyph, font=font, fill=TEAL, anchor="la",
               stroke_width=stroke, stroke_fill=TEAL)


def draw_document(img: Image.Image, k: float, compact: bool) -> None:
    """Строго центрированный документ с загнутым уголком и тремя строками."""
    w = (DOC_W if not compact else 210) * k
    h = (DOC_H if not compact else 296) * k
    fold = (DOC_FOLD if not compact else 66) * k
    radius = (DOC_RADIUS if not compact else 26) * k

    cx, cy = CENTER * k, CENTER * k
    x0, y0 = cx - w / 2, cy - h / 2
    x1, y1 = cx + w / 2, cy + h / 2

    mask = Image.new("L", img.size, 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=255)
    md.polygon([(x1 - fold, y0 - 2), (x1 + 2, y0 - 2), (x1 + 2, y0 + fold)], fill=0)
    img.paste(DOC, (0, 0), mask)

    d = ImageDraw.Draw(img)
    d.polygon([(x1 - fold, y0), (x1, y0 + fold), (x1 - fold, y0 + fold)], fill=DOC_FOLD)

    # Три одинаковые строки, равномерно распределённые по высоте.
    t = (0.068 if not compact else 0.10) * h
    spacing = 0.9 * t
    block = 3 * t + 2 * spacing
    block_cy = y0 + 0.60 * h
    top = block_cy - block / 2
    lx0 = x0 + 0.20 * w
    lx1 = x1 - 0.20 * w
    for i in range(3):
        yy = top + i * (t + spacing)
        d.rounded_rectangle([lx0, yy, lx1, yy + t], radius=t / 2, fill=DOC_LINE)


def draw_wand(draw: ImageDraw.ImageDraw, k: float, compact: bool) -> None:
    """Небольшая волшебная палочка по диагонали в правом нижнем углу документа."""
    tip = (546 * k, 690 * k)
    body = (584 * k, 658 * k)
    end = (664 * k, 594 * k)
    w = (36 if not compact else 44) * k

    dx, dy = end[0] - body[0], end[1] - body[1]
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    px, py = -uy, ux

    # светлый наконечник
    draw.polygon([
        tip,
        (body[0] + px * w / 2, body[1] + py * w / 2),
        (body[0] - px * w / 2, body[1] - py * w / 2),
    ], fill=WAND_TIP)

    # тёмная рукоятка
    draw.line([body, end], fill=WAND_HANDLE, width=int(w), joint="curve")
    r = w / 2
    for c in (body, end):
        draw.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=WAND_HANDLE)

    if not compact:
        def lerp(t: float):
            return (body[0] + (end[0] - body[0]) * t, body[1] + (end[1] - body[1]) * t)

        a, b = lerp(0.68), lerp(0.86)
        draw.line([a, b], fill=WAND_TIP, width=int(w * 0.88), joint="curve")
        ra = w * 0.44
        for c in (a, b):
            draw.ellipse([c[0] - ra, c[1] - ra, c[0] + ra, c[1] + ra], fill=WAND_TIP)


def render(size: int, compact: bool) -> Image.Image:
    """Возвращает иконку заданного размера.

    compact=True — упрощённая композиция для мелких размеров (16–32 px):
    без свечения и искр, с более толстыми линиями.
    """
    ss = 4 if size <= 64 else 2
    S = size * ss
    k = S / BASE
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    m = 54 * k
    box = [m, m, S - m, S - m]
    radius = 208 * k

    if not compact:
        glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        ImageDraw.Draw(glow).rounded_rectangle(box, radius=radius, outline=TEAL_GLOW, width=max(2, int(22 * k)))
        glow = glow.filter(ImageFilter.GaussianBlur(radius=26 * k))
        img = Image.alpha_composite(img, glow)

    gradient = make_gradient(S, TILE_TOP, TILE_BOTTOM)
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    img = Image.alpha_composite(img, Image.composite(gradient, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))

    d = ImageDraw.Draw(img)
    border_w = max(2, int((30 if compact else 26) * k))
    d.rounded_rectangle(box, radius=radius, outline=BORDER, width=border_w)

    draw_braces(img, k, compact)
    draw_document(img, k, compact)
    draw_wand(ImageDraw.Draw(img), k, compact)

    if not compact:
        spark = ImageDraw.Draw(img)
        # Две бирюзовые искры разного размера рядом с верхней частью палочки,
        # в зазоре между документом и правой скобкой (не пересекают их).
        draw_star(spark, 652 * k, 548 * k, 22 * k, TEAL)
        draw_star(spark, 652 * k, 492 * k, 13 * k, TEAL)

    return img.resize((size, size), Image.LANCZOS)


def write_ico(path: str, images) -> None:
    """Собирает многоразмерный .ico из готовых PNG-изображений."""
    images = sorted(images, key=lambda item: item[0])
    payload = []
    for size, image in images:
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        payload.append((size, buffer.getvalue()))

    count = len(payload)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + count * 16
    entries = bytearray()
    data = bytearray()
    for size, png in payload:
        dim = 0 if size >= 256 else size  # 0 означает 256 в формате ICO
        entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(png), offset)
        offset += len(png)
        data += png

    with open(path, "wb") as handle:
        handle.write(header + bytes(entries) + bytes(data))


def main() -> None:
    master = render(1024, compact=False)
    master.save(os.path.join(HERE, "EasyDTO.png"))

    sizes = (16, 32, 48, 64, 128, 256)
    images = [(size, render(size, compact=size <= 32)) for size in sizes]
    write_ico(os.path.join(HERE, "EasyDTO.ico"), images)

    print("Готово:")
    print("  EasyDTO.png  1024x1024")
    print("  EasyDTO.ico  размеры:", ", ".join(str(s) for s in sizes))


if __name__ == "__main__":
    main()
