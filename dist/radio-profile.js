export const DR124_PROFILE = 'pusr-dr124-12';
export const RADIO_NUMBERS = ['freq','tx','sensitivity','txGain','rxGain','loss','fade'];
export const DR124_DATASHEET = 'https://www.pusr.com/uploads/20251209/67355dfcf062115ade544a8ce370989e.pdf';

export function dr124Radio() {
  return {
    profile:DR124_PROFILE,profileVersion:1,modulation:'lora',rate:1,fec:2,
    freq:2400,tx:12,sensitivity:-140,txGain:0,rxGain:0,loss:2,fade:15,
    txToleranceDb:1,sensitivitySource:'datasheet',sensitivityEvidence:'',
    firmware:'',
  };
}

export function radioStatus(radio) {
  if (!radio || !Number.isFinite(radio.freq) || !Number.isFinite(radio.tx)) return 'configuration';
  if (radio.profile === DR124_PROFILE) {
    if (radio.freq < 2400 || radio.freq > 2500 || radio.tx !== 12 ||
        !['lora','flrc'].includes(radio.modulation) ||
        !Number.isInteger(radio.rate) || radio.rate < 1 ||
        radio.rate > (radio.modulation === 'lora' ? 8 : 6) ||
        ![1,2,3].includes(radio.fec)) return 'configuration';
    const reference = radio.sensitivitySource === 'datasheet' && radio.modulation === 'lora' && radio.rate === 1 && radio.fec === 2;
    if (reference) return radio.sensitivity === -140 ? 'ready' : 'sensitivity';
    if (radio.sensitivitySource !== 'documented' || !radio.sensitivityEvidence?.trim()) return 'sensitivity';
  }
  return Number.isFinite(radio.sensitivity) && radio.sensitivity >= -160 && radio.sensitivity <= -40
    ? 'ready' : 'sensitivity';
}

export function changeRadioMode(radio, changes) {
  const next = {...radio,...changes};
  if (next.profile !== DR124_PROFILE) return next;
  next.tx = 12;
  next.txToleranceDb = 1;
  if (next.rate > (next.modulation === 'lora' ? 8 : 6)) next.rate = 1;
  if (changes.modulation !== undefined || changes.rate !== undefined || changes.fec !== undefined) {
    next.sensitivitySource = 'datasheet';
    next.sensitivityEvidence = '';
    next.sensitivity = next.modulation === 'lora' && next.rate === 1 && next.fec === 2 ? -140 : null;
  }
  return next;
}
