// Both maps draw the same evidence, with ground cover below each radio path.
export function addVegetationLayers(map,prefix,source,before){
  map.addLayer({id:prefix+'-cover',type:'fill',source,
    filter:['in',['get','kind'],['literal',['canopy-cover','low-cover']]],
    paint:{'fill-color':['match',['get','kind'],'canopy-cover','#43865c','#b3d56a'],
      'fill-opacity':.48,'fill-antialias':false}},before);
  for(const [kind,color] of [['canopy','#246b46'],['shrub','#98bd5f']]){
    map.addLayer({id:prefix+'-'+kind,type:'fill-extrusion',source,filter:['==',['get','kind'],kind],
      paint:{'fill-extrusion-color':color,'fill-extrusion-height':['get','height'],
        'fill-extrusion-opacity':.9}},before);
  }
}
