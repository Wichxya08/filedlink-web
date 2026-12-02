// Both maps draw the same evidence, with ground cover below each radio path.
export function addVegetationLayers(map,prefix,source,before){
  map.addLayer({id:prefix+'-cover',type:'fill',source,
    filter:['in',['get','kind'],['literal',['canopy-cover','low-cover']]],
    paint:{'fill-color':['match',['get','kind'],'canopy-cover','#43865c','#b3d56a'],
      'fill-opacity':.27,'fill-antialias':false}},before);
  for(const kind of ['canopy','shrub']){
    map.addLayer({id:prefix+'-'+kind,type:'fill-extrusion',source,filter:['==',['get','kind'],kind],
      paint:{'fill-extrusion-color':['get','color'],'fill-extrusion-height':['get','height'],
        'fill-extrusion-base':['get','base'],'fill-extrusion-opacity':1}},before);
  }
}

export function emphasizeCanopy(map,prefix,enabled){
  const id=prefix+'-canopy';
  if(!map.getLayer(id))return;
  const opacity=enabled ? .47 : .27;
  if(map.getPaintProperty(prefix+'-cover','fill-opacity')===opacity)return;
  map.setPaintProperty(prefix+'-cover','fill-opacity',opacity);
  map.setPaintProperty(id,'fill-extrusion-color',enabled?
    ['case',['==',['get','part'],'crown'],'#b9c950',['get','color']]:['get','color']);
}
