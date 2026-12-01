import {ll, xy} from './model.js';

export const SPOT_RADIUS = 75;
export const SPOT_ZOOM = 14;
const sourceLayers = ['building', 'landcover', 'landuse', 'barrier'];
const woodyCover = new Set(['wood', 'forest', 'orchard', 'tree', 'tree_row', 'scrub', 'shrub', 'shrubbery']);
const solidBarriers = new Set(['wall', 'retaining_wall', 'city_wall']);
const samples = [];
for (let x = -SPOT_RADIUS; x <= SPOT_RADIUS; x += 15) {
  for (let y = -SPOT_RADIUS; y <= SPOT_RADIUS; y += 15) {
    const radius = Math.hypot(x, y);
    if (radius <= SPOT_RADIUS) samples.push({x, y, weight: 1 - radius / (2 * SPOT_RADIUS)});
  }
}
const sampleWeight = samples.reduce((sum, point) => sum + point.weight, 0);

function mappedCategory(layer, properties) {
  const tags = [properties?.class, properties?.subclass, properties?.barrier, properties?.natural, properties?.landuse];
  if (layer === 'building' || (layer === 'barrier' && tags.some(tag => solidBarriers.has(tag)))) return 'structures';
  if (tags.some(tag => woodyCover.has(tag))) return 'trees';
  return null;
}

function localGeometry(geometry, point) {
  if (!geometry) return [];
  const line = coords => coords.map(([lon, lat]) => xy({lon, lat}, point));
  switch (geometry.type) {
    case 'Polygon': return [{rings: geometry.coordinates.map(line)}];
    case 'MultiPolygon': return geometry.coordinates.map(rings => ({rings: rings.map(line)}));
    case 'LineString': return [{path: line(geometry.coordinates)}];
    case 'MultiLineString': return geometry.coordinates.map(coords => ({path: line(coords)}));
    case 'Point': return [{path: line([geometry.coordinates])}];
    default: return [];
  }
}

function segmentDistance(point, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared))
    : 0;
  return Math.hypot(point.x - (a.x + dx * fraction), point.y - (a.y + dy * fraction));
}

function contains(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function distanceToShape(point, {rings, path}) {
  if (rings && contains(point, rings[0]) && !rings.slice(1).some(ring => contains(point, ring))) return 0;
  let nearest = Infinity;
  for (const points of rings ?? [path]) {
    if (points.length === 1) nearest = Math.min(nearest, segmentDistance(point, points[0], points[0]));
    for (let i = 1; i < points.length; i++) nearest = Math.min(nearest, segmentDistance(point, points[i - 1], points[i]));
  }
  return nearest;
}

function impact(shapes) {
  let nearest = Infinity;
  const nearby = shapes.filter(shape => {
    const points = shape.rings?.[0] ?? shape.path;
    if (!points.length || [1, -1].some(sign =>
      points.every(point => sign * point.x > SPOT_RADIUS) || points.every(point => sign * point.y > SPOT_RADIUS))) return false;
    const meters = distanceToShape({x: 0, y: 0}, shape);
    nearest = Math.min(nearest, meters);
    return meters <= SPOT_RADIUS;
  });
  if (!nearby.length) return {nearest: null, impact: 0};
  // Count each sample once even where mapped tiles or manual footprints overlap.
  const covered = samples.reduce((sum, sample) => sum + (nearby.some(shape => distanceToShape(sample, shape) <= 8) ? sample.weight : 0), 0);
  return {
    nearest: Math.round(nearest),
    impact: Math.min(1, .58 * (1 - nearest / SPOT_RADIUS) + .85 * covered / sampleWeight),
  };
}

export function scoreSpot(point, obstacles, mapFeatures) {
  const groups = {structures: [], trees: []};
  for (const {layer, feature} of mapFeatures) {
    const category = mappedCategory(layer, feature.properties);
    if (category) groups[category].push(...localGeometry(feature.geometry, point));
  }
  for (const obstacle of obstacles) {
    const {x, y} = xy(obstacle, point), half = obstacle.width / 2;
    const ring = [[-half,-half], [half,-half], [half,half], [-half,half], [-half,-half]].map(([dx,dy]) => ({x:x+dx,y:y+dy}));
    groups[obstacle.category === 'trees' ? 'trees' : 'structures'].push({rings: [ring]});
  }
  const structures = impact(groups.structures), trees = impact(groups.trees);
  return {score: Math.round(10 * (10 - 6 * structures.impact - 4 * trees.impact)) / 10, structures, trees};
}

export function mapSpotEvidence(map, point) {
  const style = map.getStyle();
  const vector = style?.layers.find(layer => layer['source-layer'] === 'building' && style.sources[layer.source]?.type === 'vector');
  if (!vector) return {status: 'unavailable'};
  if (map.getZoom() < SPOT_ZOOM) return {status: 'zoom'};
  const canvas = map.getCanvas();
  const bounds = map.getContainer().getBoundingClientRect();
  for (const x of [-SPOT_RADIUS, SPOT_RADIUS]) {
    for (const y of [-SPOT_RADIUS, SPOT_RADIUS]) {
      const corner = ll(x, y, point);
      const pixel = map.project([corner.lon, corner.lat]);
      if (pixel.x < 0 || pixel.y < 0 || pixel.x > (bounds.width || canvas.clientWidth) || pixel.y > (bounds.height || canvas.clientHeight)) {
        return {status: 'zoom'};
      }
    }
  }
  if (!map.isSourceLoaded(vector.source)) return {status: 'loading'};
  const features = sourceLayers.flatMap(layer =>
    map.querySourceFeatures(vector.source, {sourceLayer: layer}).map(feature => ({layer, feature})));
  return {status: 'ready', features};
}
