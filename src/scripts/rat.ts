/**
 * The distortion of the TB-303s, after the ProCo RAT. An amplifier whose gain rises with the
 * frequency plays into two diodes that cut the peaks off, and a filter takes the edge off the top.
 */

/** The diodes: a straight line that ends in a short bend. Eight times their limit fits on the curve. */
const REACH = 8;
const DIODES = new Float32Array(8193).map((_, index) => {
  const x = (index / 4096 - 1) * REACH;
  return x / (1 + Math.abs(x) ** 5) ** 0.2;
});

/** How far below the diodes the sound stays while the knob is at zero */
const PAD = 0.2;
/** The feedback of the amplifier with the knob fully open, in ohms */
const FEEDBACK = 47e3;
/** The two ways from the amplifier to the ground: a resistor in ohms, and where its capacitor lets go */
const LEGS = [
  { resistor: 560, corner: 60 },
  { resistor: 47, corner: 1539 },
];

/**
 * What the parts are set to when the knob is at `amount`, from 0 to 1. A bass line has less of the
 * high overtones that the amplifier lifts, so it fills up later than a lead and is made louder until then.
 */
export function ratSettings(amount: number, bass: boolean) {
  // Measured from lines of both, so that the knob changes the sound and not the loudness
  const decibels =
    20 * Math.exp(-amount / 0.16) - 11 + (bass ? 5.2 * (amount / 0.22) * Math.exp(1 - amount / 0.22) : 0);
  return {
    // The knob has a logarithmic track, so that the light edge has room on it
    feedback: (FEEDBACK * (120 ** amount - 1)) / 119,
    // A real amplifier of this kind also gets slower the more it amplifies
    tone: 18000 * (3800 / 18000) ** amount,
    level: 10 ** (decibels / 20) / PAD,
  };
}

export function createRat(context: BaseAudioContext, bass: boolean) {
  const input = new GainNode(context, { gain: PAD });
  const mixed = new GainNode(context, { gain: 1 / REACH });
  const feedback = new GainNode(context, { gain: 0 });
  // Without feedback only this way is open, and the sound is clean
  input.connect(mixed);
  for (const { resistor, corner } of LEGS) {
    // A capacitor and a resistor: a filter of six decibels per octave, which a biquad cannot be
    const k = Math.tan((Math.PI * corner) / context.sampleRate);
    const leg = new IIRFilterNode(context, {
      feedforward: [1 / (1 + k), -1 / (1 + k)],
      feedback: [1, (k - 1) / (k + 1)],
    });
    input
      .connect(leg)
      .connect(new GainNode(context, { gain: 1 / resistor }))
      .connect(feedback);
  }
  feedback.connect(mixed);
  const diodes = new WaveShaperNode(context, { curve: DIODES, oversample: '4x' });
  const tone = new BiquadFilterNode(context, { type: 'lowpass', Q: -3 });
  const output = new GainNode(context);
  // Cut-off peaks that are not alike above and below the middle would move the middle itself
  const block = new BiquadFilterNode(context, { type: 'highpass', frequency: 10, Q: -3 });
  mixed.connect(diodes).connect(tone).connect(block).connect(output);

  /** What each part is set to when the knob is at `amount`, and the sound is made `after` times louder later */
  function targets(amount: number, after = 1): [AudioParam, number][] {
    const settings = ratSettings(amount, bass);
    return [
      [feedback.gain, settings.feedback],
      [tone.frequency, settings.tone],
      [output.gain, settings.level / after],
    ];
  }

  return { input, output, targets };
}
