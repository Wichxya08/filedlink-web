"""Prepare the public Huai Khayeng GEM-15 scene for the FiledLink 3D example."""

import argparse
import json
import math
from pathlib import Path
import struct
import zlib

import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.fill import fillnodata
from rasterio.transform import Affine, from_bounds as raster_transform
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.windows import from_bounds


LON, LAT = 98.55875, 14.63055
SOURCE = "https://storage.googleapis.com/climate-and-sustainability/gem-15/p10_p90/w98s14/"
OUTPUT = Path(__file__).resolve().parents[1] / "dist" / "forest-terrain"
HALF_WORLD = 20037508.342789244
TILE_SIZE = 256
ZOOM = 16
MIN_ZOOM = 14


def read_source(cache):
    if cache and cache.exists():
        with np.load(cache, allow_pickle=False) as saved:
            return {key: saved[key] for key in saved.files}
    data = {}
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                      GDAL_HTTP_CONNECTTIMEOUT="10", GDAL_HTTP_TIMEOUT="30"):
        for name in ("dtm", "dsm"):
            with rasterio.open("/vsicurl/" + SOURCE + name + "/zall/mosaic.tif") as src:
                extent = transform_bounds(4326, src.crs, 98.53, 14.60, 98.59, 14.66)
                window = from_bounds(*extent, src.transform).round_offsets().round_lengths()
                data[name] = src.read(1, window=window, masked=True).astype("float32").filled(np.nan)
                data["affine"] = list(src.window_transform(window))[:6]
                data["epsg"] = src.crs.to_epsg()
    if cache:
        np.savez_compressed(cache, **data)
    return data


def png_rgb(path, pixels):
    height, width, _ = pixels.shape

    def chunk(kind, payload):
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload))

    lines = b"".join(b"\0" + row.tobytes() for row in pixels)
    path.write_bytes(b"\x89PNG\r\n\x1a\n"
                     + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(lines, level=9)) + chunk(b"IEND", b""))


def export_tiles(ground, affine, epsg):
    project = Transformer.from_crs(4326, 3857, always_xy=True)
    x, y = project.transform(LON, LAT)
    step = 2 * HALF_WORLD / (2**ZOOM)
    tx, ty = math.floor((x + HALF_WORLD) / step), math.floor((HALF_WORLD - y) / step)
    # The pitched camera also requests coarser terrain tiles near the horizon.
    for z in range(MIN_ZOOM, ZOOM + 1):
        stride = 2 ** (ZOOM - z)
        for i in range((tx - 1) // stride, (tx + 1) // stride + 1):
            for j in range((ty - 1) // stride, (ty + 1) // stride + 1):
                target = OUTPUT / str(z) / str(i) / f"{j}.png"
                target.parent.mkdir(parents=True, exist_ok=True)
                export_tile(ground, affine, epsg, step * stride, i, j, target)
    west, east = -HALF_WORLD + (tx - 1) * step, -HALF_WORLD + (tx + 2) * step
    south, north = HALF_WORLD - (ty + 2) * step, HALF_WORLD - (ty - 1) * step
    return transform_bounds(3857, 4326, west, south, east, north)


def export_tile(ground, affine, epsg, step, i, j, target):
    west, north = -HALF_WORLD + i * step, HALF_WORLD - j * step
    grid = raster_transform(west, north - step, west + step, north, TILE_SIZE, TILE_SIZE)
    pixels = np.full((TILE_SIZE, TILE_SIZE), np.nan, dtype=np.float32)
    reproject(ground, pixels, src_transform=affine, src_crs=epsg, src_nodata=np.nan,
              dst_transform=grid, dst_crs=3857, dst_nodata=np.nan, resampling=Resampling.bilinear)
    mask = np.isfinite(pixels)
    if mask.mean() < .995:
        raise ValueError(f"Terrain tile {i}/{j} has insufficient source coverage")
    if not mask.all():
        pixels = fillnodata(pixels, mask=mask.astype(np.uint8), max_search_distance=10)
    if not np.isfinite(pixels).all():
        raise ValueError(f"Terrain tile {i}/{j} has an unresolved gap")
    encoded = np.rint((pixels + 10000) * 10).astype(np.uint32)
    rgb = np.stack([encoded >> 16, encoded >> 8 & 255, encoded & 255], axis=-1).astype(np.uint8)
    png_rgb(target, rgb)


def export_grid(data, affine, epsg, tile_bounds):
    x, y = Transformer.from_crs(4326, epsg, always_xy=True).transform(LON, LAT)
    col, row = (~affine) * (x, y)
    col, row = int(col) - 44, int(row) - 44
    size = 88
    left, top = affine * (col, row)
    east, south = affine * (col + size, row + size)

    def decimetres(name):
        pixels = data[name][row:row + size, col:col + size]
        if pixels.shape != (size, size):
            raise ValueError("The forest assessment grid extends beyond the source clip")
        return np.where(np.isfinite(pixels), np.rint(pixels * 10), -32768).astype(int).ravel().tolist()

    grid = {
        "source": "GEM-15 · EGM96",
        "epsg": epsg, "box": transform_bounds(epsg, 4326, left, south, east, top),
        "left": left, "top": top, "width": size, "height": size,
        "groundDm": decimetres("dtm"), "surfaceDm": decimetres("dsm"),
        "tileBounds": tile_bounds, "tileMinZoom": MIN_ZOOM, "tileZoom": ZOOM, "tileSize": TILE_SIZE,
    }
    (OUTPUT / "grid.json").write_text(json.dumps(grid, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path)
    data = read_source(parser.parse_args().cache)
    affine, epsg = Affine(*data["affine"]), int(data["epsg"])
    if (affine.a, affine.e) != (15, -15):
        raise ValueError("Unexpected GEM-15 pixel size")
    export_grid(data, affine, epsg, export_tiles(data["dtm"], affine, epsg))
