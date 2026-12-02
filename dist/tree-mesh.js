import {plantDimensions} from './forest-3d-model.js';

// Unit broadleaf and shrub meshes, shared by every instance on both maps.
// Vertices use local east, north and up axes. RGB includes diffuse face shading.
export function plantMesh(shrub=false){
  const vertices=[],tau=Math.PI*2;
  function tri(a,b,c,color,foliage=0){
    const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
    const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const length=Math.hypot(...normal);
    if(length<.000001)return;
    const lit=.76+.25*(normal[0]*-.48+normal[1]*.35+normal[2]*.81)/length;
    for(const p of [a,b,c])vertices.push(...p,...color.map(n=>n*lit),foliage);
  }
  function stem(from,to,r0,r1){
    const ring=(center,r,i)=>[center[0]+r*Math.cos(tau*i/7),center[1]+r*Math.sin(tau*i/7),center[2]];
    for(let i=0;i<7;i++){
      const a=ring(from,r0,i),b=ring(from,r0,i+1),c=ring(to,r1,i+1),d=ring(to,r1,i);
      tri(a,b,c,[.46,.31,.18]);tri(a,c,d,[.46,.31,.18]);
    }
  }
  function crown(x,y,z,rx,ry,rz,twist,color){
    const ring=(j,i)=>{
      const phi=Math.PI*j/5-Math.PI/2,theta=tau*i/9+twist+(j%2)*.17;
      const radius=Math.cos(phi)*(1+.07*Math.sin(3*theta+twist));
      return [x+rx*radius*Math.cos(theta),y+ry*radius*Math.sin(theta),z+rz*Math.sin(phi)];
    };
    for(let j=0;j<5;j++)for(let i=0;i<9;i++){
      const a=ring(j,i),b=ring(j,i+1),c=ring(j+1,i+1),d=ring(j+1,i);
      tri(a,b,c,color,1);tri(a,c,d,color,1);
    }
  }
  if(!shrub){
    stem([0,0,-.06],[.025,0,.47],.105,.063);
    stem([.025,0,.45],[-.055,.04,.78],.07,.018);
  }
  for(let i=0;i<4;i++){
    const a=i*tau/4+.32, x=Math.cos(a)*.49, y=Math.sin(a)*.43;
    const z=(shrub ? .35 : .53)+i*.045;
    if(!shrub)stem([.018,0,.27+i*.023],[x*.95,y*.95,z],.052,.02);
    const leaf=shrub?[.42+i*.025,.54+i*.022,.26]:[.24+i*.025,.43+i*.022,.27+i*.008];
    crown(x,y,z,.52,.55,shrub ? .28 : .22,a,leaf);
  }
  crown(-.06,.025,shrub ? .66 : .77,.66,.63,shrub ? .34 : .23,.6,shrub?[.55,.65,.31]:[.41,.58,.32]);
  return new Float32Array(vertices);
}

const vertexSource=`#version 300 es
precision highp float;
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 color;
layout(location=2) in vec3 position;
layout(location=3) in vec4 shape;
layout(location=4) in float foliage;
uniform mat4 fieldProjection;
uniform float crownFocus;
out vec3 shaded;
void main(){
  float s=sin(shape.z), c=cos(shape.z);
  vec2 xy=mat2(c,s,-s,c)*vertex.xy*shape.y;
  gl_Position=fieldProjection*vec4(position+vec3(xy,vertex.z*shape.x),1.);
  shaded=color*vec3(shape.w, .94+.06*shape.w, 1.06-.06*shape.w);
  shaded=mix(shaded,vec3(.45+color.g*.55,.44+color.g*.75,.12+color.r*.30),foliage*crownFocus);
}`;
const fragmentSource=`#version 300 es
precision mediump float;
in vec3 shaded;
out vec4 pixel;
void main(){pixel=vec4(shaded,1.);}`;

function createProgram(gl){
  const program=gl.createProgram(),shaders=[];
  try{
    for(const [kind,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
      const shader=gl.createShader(kind);
      shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('Tree shader unavailable');
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Tree material unavailable');
    return program;
  }catch(error){gl.deleteProgram(program);throw error;}
  finally{for(const shader of shaders)gl.deleteShader(shader);}
}

function treeLayer(id){
  let map,program,uniform,crownUniform,origin,units,groups=[],plants=[],scale=1,dirty=true;
  const matrix=new Float32Array(16);
  const terrainLoaded=e=>{if(e.sourceId===map.getTerrain()?.source){dirty=true;}};
  function upload(gl){
    dirty=false;
    if(!plants.length){groups.forEach(group=>group.count=0);return;}
    const mercator=window.maplibregl.MercatorCoordinate;
    origin=mercator.fromLngLat([plants[0].lon,plants[0].lat]);
    units=origin.meterInMercatorCoordinateUnits();
    const data=[[],[]];
    for(const p of plants){
      const coordinate=mercator.fromLngLat([p.lon,p.lat]);
      const elevation=map.queryTerrainElevation([p.lon,p.lat]);
      const altitude=Number.isFinite(elevation)&&elevation!==0?elevation:p.ground*scale;
      const {height,radius,angle,tone}=plantDimensions(p);
      data[p.kind==='shrub'?1:0].push((coordinate.x-origin.x)/units,(origin.y-coordinate.y)/units,altitude,
        height,radius,angle,[.86,1,1.16][tone]);
    }
    groups.forEach((group,i)=>{
      gl.bindBuffer(gl.ARRAY_BUFFER,group.instances);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data[i]),gl.DYNAMIC_DRAW);
      group.count=data[i].length/7;
    });
  }
  const layer={
    id,type:'custom',renderingMode:'3d',ready:false,visible:false,highlight:false,
    setPlants(next,exaggeration){
      if(plants!==next||scale!==exaggeration){plants=next;scale=exaggeration;dirty=true;}
    },
    onAdd(view,gl){
      map=view;
      if(typeof gl.drawArraysInstanced!=='function')return;
      try{program=createProgram(gl);}catch{return;}
      uniform=gl.getUniformLocation(program,'fieldProjection');
      crownUniform=gl.getUniformLocation(program,'crownFocus');
      groups=[false,true].map(shrub=>{
        const mesh=plantMesh(shrub),vao=gl.createVertexArray(),geometry=gl.createBuffer(),instances=gl.createBuffer();
        gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,geometry);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
        for(const [location,size,offset] of [[0,3,0],[1,3,12],[4,1,24]]){
          gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,28,offset);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER,instances);
        for(const [location,size,offset] of [[2,3,0],[3,4,12]]){
          gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,28,offset);gl.vertexAttribDivisor(location,1);
        }
        return {vao,geometry,instances,shrub,vertices:mesh.length/7,count:0};
      });
      gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
      map.on('sourcedata',terrainLoaded);dirty=true;layer.ready=true;
    },
    render(gl,input){
      if(!layer.ready||!layer.visible||!plants.length||!map.getTerrain())return;
      if(dirty)upload(gl);
      const m=input.defaultProjectionData.mainMatrix;
      // Translate in double precision before uploading a field-sized local matrix.
      for(let i=0;i<4;i++){
        matrix[i]=m[i]*units;matrix[4+i]=-m[4+i]*units;matrix[8+i]=m[8+i]*units;
        matrix[12+i]=m[i]*origin.x+m[4+i]*origin.y+m[12+i];
      }
      gl.useProgram(program);gl.uniformMatrix4fv(uniform,false,matrix);
      gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.CULL_FACE);
      for(const group of groups)if(group.count){
        gl.uniform1f(crownUniform,layer.highlight&&!group.shrub?1:0);
        gl.bindVertexArray(group.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,group.vertices,group.count);
      }
      gl.bindVertexArray(null);
    },
    onRemove(view,gl){
      view.off('sourcedata',terrainLoaded);
      for(const g of groups){gl.deleteVertexArray(g.vao);gl.deleteBuffer(g.geometry);gl.deleteBuffer(g.instances);}
      if(program)gl.deleteProgram(program);
      layer.ready=false;groups=[];dirty=true;
    },
  };
  return layer;
}

const layers=new WeakMap();
export function showTreeModels(map,id,before,points,visible,exaggeration,highlight=false){
  let layer=layers.get(map);
  if(visible&&(!layer||!map.getLayer(id))){
    layer=treeLayer(id);layers.set(map,layer);map.addLayer(layer,before);
  }
  if(!layer)return false;
  const changed=layer.visible!==visible||layer.highlight!==highlight;
  layer.visible=visible;layer.highlight=highlight;
  if(visible)layer.setPlants(points,exaggeration);
  if(changed)map.triggerRepaint();
  return visible&&layer.ready;
}
