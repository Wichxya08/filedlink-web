"""Train FiledLink's land-cover classifier on public Thai satellite imagery."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import math
from pathlib import Path
from urllib.parse import quote

import numpy as np
import pyarrow.parquet as parquet
from pyproj import Transformer
import rasterio
from rasterio.vrt import WarpedVRT
from rasterio.warp import Resampling
from rasterio.windows import Window
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.preprocessing import StandardScaler


ROOT = Path(__file__).resolve().parents[1]
SEED = 1183
INDEX_URL = "https://storage.googleapis.com/alphaearth_foundations/satellite_embedding/v1/annual/aef_index.parquet"
WORLD_COVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
CLASSES = ("tree-cover", "cropland", "built-up", "open-ground", "water")
LABELS = {10: 0, 95: 0, 40: 1, 50: 2, 20: 3, 30: 3, 60: 3, 80: 4}
TRAIN = {
    "ayutthaya": (100.57, 14.35),
    "chonburi": (101.005, 13.36),
    "nakhon-pathom": (100.05, 13.82),
    "chiang-mai": (98.98, 18.77),
    "pak-chong": (101.42, 14.60),
    "chanthaburi": (102.094288, 12.616047),
    "phatthalung": (100.09, 7.62),
    "khon-kaen": (102.809995, 16.490485),
    "ranong": (98.62, 9.94),
    "phetchaburi": (99.96, 13.11),
}
TEST = {
    "kanchanaburi": (99.490264, 14.019979),
    "rayong": (101.296054, 12.696033),
    "chiang-rai": (99.819964, 19.893093),
    "ubon-ratchathani": (104.84, 15.22),
    "surat-thani": (99.33, 9.13),
}
SIZE = 320
YEARS = (2021, 2025)
BOUNDS = (97.0, 5.5, 106.0, 21.0)


def intersects(a, b):
    return a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1]


def index_rows(index_path):
    tiles = parquet.read_table(index_path, filters=[
        ("year", "in", list(YEARS)),
        ("utm_zone", "in", ["47N", "48N"]),
        ("wgs84_west", "<", BOUNDS[2]), ("wgs84_east", ">", BOUNDS[0]),
        ("wgs84_south", "<", BOUNDS[3]), ("wgs84_north", ">", BOUNDS[1]),
    ]).to_pylist()
    normalized = []
    for tile in tiles:
        strings = [value for value in tile.values()
                   if isinstance(value, str) and value.endswith((".tiff", ".tif"))]
        if not strings:
            raise ValueError(f"AlphaEarth object column missing from {list(tile)}")
        filename = strings[0].split("/")[-1]
        normalized.append({
            "year": int(tile["year"]),
            "epsg": int(str(tile["crs"]).rsplit(":", 1)[-1]),
            "box": [tile[f"wgs84_{side}"] for side in ("west", "south", "east", "north")],
            "utm": [tile[f"utm_{side}"] for side in ("west", "south", "east", "north")],
            "name": f"satellite_embedding/v1/annual/{tile['year']}/{tile['utm_zone']}/{filename}",
        })
    return normalized


def alphaearth_url(tile):
    return "https://storage.googleapis.com/alphaearth_foundations/" + quote(tile["name"], safe="/")


def worldcover_url(lon, lat):
    y, x = 3 * math.floor(lat / 3), 3 * math.floor(lon / 3)
    return WORLD_COVER + f"ESA_WorldCover_10m_2021_v200_N{y:02d}E{x:03d}_Map.tif"


def dequantize(values):
    values = values.astype(np.float32) / 127.5
    return values * np.abs(values)


def chip_candidates(index, lon, lat, year, size):
    half = size * 5
    for tile in index:
        if tile["year"] != year:
            continue
        west, south, east, north = tile["box"]
        if not west <= lon <= east or not south <= lat <= north:
            continue
        project = Transformer.from_crs(4326, tile["epsg"], always_xy=True)
        x, y = project.transform(lon, lat)
        w, s, e, n = tile["utm"]
        if w + half <= x <= e - half and s + half <= y <= n - half:
            yield tile, x, y


def read_chip(index, lon, lat, year, size=SIZE):
    candidate = next(chip_candidates(index, lon, lat, year, size), None)
    if candidate is None:
        raise ValueError("Chip crosses an AlphaEarth file boundary")
    tile, x, y = candidate
    url = alphaearth_url(tile)
    with rasterio.open("/vsicurl/" + url) as source:
        row, col = source.index(x, y)
        window = Window(col - size // 2, row - size // 2, size, size)
        raw = source.read(window=window)
        if raw.shape != (64, size, size):
            raise ValueError(f"Unexpected AlphaEarth window shape {raw.shape}")
        return raw, source.window_transform(window), source.crs, url


def sample_site(name, point, index, cache, limit):
    path = cache / f"{name}-v1.npz"
    if path.exists():
        with np.load(path, allow_pickle=False) as data:
            return data["x"], data["y"], str(data["source"].item())
    lon, lat = point
    label_url = worldcover_url(lon, lat)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                      CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif,.tiff",
                      GDAL_HTTP_CONNECTTIMEOUT="12", GDAL_HTTP_TIMEOUT="30",
                      GDAL_HTTP_MAX_RETRY="2"):
        raw, transform, crs, url = read_chip(index, lon, lat, 2021)
        with rasterio.open("/vsicurl/" + label_url) as reference:
            with WarpedVRT(reference, crs=crs, transform=transform, width=SIZE, height=SIZE,
                           resampling=Resampling.nearest, nodata=0) as warped:
                labels = warped.read(1)
    classes = np.full(labels.shape, -1, dtype=np.int8)
    for code, target in LABELS.items():
        classes[labels == code] = target
    classes[raw[0] == -128] = -1
    rng = np.random.default_rng(SEED)
    indices = [rng.choice(found, min(limit, len(found)), replace=False)
               for c in range(len(CLASSES)) if (found := np.flatnonzero(classes == c)).size]
    if not indices:
        raise ValueError("No training pixels with both imagery and labels")
    chosen = np.concatenate(indices)
    x = dequantize(raw.reshape(64, -1)[:, chosen].T)
    y = classes.ravel()[chosen]
    np.savez_compressed(path, x=x, y=y, source=url)
    return x, y, url


def collect(sites, index, cache, limit, workers):
    def load(item):
        name, point = item
        try:
            x, y, source = sample_site(name, point, index, cache, limit)
        except Exception as error:
            raise RuntimeError(f"{name}: {error}") from error
        print(f"{name}: {len(y):,} labeled pixels {np.bincount(y, minlength=len(CLASSES)).tolist()}",
              flush=True)
        return name, x, y, source

    with ThreadPoolExecutor(max_workers=workers) as executor:
        return list(executor.map(load, sites.items()))


def aggregate(sites):
    return np.vstack([x for _, x, _, _ in sites]), np.concatenate([y for _, _, y, _ in sites])


def evaluate(truth, predicted):
    scores = precision_recall_fscore_support(
        truth, predicted, labels=range(len(CLASSES)), zero_division=0
    )
    classes = {
        key: {"precision": float(p), "recall": float(r), "f1": float(f), "samples": int(n)}
        for key, p, r, f, n in zip(CLASSES, *scores)
    }
    present = [score for score in classes.values() if score["samples"]]
    return {
        "samples": len(truth),
        "accuracy": float(accuracy_score(truth, predicted)),
        "balancedAccuracy": float(np.mean([score["recall"] for score in present])),
        "macroF1": float(np.mean([score["f1"] for score in present])),
        "classes": classes,
        "confusionMatrix": confusion_matrix(truth, predicted, labels=range(len(CLASSES))).tolist(),
    }


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--index", type=Path, required=True)
    cli.add_argument("--cache", type=Path, required=True)
    cli.add_argument("--output", type=Path, default=ROOT / "dist" / "obstacle-model.json")
    cli.add_argument("--workers", type=int, default=5)
    args = cli.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    index = index_rows(args.index)
    if not index:
        raise SystemExit("No matching public AlphaEarth tiles in the index")
    print(f"Index: {len(index)} AlphaEarth objects over Thailand and its borders", flush=True)
    train = collect(TRAIN, index, args.cache, 1800, args.workers)
    test = collect(TEST, index, args.cache, 900, args.workers)
    x, y = aggregate(train)
    if set(y) != set(range(len(CLASSES))):
        raise ValueError("A target class has no training examples")
    def fit(predictors):
        scale = StandardScaler().fit(predictors)
        estimator = LogisticRegression(C=5, max_iter=500, class_weight="balanced", random_state=SEED)
        estimator.fit(scale.transform(predictors), y)
        return scale, estimator

    full_scale, full_model = fit(x)
    # Choose bands only from the training fit. Limit the deployed window's bandwidth.
    selected = np.sort(np.argsort(np.linalg.norm(full_model.coef_, axis=0))[-12:])
    scaler, classifier = fit(x[:, selected])
    coefficients = classifier.coef_ / scaler.scale_
    intercept = classifier.intercept_ - coefficients @ scaler.mean_
    full_data, truth = aggregate(test)
    data = full_data[:, selected]
    prediction = np.argmax(data @ coefficients.T + intercept, axis=1)
    if not np.array_equal(prediction, classifier.predict(scaler.transform(data))):
        raise ValueError("Portable model predictions do not match the fitted estimator")
    scores = evaluate(truth, prediction)
    weights_id = hashlib.sha256(
        coefficients.tobytes()+intercept.tobytes()+selected.tobytes()
    ).hexdigest()[:12]
    artifact = {
        "version": f"filedlink-alphaearth-1-{weights_id}",
        "algorithm": "multinomial logistic regression",
        "classes": CLASSES,
        "bands": len(selected),
        "bandIndices": selected.tolist(),
        "coefficients": coefficients.tolist(),
        "intercept": intercept.tolist(),
        "source": {"features": "GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL",
                   "labels": "ESA/WorldCover/v200", "trainingYear": 2021,
                   "inferenceYear": 2025, "cellMetres": 10, "index": INDEX_URL},
        "training": {"samples": len(y), "sites": list(TRAIN),
                     "classCounts": np.bincount(y, minlength=len(CLASSES)).tolist()},
        "validation": {**scores, "basis": "2021 WorldCover reference labels on disjoint geographic chips",
                       "allBandBenchmark": evaluate(truth, full_model.predict(full_scale.transform(full_data))),
                       "sites": {name: evaluate(ys, classifier.predict(scaler.transform(xs[:, selected])))
                                 for name, xs, ys, _ in test}},
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(artifact, separators=(",", ":")) + "\n", encoding="utf-8")
    tile_index = [{key: tile[key] for key in ("epsg", "box", "utm", "name")}
                  for tile in index if tile["year"] == 2025 and intersects(tile["box"], BOUNDS)]
    args.output.with_name("obstacle-tile-index.json").write_text(
        json.dumps(tile_index, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    manifest = {
        "modelSha256": hashlib.sha256(args.output.read_bytes()).hexdigest(),
        "training": [{"site": n, "center": TRAIN[n], "features": url,
                      "labels": worldcover_url(*TRAIN[n])} for n, _, _, url in train],
        "test": [{"site": n, "center": TEST[n], "features": url,
                  "labels": worldcover_url(*TEST[n])} for n, _, _, url in test],
    }
    args.output.with_name("obstacle-training-manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({"train": len(y), "validation": scores, "tiles2025": len(tile_index)},
                     indent=2), flush=True)


if __name__ == "__main__":
    main()
