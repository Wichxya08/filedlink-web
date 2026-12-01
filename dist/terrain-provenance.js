async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
}

export async function terrainProvenance(grids) {
  const entries = await Promise.all(grids.map(async grid => {
    const decode=values=>Float32Array.from(values,value=>value===-32768?NaN:value/10);
    const ground=grid.ground??decode(grid.groundDm);
    const surface=grid.surface??decode(grid.surfaceDm);
    return {
    source:grid.source ?? 'GEM-15',epsg:grid.epsg,box:grid.box,
    left:grid.left,top:grid.top,width:grid.width,height:grid.height,
    ground:await sha256(ground.buffer.slice(ground.byteOffset,ground.byteOffset+ground.byteLength)),
    surface:await sha256(surface.buffer.slice(surface.byteOffset,surface.byteOffset+surface.byteLength)),
  };}));
  return {
    id:await sha256(new TextEncoder().encode(JSON.stringify(entries))),
    dataset:'GEM-15',version:'v1',spacingM:15,verticalDatum:'EGM96',windows:entries,
  };
}
