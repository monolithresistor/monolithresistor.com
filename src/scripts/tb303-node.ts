import workletUrl from './tb303-worklet.ts?worker&url';
import type { Tb303Message } from './tb303-worklet';
import type { Tb303Note } from './tb303';
import type { Tb303Settings } from '../shared/tb303-settings';

const ready = new WeakSet<BaseAudioContext>();
const loading = new WeakMap<BaseAudioContext, Promise<void>>();

/** One registration per context, shared even when the song changes during loading. */
export async function loadTb303(context: BaseAudioContext) {
  if (!context.audioWorklet || ready.has(context)) return;
  let load = loading.get(context);
  if (!load) {
    load = register(context);
    loading.set(context, load);
  }
  await load;
  loading.delete(context);
}

async function register(context: BaseAudioContext) {
  try {
    await context.audioWorklet.addModule(workletUrl);
    ready.add(context);
  } catch {
    // The original oscillator stays available.
  }
}

/** A continuous voice. Fall back to the original sound if the browser refuses the worklet. */
export function createTb303(context: BaseAudioContext, settings: Tb303Settings & { barCutoff: number }) {
  if (!ready.has(context)) return;
  let node: AudioWorkletNode;
  try {
    node = new AudioWorkletNode(context, 'tb-303', {
      numberOfInputs: 0,
      outputChannelCount: [1],
      parameterData: { ...settings, wave: Number(settings.wave === 'square') },
    });
  } catch {
    return;
  }
  const send = (message: Tb303Message) => node.port.postMessage(message);
  return {
    node,
    param: (name: keyof Tb303Settings | 'barCutoff') => node.parameters.get(name)!,
    add: (note: Tb303Note) => send({ type: 'notes', notes: [note] }),
    stop() {
      send({ type: 'silence' });
      send({ type: 'finish' });
    },
    free() {
      node.disconnect();
      node.port.close();
    },
  };
}
