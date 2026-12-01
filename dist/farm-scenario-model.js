export function floodCheck(water,box){return {reached:water>=box,gap:box-water};}
export function powerCheck(hours,backup){return {enough:backup>=hours,remaining:Math.max(0,backup-hours),shortfall:Math.max(0,hours-backup)};}
