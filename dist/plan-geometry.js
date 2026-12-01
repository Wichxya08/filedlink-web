const radians = Math.PI / 180;

export function validateBoundary(boundary) {
  if (!Array.isArray(boundary) || boundary.length < 3 || boundary.length > 100) {
    throw Error('The field boundary needs 3–100 corners.');
  }
  const valid = p => p && Number.isFinite(p.lat) && Math.abs(p.lat) <= 85 &&
    Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
  if (!boundary.every(valid)) throw Error('The field boundary has invalid coordinates.');
  const origin = boundary[0];
  const points = boundary.map(p => ({
    x:(p.lon-origin.lon)*111320*Math.cos(origin.lat*radians),
    y:(p.lat-origin.lat)*111320,
  }));
  const cross = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const onSegment = (a,b,c) => Math.abs(cross(a,b,c)) < 1e-6 &&
    c.x >= Math.min(a.x,b.x)-1e-6 && c.x <= Math.max(a.x,b.x)+1e-6 &&
    c.y >= Math.min(a.y,b.y)-1e-6 && c.y <= Math.max(a.y,b.y)+1e-6;
  for (let i=0;i<points.length;i++) {
    const a=points[i],b=points[(i+1)%points.length];
    if (Math.hypot(b.x-a.x,b.y-a.y) < .01) throw Error('Two field corners overlap. Remove the duplicate corner.');
    for (let j=i+1;j<points.length;j++) {
      if (j===i+1 || i===0 && j===points.length-1) continue;
      const c=points[j],d=points[(j+1)%points.length];
      const crosses = cross(a,b,c)*cross(a,b,d) < 0 && cross(c,d,a)*cross(c,d,b) < 0;
      if (crosses || onSegment(a,b,c) || onSegment(a,b,d) || onSegment(c,d,a) || onSegment(c,d,b)) {
        throw Error('Field edges cross or overlap. Draw one simple boundary.');
      }
    }
  }
  const twiceArea = points.reduce((sum,a,i) => {
    const b=points[(i+1)%points.length];
    return sum+a.x*b.y-b.x*a.y;
  },0);
  if (Math.abs(twiceArea) < 20) throw Error('The field needs at least 10 square metres of area.');
  return boundary;
}
