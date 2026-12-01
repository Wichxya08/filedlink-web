import {example,ll} from './model.js';

export const hillsideSensors = [
  {id:'node-1',th:'สันเขา',en:'Ridge',offset:[-295,-188],height:2,metrics:['moisture','soil']},
  {id:'node-2',th:'เชิงเขาฝั่งเหนือ',en:'North foothill',offset:[4,228],height:2,metrics:['air','humidity']},
  {id:'node-3',th:'ไหล่เขาฝั่งตะวันออก',en:'East slope',offset:[341,-155],height:2,metrics:['moisture','soil']},
];

export const hillsideMapUrl = './?example=hill&view=3d#planner';
export const hillsideDataUrl = './?example=hill&view=3d#data';

export function hillsidePlot() {
  const origin = {lat:14.63055,lon:98.55875};
  const at = (x,y) => ll(x,y,origin);
  return {
    ...example(),mode:'flat',origin,
    boundary:[at(-400,-300),at(400,-300),at(400,300),at(-400,300)],
    gateway:{id:'gateway',name:'ตัวรับฝั่งทางเข้า',...at(-350,210),height:6},
    nodes:hillsideSensors.map(sensor=>({
      id:sensor.id,name:sensor.th,...at(...sensor.offset),height:sensor.height,
    })),
    obstacles:[],
  };
}

export const hillsideAlternate = origin => ll(-280,40,origin);
