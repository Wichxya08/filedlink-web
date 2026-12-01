const PROFILES=['sparse','medium','dense'];
const CONDITIONS=['dry','wet','unknown'];
const keyOf=(density,wetness)=>`${density}:${wetness}`;
function stable(value){
  if(Array.isArray(value))return value.map(stable);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
  return value;
}
export function radioCalibrationKey(radio){return JSON.stringify(stable(radio??{}));}

export function validateCanopyRecords(records=[]){
  if(!Array.isArray(records)||records.length>1000)throw Error('Keep no more than 1,000 canopy measurements in one plan.');
  for(const record of records){
    if(!record||typeof record.id!=='string'||!record.id||record.id.length>79||
      !Number.isFinite(record.depthM)||record.depthM<.1||record.depthM>500||
      !Number.isFinite(record.referenceRssi)||record.referenceRssi< -180||record.referenceRssi>0||
      !Number.isFinite(record.canopyRssi)||record.canopyRssi< -180||record.canopyRssi>0||
      !PROFILES.includes(record.density)||!CONDITIONS.includes(record.wetness)||
      typeof record.radioKey!=='string'||record.radioKey.length>2000||
      !Number.isFinite(Date.parse(record.measuredAt))||typeof record.notes!=='string'||record.notes.length>300)
      throw Error('Check canopy depth, paired RSSI values, foliage condition and measurement date.');
  }
  if(new Set(records.map(record=>record.id)).size!==records.length)throw Error('Duplicate canopy measurement IDs.');
  return records;
}

// Fit excess loss per metre through the origin because each observation is a
// paired clear-path reference at the same link and radio configuration.
export function fitCanopyProfiles(records=[]){
  validateCanopyRecords(records);
  const groups=new Map();
  for(const record of records){
    const key=keyOf(record.density,record.wetness);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(record);
  }
  return [...groups.entries()].map(([key,samples])=>{
    const depths=[...new Set(samples.map(sample=>Math.round(sample.depthM*100)/100))];
    const denominator=samples.reduce((sum,sample)=>sum+sample.depthM**2,0);
    const coefficient=denominator? samples.reduce((sum,sample)=>sum+sample.depthM*(sample.referenceRssi-sample.canopyRssi),0)/denominator:null;
    const values=samples.map(sample=>sample.referenceRssi-sample.canopyRssi);
    const mean=values.reduce((sum,value)=>sum+value,0)/values.length;
    const sse=samples.reduce((sum,sample)=>sum+(sample.referenceRssi-sample.canopyRssi-coefficient*sample.depthM)**2,0);
    const sst=values.reduce((sum,value)=>sum+(value-mean)**2,0);
    const valid=samples.length>=3&&depths.length>=2&&Number.isFinite(coefficient)&&coefficient>0;
    return {density:key.split(':')[0],wetness:key.split(':')[1],samples:samples.length,distinctDepths:depths.length,
      dbPerM:valid?coefficient:null,r2:valid&&sst>1e-9?1-sse/sst:null,rmseDb:valid?Math.sqrt(sse/samples.length):null,
      status:valid?'fitted':'needs-more-data'};
  });
}

export function calibratedCanopyLoss(hits=[],records=[],radioKey=null){
  if(!hits.length)return {status:'clear',attenuationDb:0,profiles:[],method:'paired-field-fit-v1'};
  const matching=radioKey?records.filter(record=>record.radioKey===radioKey):[];
  const fits=new Map(fitCanopyProfiles(matching).filter(fit=>fit.status==='fitted').map(fit=>[keyOf(fit.density,fit.wetness),fit]));
  const boundaries=[...new Set(hits.flatMap(hit=>[hit.start,hit.end]))].sort((a,b)=>a-b);
  let attenuationDb=0;
  const used=new Map();
  for(let i=0;i<boundaries.length-1;i++){
    const start=boundaries[i],end=boundaries[i+1];
    if(end-start<1e-10)continue;
    const middle=(start+end)/2,active=hits.filter(hit=>middle>=hit.start&&middle<=hit.end);
    if(!active.length)continue;
    const rates=active.map(hit=>fits.get(keyOf(hit.density,hit.wetness)));
    if(rates.some(rate=>!rate))return {status:'unfitted',attenuationDb:null,profiles:[],method:'paired-field-fit-v1'};
    // An overlapping metre is counted once and assigned the highest fitted rate.
    const rate=rates.reduce((best,current)=>current.dbPerM>best.dbPerM?current:best);
    const depth=(end-start)*(hits[0].pathLengthM??0);
    attenuationDb+=depth*rate.dbPerM;
    used.set(keyOf(rate.density,rate.wetness),rate);
  }
  if(!Number.isFinite(attenuationDb)||attenuationDb===0&&hits.some(hit=>hit.end>hit.start))
    return {status:'unfitted',attenuationDb:null,profiles:[],method:'paired-field-fit-v1'};
  return {status:'calibrated',attenuationDb,profiles:[...used.values()],method:'paired-field-fit-v1',overlap:'counted once; highest fitted rate per overlapping segment'};
}
