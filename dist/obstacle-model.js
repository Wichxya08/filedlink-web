export const COVER_COLORS = [[25,117,75],[182,151,37],[167,59,99],[172,105,56],[32,110,185]];
export const NO_COVER = 255;
export const MIN_MODEL_SCORE = 55;

export const alphaEarthMedia = name =>
  `https://storage.googleapis.com/download/storage/v1/b/alphaearth_foundations/o/${encodeURIComponent(name)}?alt=media`;

export function coverGrid(box) {
  const [w,s,e,n]=box;
  if (![w,s,e,n].every(Number.isFinite)||w>=e||s>=n||w<97||e>106||s<5.5||n>21) return null;
  const width=Math.max(1,Math.ceil((e-w)*111320*Math.cos((n+s)*Math.PI/360)/10));
  const height=Math.max(1,Math.ceil((n-s)*111320/10));
  if (width>230||height>230||width*height>42000) return null;
  return {box,width,height};
}

export function coverCell(grid, {lon,lat}) {
  const [w,s,e,n]=grid.box;
  const col=Math.floor((lon-w)/(e-w)*grid.width);
  const row=Math.floor((n-lat)/(n-s)*grid.height);
  return col>=0&&row>=0&&col<grid.width&&row<grid.height ? row*grid.width+col : -1;
}

export function coverClassifier(model) {
  const {bands,classes,coefficients,intercept}=model;
  if (!Number.isInteger(bands)||bands<1||bands>64||classes.length!==COVER_COLORS.length||
      coefficients.length!==classes.length||coefficients.some(row=>row.length!==bands)||
      intercept.length!==classes.length) throw Error('Incompatible obstacle model');
  const dequantize=Float32Array.from({length:256},(_,i)=>{
    const x=(i-128)/127.5;
    return x*Math.abs(x);
  });
  const logits=new Float64Array(classes.length);
  return (raw,offset=0)=>{
    if (raw[offset]===-128) return [NO_COVER,0];
    let winner=0;
    for (let c=0;c<logits.length;c++){
      const weights=coefficients[c];
      let value=intercept[c];
      for (let band=0;band<bands;band++) value+=weights[band]*dequantize[raw[offset+band]+128];
      logits[c]=value;
      if(value>logits[winner])winner=c;
    }
    let sum=0;
    for(const value of logits)sum+=Math.exp(value-logits[winner]);
    return [winner,Math.round(100/sum)];
  };
}
