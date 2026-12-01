"""Export a lightweight, reproducible preview of the public 10-rai example."""

import argparse
from base64 import b64encode
import json
import math
from pathlib import Path

import numpy as np
from pyproj import Transformer
from rasterio import Env

from train_obstacles import ROOT, dequantize, index_rows, read_chip


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--index", type=Path, required=True)
    parser.add_argument("--chip", type=Path)
    args = parser.parse_args()
    model_path = ROOT / "dist" / "obstacle-model.json"
    model = json.loads(model_path.read_text(encoding="utf-8"))
    lon, lat = 98.55875, 14.63055
    year = model["source"]["inferenceYear"]
    if args.chip and args.chip.exists():
        with np.load(args.chip, allow_pickle=False) as cached:
            pixels, transform, epsg = cached["pixels"], cached["transform"], int(cached["epsg"])
            source = str(cached["source"].item())
    else:
        with Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="45"):
            pixels, affine, crs, source = read_chip(index_rows(args.index), lon, lat, year, 128)
        transform, epsg = list(affine)[:6], crs.to_epsg()

    west, south, east, north = lon-.0052, lat-.0052, lon+.0052, lat+.0052
    width = math.ceil((east-west)*111320*math.cos(math.radians(lat))/10)
    height = math.ceil((north-south)*111320/10)
    x, y = np.meshgrid(west+(np.arange(width)+.5)*(east-west)/width,
                       north-(np.arange(height)+.5)*(north-south)/height)
    px, py = Transformer.from_crs(4326, epsg, always_xy=True).transform(x, y)
    a, b, left, d, e, origin_y = transform
    if b or d:
        raise ValueError("Unexpected rotated AlphaEarth grid")
    col, row = np.floor((px-left)/a).astype(int), np.floor((py-origin_y)/e).astype(int)
    if col.min()<0 or row.min()<0 or col.max()>=pixels.shape[2] or row.max()>=pixels.shape[1]:
        raise ValueError("Example viewport extends outside the cached chip")
    raw = pixels[np.array(model["bandIndices"])[:, None, None], row, col]
    observed = raw[0] != -128
    inputs = dequantize(raw[:, observed].T)
    logits = inputs @ np.array(model["coefficients"]).T + np.array(model["intercept"])
    confidence = 1/np.exp(logits - logits.max(axis=1, keepdims=True)).sum(axis=1)
    classes = np.full((height,width),255,dtype=np.uint8)
    scores = np.zeros((height,width),dtype=np.uint8)
    classes[observed] = logits.argmax(axis=1)
    scores[observed] = np.floor(confidence*100+.5).astype(np.uint8)
    sample = {
        "modelVersion": model["version"], "source": source, "year": year,
        "box": [west,south,east,north], "width": width, "height": height,
        "classes": b64encode(classes.tobytes()).decode("ascii"),
        "scores": b64encode(scores.tobytes()).decode("ascii"),
    }
    model_path.with_name("obstacle-example.json").write_text(
        json.dumps(sample,separators=(",",":")) + "\n", encoding="utf-8"
    )
    print(f"Forest example: {int(observed.sum()):,} classified cells at 10 m", flush=True)


if __name__ == "__main__":
    main()
