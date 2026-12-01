# FiledLink satellite land-cover model

FiledLink trains a supervised five-class classifier for Thai farm planning. The
input is Google's AlphaEarth Satellite Embedding V1 annual product. Training
reads the public Cloud Storage GeoTIFFs of the same product listed in Google
Earth Engine. It runs locally with scikit-learn and needs no Earth Engine project
or application credentials.

## Train and reproduce

Use Python 3.13 with the following dependencies.

```text
numpy==2.5.4
pyarrow==26.0.1
pyproj==3.8.0
rasterio==1.5.2
scikit-learn==1.9.1
```

Download the official
[AlphaEarth parquet index](https://storage.googleapis.com/alphaearth_foundations/satellite_embedding/v1/annual/aef_index.parquet).
Point the cache at a workspace directory outside the repository.

```sh
python ml/train_obstacles.py --index /path/to/aef_index.parquet --cache /path/to/chips
```

The script reads 2021 AlphaEarth pixels and aligns ESA WorldCover v200 labels on
the same 10 m UTM grid with nearest-neighbor resampling. It excludes masked and
unmapped pixels. Ten geographically separated Thai chips form the training set.
Five different Thai chips form the test set. The training fit with all 64 bands
selects the 12 strongest bands by coefficient norm. The browser model is refit
on those bands to reduce bytes transferred by each map scan. A separate
development split within the training regions compared band counts before
final fitting. The test areas stay out of band selection.

The output `dist/obstacle-model.json` contains the coefficients, intercepts,
selected bands, class counts, confusion matrix, per-class scores, and site
scores. `dist/obstacle-training-manifest.json` records the exact public input
objects, site centers, and model hash. The five test chips measure agreement
with the 2021 WorldCover reference product. Field surveys and later-year ground
truth would be needed to measure real detection accuracy on 2025 imagery.

## Map inference

The map reads the 2025 public AlphaEarth raster windows and runs the trained
model in a browser worker. Classes are tree cover, cropland, built-up area,
open ground/low vegetation, and water. The open-ground group includes
shrubland, grassland, and bare/sparse vegetation. Built-up pixels represent
an area class. Individual roofs, walls, or building uses require finer data.
An uncertain color marks predictions below a 0.55 model score. This score is
uncalibrated. Unavailable imagery remains transparent.

Generate the public 10-rai example from the trained model and actual 2025
imagery with `python ml/export_example.py --index /path/to/aef_index.parquet`.
The browser reuses this small output only for the matching example viewport
and model version.

On point inspection, the map independently reads GEM-15 terrain and surface
elevation. Surface minus ground estimates the height of the surface within the
cell, and nearby ground elevations provide a rough slope. These estimates
support site visits and LoRa field tests.

## Forest 3D example

Run `python ml/export_forest_terrain.py` to reproduce the public Huai Khayeng
elevation clip and terrain tiles. Use `--cache` to save the original analysis
window for another run. The sample grid preserves missing values. The render
tiles interpolate small gaps for visual continuity and do not feed link
analysis. The test uses the satellite surface along the planned link and the
user's mast heights. It evaluates Fresnel clearance without manual mock
obstacles or a vegetation attenuation estimate.

## Sources

- The AlphaEarth Foundations Satellite Embedding dataset is produced by Google
  and Google DeepMind. [Earth Engine catalog](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_SATELLITE_EMBEDDING_V1_ANNUAL) · [Cloud Storage format](https://developers.google.com/earth-engine/guides/aef_on_gcs_readme)
- ESA WorldCover v200, 2021, CC BY 4.0. [Earth Engine catalog and citation](https://developers.google.com/earth-engine/datasets/catalog/ESA_WorldCover_v200)
- GEM-15, produced by Google. [Earth Engine catalog](https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1)
