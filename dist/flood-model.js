export const FLOOD_URL='https://gistdaportal.gistda.or.th/data/rest/services/FL_Flood/FL_RepeatedFlooding_GISTDA_50k_Y2005_Y2016/MapServer';
export const FLOOD_YEARS=Array.from({length:12},(_,i)=>2005+i);
export const FLOOD_COLORS=['#359bd5','#eeaa35','#ca4264'];
const symbol=hex=>({type:'esriSFS',style:'esriSFSSolid',color:[...hex.slice(1).match(/../g).map(x=>parseInt(x,16)),255],outline:{type:'esriSLS',style:'esriSLSNull',width:0,color:[0,0,0,0]}});
export function floodLayer(year='all'){
 if(year!=='all'&&!FLOOD_YEARS.includes(Number(year)))throw Error('Unsupported flood year');
 const renderer=year==='all'?{type:'classBreaks',field:'flood_freq',minValue:0,classBreakInfos:[3,7,12].map((n,i)=>({classMaxValue:n,label:['1–3','4–7','8–12'][i],symbol:symbol(FLOOD_COLORS[i])}))}:{type:'simple',symbol:symbol(FLOOD_COLORS[0])};
 return [{id:0,source:{type:'mapLayer',mapLayerId:0},definitionExpression:year==='all'?'flood_freq >= 1 AND flood_freq <= 12':`year${Number(year)} = 1`,drawingInfo:{renderer}}];
}
export function floodHistory(features){
 if(!features.length)return null;
 const years=FLOOD_YEARS.filter(y=>features.some(f=>Number(f.attributes?.['year'+y])===1));
 return {years,count:years.length,location:features[0].attributes,overlap:features.length>1};
}
