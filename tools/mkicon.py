#!/usr/bin/env python3
"""Render icon-192.png and icon-512.png (the diamond mark) with no image libraries."""
import struct, zlib

BG, RING, CORE = (0x1E, 0x1E, 0x1E), (0x8B, 0x7C, 0xF6), (0xA9, 0x9F, 0xF9)


def px(x, y):  # x, y in 0..1
    d = abs(x - .5) + abs(y - .5)
    if .29 <= d <= .36 + .07 * 0 and d >= .29:
        return RING
    if d < .16:
        return CORE
    return BG


def png(size, path, ss=3):
    rows = []
    for j in range(size):
        row = bytearray([0])
        for i in range(size):
            acc = [0, 0, 0]
            for a in range(ss):
                for b in range(ss):
                    c = px((i + (a + .5) / ss) / size, (j + (b + .5) / ss) / size)
                    acc = [acc[k] + c[k] for k in range(3)]
            row += bytes(v // (ss * ss) for v in acc)
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", raw) + chunk(b"IEND", b""))


png(192, "icon-192.png")
png(512, "icon-512.png")
