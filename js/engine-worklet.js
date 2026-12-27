import { EngineDSP } from './engine-dsp.js';

class EngineProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.dsp = new EngineDSP(sampleRate);
    this.port.onmessage = (e) => {
      if (e.data.event) this.dsp.event(e.data.event);
      else this.dsp.setParams(e.data);
    };
  }

  process(inputs, outputs) {
    const out = outputs[0];
    this.dsp.process(out[0], out[1] || out[0]);
    return true;
  }
}

registerProcessor('engine-processor', EngineProcessor);
