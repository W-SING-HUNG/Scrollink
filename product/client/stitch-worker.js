import {compareStrips} from './stitch.js';

self.onmessage = ({data}) => {
  const {a, b, priorTop} = data;
  try { self.postMessage({seam: compareStrips(a, b, priorTop)}); }
  catch { self.postMessage({seam:null}); }
};
