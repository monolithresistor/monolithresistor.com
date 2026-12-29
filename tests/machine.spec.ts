import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const song = JSON.parse(readFileSync('src/data/electrostatic.json', 'utf8')) as { bars: number; bpm: number };
const europa = JSON.parse(readFileSync('src/data/europa.json', 'utf8')) as { bars: number; bpm: number };
const DRUMS = ['bd', 'sd', 'rs', 'ch', 'cp'];

const last = String(song.bars).padStart(3, '0');

test.describe('Player', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('has a drum machine and two synthesizers', async ({ page }) => {
    const machine = page.locator('.machine');
    await expect(machine.getByRole('heading', { name: 'Electrostatic' })).toHaveCount(1);
    const track = machine.getByRole('combobox', { name: 'Track' });
    await expect(track).toHaveText('TrackElectrostatic');
    await expect(track).toHaveAttribute('aria-expanded', 'false');
    await expect(machine.getByRole('listbox')).toBeHidden();

    // The arrow points to the right and turns down when the menu opens
    const turn = () => track.locator('.arrow').evaluate((arrow) => getComputedStyle(arrow).transform);
    expect(await turn()).toBe('none');
    await track.click();
    await expect(track).toHaveAttribute('aria-expanded', 'true');
    await expect(machine.getByRole('option')).toHaveText([
      'Electrostatic',
      'Europa',
      'Trust Me I Am Doctor',
      'Bring Here',
      'Dials',
      'Ocean',
      'Insider',
      'A Luminium',
      'Last Barrel',
      'Random Acid Song',
    ]);
    await expect(machine.getByRole('option', { name: 'Electrostatic' })).toBeFocused();
    await expect.poll(turn).toBe('matrix(0, 1, -1, 0, 0, 0)');

    await page.keyboard.press('Enter');
    await expect(machine.getByRole('listbox')).toBeHidden();
    await expect(track).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(machine.getByRole('listbox')).toBeVisible();

    // A press of the button leaves the focus in the menu, as WebKit would close it and the click
    // open it again. The click closes it.
    const option = machine.getByRole('option', { name: 'Electrostatic' });
    await expect(option).toBeFocused();
    await track.hover();
    await page.mouse.down();
    await expect(option).toBeFocused();
    await page.mouse.up();
    await expect(machine.getByRole('listbox')).toBeHidden();
    await expect(track).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(machine.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(machine.getByRole('listbox')).toBeHidden();
    // Only the machines of the chosen track are shown
    const deck = machine.locator('[data-deck="electrostatic"]');
    await expect(deck).toBeVisible();
    await expect(machine.locator('[data-deck="europa"]')).toBeHidden();
    await expect(deck.locator('.unit')).toHaveCount(3);
    await expect(machine.getByText('MONOLITH PLAYER V1.0')).toBeVisible();
    await expect(machine.getByText(`${song.bpm} BPM`)).toBeVisible();
    // Drums, bass and lead show which of their patterns they play
    await expect(deck.locator('.pattern')).toHaveText([/^PTN \d+\/\d+$/, /^PTN \d+\/\d+$/, /^PTN \d+\/\d+$/]);
    await expect(machine.locator('.box')).toHaveCSS('border-color', 'rgb(0, 255, 65)');
    await expect(deck.locator('.switch[data-drum]')).toHaveCount(DRUMS.length);
    // The drum machine is a TR-909 that can be changed for a TR-808, a TR-606 or a TR-707
    const kits = deck.getByRole('group', { name: 'Kit' }).getByRole('button');
    await expect(kits).toHaveText(['TR-909', 'TR-808', 'TR-606', 'TR-707']);
    await expect(kits.first()).toHaveAttribute('aria-pressed', 'true');
    for (const synth of ['bass', 'lead']) {
      const unit = deck.locator(`[data-synth="${synth}"]`);
      await expect(unit.locator('.switch')).toHaveAttribute('aria-pressed', 'true');
      for (const knob of ['Cutoff', 'Reso', 'Env', 'Drive', 'Delay', 'Decay', 'Accent', 'Tuning']) {
        await expect(unit.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
      }
    }
  });

  test('drum samples load', async ({ request }) => {
    const samples = [
      // Every track has the kits of a TR-909, a TR-808, a TR-606 and a TR-707
      ...DRUMS.flatMap((drum) => [
        `/electrostatic/${drum}.wav`,
        `/electrostatic/tr808/${drum}.wav`,
        `/electrostatic/tr606/${drum}.wav`,
        `/electrostatic/tr707/${drum}.wav`,
      ]),
      ...['bd', 'sd', 'ch', 'sh', 'rs'].flatMap((drum) => [
        `/europa/${drum}.wav`,
        `/europa/tr808/${drum}.wav`,
        `/europa/tr606/${drum}.wav`,
        `/europa/tr707/${drum}.wav`,
      ]),
      // The loop of the sampler
      '/europa/piano.flac',
      // The four kits of the third track, and the loops of its samplers
      ...['bd', 'ch', 'oh', 'rs', 'mt'].flatMap((drum) => [
        `/trustmeiamdoctor/${drum}.wav`,
        `/trustmeiamdoctor/tr808/${drum}.wav`,
        `/trustmeiamdoctor/tr606/${drum}.wav`,
        `/trustmeiamdoctor/tr707/${drum}.wav`,
      ]),
      '/trustmeiamdoctor/piano.flac',
      '/trustmeiamdoctor/vocal.flac',
      ...['bd', 'sd', 'ch', 'oh'].flatMap((drum) => [
        // The TR-707 is the kit that the fourth track starts with
        `/bringhere/${drum}.wav`,
        `/bringhere/tr909/${drum}.wav`,
        `/bringhere/tr808/${drum}.wav`,
        `/bringhere/tr606/${drum}.wav`,
      ]),
      '/bringhere/guitar.flac',
      // The four kits of the fifth track, and the loop of its sampler
      ...['bd', 'sd', 'ch', 'oh', 'mt'].flatMap((drum) => [
        `/dials/${drum}.wav`,
        `/dials/tr909/${drum}.wav`,
        `/dials/tr606/${drum}.wav`,
        `/dials/tr707/${drum}.wav`,
      ]),
      '/dials/modem.flac',
      // The four kits of the sixth track
      ...['bd', 'sd', 'cp', 'ch', 'oh', 'rd'].flatMap((drum) => [
        `/ocean/${drum}.wav`,
        `/ocean/tr808/${drum}.wav`,
        `/ocean/tr606/${drum}.wav`,
        `/ocean/tr707/${drum}.wav`,
      ]),
      // The four kits of the seventh track
      ...['bd', 'sd', 'ch', 'oh', 'cy'].flatMap((drum) => [
        `/insider/${drum}.wav`,
        `/insider/tr909/${drum}.wav`,
        `/insider/tr606/${drum}.wav`,
        `/insider/tr707/${drum}.wav`,
      ]),
      // The four kits of the eighth track
      ...['bd', 'sd', 'ch', 'oh'].flatMap((drum) => [
        `/aluminium/${drum}.wav`,
        `/aluminium/tr808/${drum}.wav`,
        `/aluminium/tr909/${drum}.wav`,
        `/aluminium/tr707/${drum}.wav`,
      ]),
      // The ninth track starts with the TR-707 too. Its shaker, congas and bongos are those of a
      // TR-727, the same in every kit.
      ...['bd', 'sd', 'sh', 'lc', 'hc', 'lb', 'hb'].flatMap((drum) => [
        `/lastbarrel/${drum}.wav`,
        `/lastbarrel/tr909/${drum}.wav`,
        `/lastbarrel/tr808/${drum}.wav`,
        `/lastbarrel/tr606/${drum}.wav`,
      ]),
      // The two loops of its sampler are in one file
      '/lastbarrel/c64.flac',
    ];
    for (const sample of samples) {
      const response = await request.get(sample);
      expect(response.status(), sample).toBe(200);
      expect(response.headers()['content-type'], sample).toMatch(/^audio\//);
    }
  });

  test('plays, follows the song and stops', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    const play = machine.getByRole('button', { name: 'Play Electrostatic' });

    await play.click();
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    // A light runs on the kick, snare, rim, hat, clap, bass and lead
    await expect(machine.locator('.now')).toHaveCount(7);
    // A bar lasts two seconds
    await expect(machine.locator('output')).toHaveText(`002/${last}`, { timeout: 8000 });

    await play.click();
    await expect(machine).not.toHaveAttribute('data-playing');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('display changes between a scope, a level meter and a spectrum', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    const display = machine.locator('.display');
    // The display has room beside the tempo on a wide screen
    await page.setViewportSize({ width: 1920, height: 1080 });
    /** How many dots of the display are not empty */
    const drawn = () =>
      display.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        return data.filter((value, index) => index % 4 === 3 && value > 0).length;
      });

    // The scope is a wave in black on red paper with a grid, in a box of its own
    await expect(display).toHaveAccessibleName('Display: Scope');
    await expect(display).toHaveCSS('border-top-width', '3px');
    await expect(display.locator('canvas')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await drawn()).toBeGreaterThan(0);

    await machine.getByRole('button', { name: 'Play Electrostatic' }).click();
    await expect(machine).toHaveAttribute('data-playing', '');
    for (const name of ['VU meter', 'Spectrum', 'Scope']) {
      await display.click();
      await expect(display).toHaveAccessibleName(`Display: ${name}`);
      await page.waitForTimeout(300);
      expect(await drawn()).toBeGreaterThan(0);
    }

    // The choice is kept for the next visit
    await display.click();
    await page.reload();
    await expect(display).toHaveAccessibleName('Display: VU meter');
    await expect(display.locator('canvas')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(errors).toEqual([]);
  });

  test('switches turn the drums and synthesizers off and on', async ({ page }) => {
    for (const name of ['Kick', 'Snare', 'Rim', 'Hat', 'Clap', 'Bass', 'Lead']) {
      const button = page.locator('.machine').getByRole('button', { name, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('synthesizers switch between a sawtooth and a square wave', async ({ page }) => {
    // As in the recording: the bass is a square wave and the lead a sawtooth wave
    for (const [synth, first, second] of [
      ['bass', 'Square', 'Saw'],
      ['lead', 'Saw', 'Square'],
    ]) {
      const waves = page
        .locator(`[data-deck="electrostatic"] [data-synth="${synth}"]`)
        .getByRole('group', { name: 'Waveform' });
      await expect(waves.getByRole('button', { name: first })).toHaveAttribute('aria-pressed', 'true');
      await expect(waves.getByRole('button', { name: second })).toHaveAttribute('aria-pressed', 'false');
      await waves.getByRole('button', { name: second }).click();
      await expect(waves.getByRole('button', { name: second })).toHaveAttribute('aria-pressed', 'true');
      await expect(waves.getByRole('button', { name: first })).toHaveAttribute('aria-pressed', 'false');
    }
  });

  test('knobs turn with the keyboard and the mouse', async ({ page }) => {
    const knob = page
      .locator('[data-deck="electrostatic"] [data-synth="lead"]')
      .getByRole('slider', { name: 'Cutoff' });
    await expect(knob).toHaveValue('50');

    await knob.focus();
    await page.keyboard.press('ArrowRight');
    await expect(knob).toHaveValue('51');

    const box = (await knob.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 30, { steps: 3 });
    await page.mouse.up();
    await expect(knob).toHaveValue('72');
  });

  test('map of the song jumps to a bar', async ({ page }) => {
    const machine = page.locator('.machine');
    const deck = machine.locator('[data-deck="electrostatic"]');
    // The map is a grid of bars and shows the number of the pattern of each machine from the first bar on
    await expect(deck.locator('.song line').first()).toBeAttached();
    await expect(deck.locator('.song text[x="0%"]')).toHaveText(['1', '1', '1']);
    const map = machine.getByRole('slider', { name: 'Position in the song' });
    const position = machine.locator('output');

    await map.focus();
    await page.keyboard.press('End');
    await expect(position).toHaveText(`${last}/${last}`);
    const before = await deck.locator('.pattern').allTextContents();
    await expect(map).toHaveAttribute('aria-valuenow', String(song.bars));
    await page.keyboard.press('Home');
    await expect(position).toHaveText(`001/${last}`);
    // The first and the last bar have different patterns
    expect(await deck.locator('.pattern').allTextContents()).not.toEqual(before);

    // The mouse only reaches what is on the screen
    await map.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = (await map.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(position).toHaveText(`${String(Math.floor(song.bars / 2) + 1).padStart(3, '0')}/${last}`);
  });

  test('a seek while playing leaves nothing of the last start behind', async ({ page }) => {
    const machine = page.locator('.machine');
    // The nodes of the bitcrusher, which the browser frees only when they end
    const crushers = new Set<string>();
    const devtools = await page.context().newCDPSession(page);
    devtools.on('WebAudio.audioNodeCreated', ({ node }) => {
      if (node.nodeType.startsWith('AudioWorklet')) crushers.add(node.nodeId);
    });
    devtools.on('WebAudio.audioNodeWillBeDestroyed', ({ nodeId }) => crushers.delete(nodeId));
    await devtools.send('WebAudio.enable');
    await page.evaluate(() => {
      const counts = { draws: 0, frames: 0, waves: 0 };
      Object.assign(window, { counts });
      const pen = document.querySelector<HTMLCanvasElement>('.display canvas')!.getContext('2d')!;
      const clear = pen.clearRect.bind(pen);
      pen.clearRect = (...box) => {
        counts.draws += 1;
        clear(...box);
      };
      const make = BaseAudioContext.prototype.createPeriodicWave;
      BaseAudioContext.prototype.createPeriodicWave = function (...parts) {
        counts.waves += 1;
        return make.apply(this, parts);
      };
      const tick = () => {
        counts.frames += 1;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const counts = () =>
      page.evaluate(
        () => (window as unknown as { counts: Record<'draws' | 'frames' | 'waves', number> }).counts
      );

    // This track has bitcrushers, a choir and organs
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Trust Me I Am Doctor' }).click();
    await machine.locator('.play').click();
    await expect(machine).toHaveAttribute('data-playing', '');
    expect(crushers.size).toBeGreaterThan(0);

    const map = machine.getByRole('slider', { name: 'Position in the song' });
    await map.focus();
    for (let press = 0; press < 10; press += 1) {
      await page.keyboard.press(press % 2 ? 'ArrowLeft' : 'ArrowRight');
    }
    await expect(machine).toHaveAttribute('data-playing', '');

    const before = await counts();
    await page.waitForTimeout(500);
    const after = await counts();
    // One drawing for each picture, however many times the song was started
    expect(after.draws - before.draws).toBeLessThanOrEqual(after.frames - before.frames + 2);
    // Every waveform is made once, and not again for each start
    expect(after.waves).toBeLessThan(10);

    await machine.locator('.play').click();
    await expect(async () => {
      await devtools.send('HeapProfiler.collectGarbage');
      expect(crushers.size).toBe(0);
    }).toPass({ timeout: 10_000 });
  });

  test('song is silent while its map is dragged and goes on where it is let go', async ({ page }) => {
    const machine = page.locator('.machine');
    await machine.locator('.play').click();
    await expect(machine).toHaveAttribute('data-playing', '');
    const map = machine.getByRole('slider', { name: 'Position in the song' });
    await map.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = (await map.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 4, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, y, { steps: 5 });
    await expect(machine).not.toHaveAttribute('data-playing');
    const middle = `${String(Math.floor(song.bars / 2) + 1).padStart(3, '0')}/${last}`;
    await expect(machine.locator('output')).toHaveText(middle);
    await page.mouse.up();
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(machine.locator('output')).toHaveText(middle);

    // A song that is stopped stays so
    await machine.locator('.play').click();
    await page.mouse.click(box.x + box.width / 4, y);
    await expect(machine).not.toHaveAttribute('data-playing');
  });

  test('a track that is loading can be stopped or changed, and its samples load once', async ({ page }) => {
    const machine = page.locator('.machine');
    const play = machine.locator('.play');
    const choose = async (name: string) => {
      await machine.getByRole('combobox', { name: 'Track' }).click();
      await machine.getByRole('option', { name, exact: true }).click();
    };
    // The samples wait until the test lets them through
    const asked: string[] = [];
    let open = () => {};
    let gate = Promise.resolve();
    const close = () => (gate = new Promise((resolve) => (open = resolve)));
    await page.route(/\.(wav|flac)$/, async (route) => {
      asked.push(new URL(route.request().url()).pathname);
      await gate;
      await route.continue();
    });

    // The button shows at once that it was pressed, and another press takes it back
    close();
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await expect(machine).toHaveAttribute('data-loading', '');
    await expect(machine).not.toHaveAttribute('data-playing');
    await expect.poll(() => asked.length).toBe(20);
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    await expect(machine).not.toHaveAttribute('data-loading');
    await play.click();

    // Another track plays in place of the one that was loading
    await choose('Europa');
    await expect(machine).toHaveAttribute('data-loading', '');
    open();
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(machine).not.toHaveAttribute('data-loading');
    await expect(machine.locator('[data-deck="europa"] .now')).toHaveCount(10);

    // So does a third one that is chosen before the second has loaded
    close();
    await choose('Dials');
    await choose('Ocean');
    await expect(machine).not.toHaveAttribute('data-playing');
    open();
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    expect(asked).toHaveLength(new Set(asked).size);

    // A track that was stopped while it was loading stays silent
    await play.click();
    close();
    await choose('Insider');
    await play.click();
    await play.click();
    const loaded = page.waitForResponse('**/insider/bd.wav');
    open();
    await loaded;
    await page.waitForTimeout(500);
    await expect(machine).not.toHaveAttribute('data-playing');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
  });

  test('map can be dragged while the track loads', async ({ page }) => {
    const machine = page.locator('.machine');
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    await page.route('**/*.wav', async (route) => {
      await gate;
      await route.continue();
    });
    const map = machine.getByRole('slider', { name: 'Position in the song' });
    await machine.locator('.play').click();
    await expect(machine).toHaveAttribute('data-loading', '');
    await map.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = (await map.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const loaded = page.waitForResponse('**/electrostatic/bd.wav');
    open();
    await loaded;
    await page.waitForTimeout(500);
    // It is silent until the map is let go
    await expect(machine).not.toHaveAttribute('data-playing');
    await page.mouse.up();
    await expect(machine).toHaveAttribute('data-playing', '');
    const middle = `${String(Math.floor(song.bars / 2) + 1).padStart(3, '0')}/${last}`;
    await expect(machine.locator('output')).toHaveText(middle);
  });

  test('tells that the sound did not start until it does', async ({ page }) => {
    const machine = page.locator('.machine');
    const play = machine.locator('.play');
    const message = () =>
      machine.locator('.about').evaluate((about) => getComputedStyle(about, '::after').content);
    await page.setViewportSize({ width: 1366, height: 900 });
    const height = () => machine.locator('.transport').evaluate((row) => row.clientHeight);
    const before = await height();
    await page.route('**/electrostatic/bd.wav', (route) => route.abort());
    await play.click();
    await expect(machine).toHaveAttribute('data-failed', '');
    expect(await height()).toBe(before);
    await expect(machine).not.toHaveAttribute('data-loading');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
    expect(await message()).toContain('Sound did not start');

    // The next press loads the samples again
    await page.unroute('**/electrostatic/bd.wav');
    await play.click();
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(machine).not.toHaveAttribute('data-failed');
    expect(await message()).not.toContain('Sound did not start');
  });

  test('tells that the sound did not start in a browser without Web Audio', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => Reflect.deleteProperty(window, 'AudioContext'));
    await page.reload();
    const machine = page.locator('.machine');
    await machine.locator('.play').click();
    await expect(machine).toHaveAttribute('data-failed', '');
    await expect(machine.locator('.play')).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('shows that the song has stopped when the browser suspends the sound', async ({ page }) => {
    // Keeps the context of the player, so that the test can suspend it as a phone call does
    await page.addInitScript(() => {
      window.AudioContext = class extends AudioContext {
        constructor(options?: AudioContextOptions) {
          super(options);
          Object.assign(window, { sound: this });
        }
      };
    });
    await page.reload();
    const sound = (to: 'suspend' | 'resume') =>
      page.evaluate((name) => (window as unknown as { sound: AudioContext }).sound[name](), to);
    const machine = page.locator('.machine');
    const play = machine.locator('.play');
    const stopped = async () => {
      await expect(machine).not.toHaveAttribute('data-playing');
      await expect(machine).not.toHaveAttribute('data-loading');
      await expect(play).toHaveAttribute('aria-pressed', 'false');
    };
    await play.click();
    await expect(machine).toHaveAttribute('data-playing', '');

    // One press brings the sound back, from the bar that was chosen meanwhile
    await sound('suspend');
    await stopped();
    await machine.getByRole('slider', { name: 'Position in the song' }).focus();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await stopped();
    await play.click();
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await expect(machine.locator('output')).toHaveText(`${last}/${last}`, { timeout: 8000 });

    // The song goes on by itself when the browser gives the sound back, also as another track
    await sound('suspend');
    await stopped();
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Europa' }).click();
    await stopped();
    await sound('resume');
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(machine.locator('[data-deck="europa"] .now')).toHaveCount(10);

    // Or when the page is seen again
    await sound('suspend');
    await stopped();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(machine).toHaveAttribute('data-playing', '');

    // A song that was stopped stays so
    await play.click();
    await sound('suspend');
    await sound('resume');
    await page.waitForTimeout(300);
    await stopped();
  });

  // Around these widths the row of the player or the machines beside each other have the least room
  for (const width of [320, 390, 720, 765, 940, 960, 1120, 1200, 1360, 1366, 1440, 1500, 1650, 1880]) {
    test(`names of the tracks and the buttons of the machines fit at ${width} px`, async ({ page }) => {
      const machine = page.locator('.machine');
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      const name = machine.locator('.chosen .name');
      const letters = () => name.evaluate((element) => getComputedStyle(element).fontSize);
      const atFirst = await letters();
      const wrong = await machine.evaluate((root) => {
        const found: string[] = [];
        const name = root.querySelector('.chosen .name')!;
        const check = (when: string) => {
          if (name.scrollWidth > name.clientWidth) found.push(`${when}: the name is cut`);
          for (const button of root.querySelectorAll('.deck:not([hidden]) :is(.wave, .switch)')) {
            const inner = button.getBoundingClientRect();
            const outer = button.closest('.unit')!.getBoundingClientRect();
            const inside =
              inner.left >= outer.left && inner.right <= outer.right && inner.bottom <= outer.bottom;
            if (!inside || button.scrollWidth > button.clientWidth) {
              found.push(`${when}: ${button.textContent!.trim()}`);
            }
          }
        };
        check('at first');
        for (const mixers of [true, false]) {
          root.toggleAttribute('data-mixers', mixers);
          for (const option of root.querySelectorAll<HTMLElement>('[role="option"]')) {
            option.click();
            check(`${option.textContent!.trim()}${mixers ? ' with mixers' : ''}`);
          }
        }
        root.querySelector<HTMLElement>('[role="option"]')!.click();
        return found;
      });
      expect(wrong).toEqual([]);
      // The first track looks the same when the page opens and when it is chosen
      expect(await letters()).toBe(atFirst);
    });
  }

  test('seven knobs of a drum machine are on one row, and their names do not touch', async ({ page }) => {
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Last Barrel' }).click();
    await machine.getByRole('button', { name: 'Mixer', exact: true }).click();
    const knobs = machine.locator('[data-deck="lastbarrel"] [data-track="drums"] .mix .knob');
    await expect(knobs).toHaveCount(7);
    for (const width of [320, 390, 940, 1360, 1500, 1650, 1880]) {
      await page.setViewportSize({ width, height: 900 });
      const { rows, gap } = await knobs.evaluateAll((all) => {
        const names = all.map((knob) => {
          const range = document.createRange();
          range.selectNodeContents(knob.lastElementChild!);
          return range.getBoundingClientRect();
        });
        return {
          rows: new Set(all.map((knob) => Math.round(knob.getBoundingClientRect().top))).size,
          gap: Math.min(...names.slice(1).map((name, index) => name.left - names[index].right)),
        };
      });
      expect(rows, `rows at ${width} px`).toBe(1);
      expect(gap, `room between the names at ${width} px`).toBeGreaterThan(1);
    }
  });

  test('every sound of the JP-8000 can be chosen with the mouse', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Last Barrel' }).click();
    const fifth = machine.locator('[data-deck="lastbarrel"]').getByRole('button', { name: 'Fifth' });
    await fifth.click({ timeout: 3000 });
    await expect(fifth).toHaveAttribute('aria-pressed', 'true');
  });

  test('master bus has a compressor, a tape and a noise reduction for every track', async ({ page }) => {
    await page.goto('/');
    const master = page.locator('.machine').getByRole('group', { name: 'Master' });
    await expect(master.getByRole('button')).toHaveText(['Comp', 'Tape', 'Dolby']);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    // Switched on before the music and off while it plays
    await master.getByRole('button', { name: 'Tape' }).click();
    await expect(master.getByRole('button', { name: 'Tape' })).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.machine .play').click();
    await expect(page.locator('.machine .play')).toHaveAttribute('aria-pressed', 'true');
    await master.getByRole('button', { name: 'Comp' }).click();
    await master.getByRole('button', { name: 'Tape' }).click();
    await master.getByRole('button', { name: 'Dolby' }).click();
    await expect(master.getByRole('button', { name: 'Dolby' })).toHaveAttribute('aria-pressed', 'true');
    await expect(master.getByRole('button', { name: 'Comp' })).toHaveAttribute('aria-pressed', 'true');
    await expect(master.getByRole('button', { name: 'Tape' })).toHaveAttribute('aria-pressed', 'false');

    // The switches stay as they are when the track changes
    await page.locator('.machine .chosen').click();
    await page.locator('.machine [role="option"][data-song="europa"]').click();
    await expect(master.getByRole('button', { name: 'Comp' })).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  test('the knobs of a TB-303 are in the order of the original, with the effects last', async ({ page }) => {
    const own = ['Tuning', 'Cutoff', 'Reso', 'Env', 'Decay', 'Accent'];
    const panels = page.locator('.machine .knobs.acid');
    const orders = await panels.evaluateAll((all) =>
      all.map((panel) => [...panel.querySelectorAll('.knob')].map((knob) => knob.textContent!.trim()))
    );
    expect(orders.length).toBeGreaterThan(0);
    for (const order of orders) expect(order.slice(0, 6)).toEqual(own);

    const knobs = (deck: string, synth: string) =>
      page.locator(`[data-deck="${deck}"] [data-synth="${synth}"] .knobs .knob`);
    await expect(knobs('electrostatic', 'lead')).toHaveText([...own, 'Drive', 'Delay']);
    await expect(knobs('insider', 'lead')).toHaveText([...own, 'Bit', 'Delay']);
    await expect(knobs('randomacid', 'bass')).toHaveText([...own, 'Sub', 'Bit']);
  });

  test('every machine has a mixer of knobs and a level meter in its panel', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    const deck = machine.locator('[data-deck="electrostatic"]');
    const mixer = (track: string) =>
      deck.locator(`[data-track="${track}"]`).getByRole('group', { name: 'Mixer' });
    const lit = (track: string) =>
      mixer(track)
        .locator('.vu')
        .evaluate((meter) => Number(meter.style.getPropertyValue('--l')));

    // The mixers are hidden until their switch is pressed, and the browser remembers it
    const bass = mixer('bass');
    const show = machine.getByRole('button', { name: 'Mixer', exact: true });
    await expect(show).toHaveAttribute('aria-pressed', 'false');
    await expect(deck.locator('.mix').first()).toBeHidden();
    await expect(bass).toBeHidden();
    await show.click();
    await expect(show).toHaveAttribute('aria-pressed', 'true');
    await expect(bass).toBeVisible();
    await show.click();
    await expect(bass).toBeHidden();
    await show.click();
    await page.reload();
    await expect(show).toHaveAttribute('aria-pressed', 'true');
    await expect(bass).toBeVisible();

    // A synthesizer has six knobs, smaller than those of its sound, and its volume is where the recording has it
    await expect(bass.locator('.knob')).toHaveText(['Vol', 'Comp', 'Bass', 'Mid', 'Hi', 'Pan']);
    for (const [knob, value] of Object.entries({
      Vol: '80',
      Comp: '0',
      Bass: '50',
      Mid: '50',
      Hi: '50',
      Pan: '50',
    })) {
      await expect(bass.getByRole('slider', { name: `Mixer ${knob}` })).toHaveValue(value);
    }
    const size = (dial: ReturnType<typeof bass.locator>) => dial.evaluate((element) => element.clientWidth);
    expect(await size(bass.locator('.dial').first())).toBeLessThan(
      await size(deck.locator('[data-synth="bass"] .knobs .dial').first())
    );
    // The drum machine has only a volume for each of its sounds
    await expect(mixer('drums').locator('.knob')).toHaveText(['Kick', 'Snare', 'Rim', 'Hat', 'Clap']);
    await expect(mixer('drums').getByRole('slider', { name: 'Mixer Kick' })).toHaveValue('80');
    // The knobs are as large in every mixer: six fit, as the drum machine of Ocean has
    await expect(machine.locator('[data-deck="ocean"] [data-track="drums"] .mix .knob')).toHaveCount(6);
    // The name of a knob is on one line, also the longest one
    const lines = (name: ReturnType<typeof bass.locator>) =>
      name.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      });
    await machine.locator('.chosen').click();
    await machine.locator('[role="option"][data-song="ocean"]').click();
    const longest = machine
      .locator('[data-deck="ocean"] [data-track="drums"] .mix .knob > span')
      .filter({ hasText: 'Open Hat' });
    expect(await lines(longest)).toBe(1);
    await machine.locator('.chosen').click();
    await machine.locator('[role="option"][data-song="electrostatic"]').click();
    // The mixer is the bottom of the panel, in black on white
    await expect(bass).toHaveCSS('background-color', 'rgb(242, 242, 238)');
    await expect(bass).toHaveCSS('color', 'rgb(0, 0, 0)');
    const bottom = (of: ReturnType<typeof bass.locator>) =>
      of.evaluate((element) => Math.round(element.getBoundingClientRect().bottom));
    expect(await bottom(bass)).toBe((await bottom(deck.locator('[data-track="bass"]'))) - 3);
    await expect(deck.locator('.vu')).toHaveCount(3);

    // The knobs turn with the keyboard and the mouse, and a double click puts them back
    const volume = bass.getByRole('slider', { name: 'Mixer Vol' });
    await volume.focus();
    await page.keyboard.press('ArrowRight');
    await expect(volume).toHaveValue('81');
    await volume.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = (await volume.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 30, { steps: 3 });
    await page.mouse.up();
    await expect(volume).toHaveValue('60');
    await volume.dblclick({ force: true });
    await expect(volume).toHaveValue('80');

    // The level meters follow the music, and a volume that is all the way down is silent
    await machine.locator('.play').click();
    await expect.poll(() => lit('drums')).toBeGreaterThan(0);
    await expect.poll(() => lit('bass')).toBeGreaterThan(0);
    await volume.focus();
    await page.keyboard.press('Home');
    await expect.poll(() => lit('bass')).toBe(0);
    await page.keyboard.press('End');
    await expect.poll(() => lit('bass')).toBeGreaterThan(0);
    for (const drum of ['Kick', 'Snare', 'Rim', 'Hat', 'Clap']) {
      await mixer('drums')
        .getByRole('slider', { name: `Mixer ${drum}`, exact: true })
        .fill('0');
    }
    await expect.poll(() => lit('drums')).toBe(0);
    // The other knobs turn while it plays
    for (const knob of ['Comp', 'Bass', 'Mid', 'Hi', 'Pan']) {
      await bass.getByRole('slider', { name: `Mixer ${knob}` }).fill('90');
    }
    await expect.poll(() => lit('bass')).toBeGreaterThan(0);

    // The knobs belong to the track
    await machine.locator('.chosen').click();
    await machine.locator('[role="option"][data-song="europa"]').click();
    const other = machine
      .locator('[data-deck="europa"] [data-track="bass"]')
      .getByRole('group', { name: 'Mixer' });
    await expect(other.getByRole('slider', { name: 'Mixer Comp' })).toHaveValue('0');
    expect(errors).toEqual([]);
  });

  test('third track has a choice of drum kits, an organ and a sampler for speech', async ({ page }) => {
    await page.goto('/');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Trust Me I Am Doctor' }).click();
    const deck = machine.locator('[data-deck="trustmeiamdoctor"]');
    await expect(deck).toBeVisible();
    await expect(machine.locator('.tempo')).toHaveText('160 BPM');
    await expect(deck.locator('h3')).toHaveText([
      /Drums/,
      /Synth\s+Bass/,
      /Synth\s+Lead/,
      /Supernova\s+Organ/,
      /Sampler\s+Piano/,
      /Sampler\s+Vocal/,
    ]);

    // The drum machine is a TR-909 that can be changed for a TR-808, a TR-606 or a TR-707
    const kits = deck.locator('[data-track="drums"]').getByRole('group', { name: 'Kit' });
    await expect(kits.getByRole('button')).toHaveText(['TR-909', 'TR-808', 'TR-606', 'TR-707']);
    await expect(kits.getByRole('button', { name: 'TR-909' })).toHaveAttribute('aria-pressed', 'true');
    await expect(
      deck.locator('[data-synth="organ"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['Drawbar', 'House', 'Perc']);
    // The lead and the bass have sounds of their own in this track
    await expect(
      deck.locator('[data-synth="synth"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['Soft', 'Sine', 'Hollow']);
    await expect(
      deck.locator('[data-synth="bass"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['FM', 'Saw', 'Square', 'Reso']);
    // The speech has the filter of a DJ mixer and a bitcrusher
    for (const knob of ['Cutoff', 'Reso', 'Drive', 'Bit', 'Delay']) {
      await expect(
        deck.locator('[data-synth="vocal"]').getByRole('slider', { name: knob, exact: true })
      ).toHaveCount(1);
    }

    await machine.getByRole('button', { name: 'Play Trust Me I Am Doctor' }).click();
    await expect(deck.locator('.now').first()).toBeVisible();
    await kits.getByRole('button', { name: 'TR-808' }).click();
    await expect(kits.getByRole('button', { name: 'TR-808' })).toHaveAttribute('aria-pressed', 'true');
    // The bitcrusher of the sampler turns while it plays
    const bit = deck.locator('[data-synth="vocal"]').getByRole('slider', { name: 'Bit' });
    await expect(bit).toHaveValue('0');
    await bit.focus();
    await page.keyboard.press('End');
    await expect(bit).toHaveValue('100');
    await page.waitForTimeout(600);
    expect(errors).toEqual([]);
  });

  test('fourth track has an arpeggio and a sampler that loops a guitar', async ({ page }) => {
    await page.goto('/');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Bring Here' }).click();
    const deck = machine.locator('[data-deck="bringhere"]');
    await expect(deck).toBeVisible();
    await expect(machine.locator('.tempo')).toHaveText('128 BPM');
    await expect(deck.locator('h3')).toHaveText([
      /Drums/,
      /TB-303\s+Bass/,
      /TB-303\s+Lead/,
      /JP-8000\s+Arp/,
      /Sampler\s+Guitar/,
    ]);
    await expect(
      deck.locator('[data-synth="jp8000"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['Supersaw', 'Pulse', 'Octave']);
    // The drum machine starts as a TR-707, the only one of the tracks that does
    const kits = deck.getByRole('group', { name: 'Kit' }).getByRole('button');
    await expect(kits).toHaveText(['TR-707', 'TR-909', 'TR-808', 'TR-606']);
    await expect(kits.first()).toHaveAttribute('aria-pressed', 'true');
    const arp = deck.locator('[data-synth="jp8000"]');
    for (const knob of ['Cutoff', 'Reso', 'Atk', 'Rel', 'Delay']) {
      await expect(arp.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
    }
    await expect(arp.getByRole('slider', { name: 'Duck' })).toHaveCount(0);
    // The guitar has the filter of a DJ mixer, an envelope, an enhancer and a delay
    const guitar = deck.locator('[data-synth="guitar"]');
    // Its one sound is on, as the sound of every sampler is
    const riff = guitar.getByRole('group', { name: 'Sound' }).getByRole('button');
    await expect(riff).toHaveText(['Riff']);
    await expect(riff).toHaveAttribute('aria-pressed', 'true');
    await expect(guitar.locator('.knobs').getByRole('slider')).toHaveCount(5);
    for (const knob of ['Cutoff', 'Atk', 'Rel', 'Enh', 'Delay']) {
      await expect(guitar.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
    }

    await machine.getByRole('button', { name: 'Play Bring Here' }).click();
    await expect(deck.locator('.now').first()).toBeVisible();
    await deck.locator('[data-synth="jp8000"]').getByRole('button', { name: 'Pulse' }).click();
    await page.waitForTimeout(600);
    expect(errors).toEqual([]);
  });

  test('fifth track starts with the TR-808 and has a sampler for a modem', async ({ page }) => {
    await page.goto('/');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Dials' }).click();
    const deck = machine.locator('[data-deck="dials"]');
    await expect(deck).toBeVisible();
    await expect(machine.locator('.tempo')).toHaveText('156 BPM');
    await expect(deck.locator('h3')).toHaveText([
      /Drums/,
      /Synth\s+Bass/,
      /TB-303\s+Lead/,
      /Supernova\s+Synth/,
      /Sampler\s+Modem/,
    ]);
    // The kit that is on comes first
    const kits = deck.getByRole('group', { name: 'Kit' }).getByRole('button');
    await expect(kits).toHaveText(['TR-808', 'TR-909', 'TR-606', 'TR-707']);
    await expect(kits.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(
      deck.locator('[data-synth="synth"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['Pluck', 'Square', 'Supersaw']);
    await expect(
      deck.locator('[data-synth="modem"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['Modem']);

    await machine.getByRole('button', { name: 'Play Dials' }).click();
    await expect(deck.locator('.now').first()).toBeVisible();
    await kits.last().click();
    await expect(kits.last()).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(600);
    expect(errors).toEqual([]);
  });

  test('sixth track has the sound chip of a Commodore 64 and a synthesizer that plays a piano', async ({
    page,
  }) => {
    await page.goto('/');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Ocean' }).click();
    const deck = machine.locator('[data-deck="ocean"]');
    await expect(deck).toBeVisible();
    await expect(machine.locator('.tempo')).toHaveText('136 BPM');
    await expect(deck.locator('h3')).toHaveText([
      /Drums/,
      /Synth\s+Bass/,
      /TB-303\s+Lead/,
      /Supernova\s+Arp/,
      /Synth\s+Lead/,
      /Synth\s+Piano/,
      /C-64\s+Arp/,
    ]);
    // The switch between the kits is below the drums, as the switch of the sounds of a synthesizer is
    const drums = deck.locator('[data-track="drums"]');
    await expect(drums.locator('.switch[data-drum]')).toHaveText([
      'Kick',
      'Snare',
      'Clap',
      'Hat',
      'Open Hat',
      'Ride',
    ]);
    await expect(drums.locator('.row').last().getByRole('button')).toHaveText([
      'TR-909',
      'TR-808',
      'TR-606',
      'TR-707',
    ]);
    const sounds = (synth: string, group = 'Sound') =>
      deck.locator(`[data-synth="${synth}"]`).getByRole('group', { name: group }).getByRole('button');
    // The sound of the recording is the one that is on
    await expect(sounds('bass')).toHaveText(['Perc', 'FM', 'Saw', 'Square']);
    await expect(sounds('bass').last()).toHaveAttribute('aria-pressed', 'true');
    await expect(sounds('supernova')).toHaveText(['Octave', 'Pluck', 'Supersaw']);
    await expect(sounds('supernova').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(sounds('synth')).toHaveText(['Saw', 'Square', 'Supersaw']);
    await expect(sounds('synth').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(sounds('piano')).toHaveText(['Digital', 'Electric', 'House']);
    await expect(sounds('c64', 'Waveform')).toHaveText(['Pulse', 'Saw', 'Triangle']);
    const chip = deck.locator('[data-synth="c64"]');
    for (const knob of ['Cutoff', 'Reso', 'PW', 'Arp', 'Delay']) {
      await expect(chip.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
    }
    const piano = deck.locator('[data-synth="piano"]');
    for (const knob of ['Bright', 'Decay', 'Rel', 'Chorus', 'Delay']) {
      await expect(piano.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
    }

    // Bar 81 has every machine of the track
    await deck.getByRole('slider', { name: 'Position in the song' }).focus();
    for (let jump = 0; jump < 10; jump += 1) await page.keyboard.press('PageUp');
    await machine.getByRole('button', { name: 'Play Ocean' }).click();
    await expect(deck.locator('.now').first()).toBeVisible();
    for (const synth of ['supernova', 'synth', 'piano']) await sounds(synth).last().click();
    await sounds('c64', 'Waveform').last().click();
    await chip.getByRole('slider', { name: 'PW' }).fill('80');
    await chip.getByRole('slider', { name: 'Arp' }).fill('20');
    await page.waitForTimeout(800);
    expect(errors).toEqual([]);
  });

  test('C-64 of Insider holds its chords until its Arp knob is turned', async ({ page }) => {
    await page.goto('/');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Insider' }).click();
    const deck = machine.locator('[data-deck="insider"]');
    await expect(deck.locator('h3')).toHaveText([
      /Drums/,
      /Synth\s+Bass/,
      /TB-303\s+Lead/,
      /C-64\s+Chords/,
      /JP-8000\s+Lead/,
    ]);
    const chip = deck.locator('[data-synth="c64"]');
    for (const knob of ['Cutoff', 'Reso', 'PW', 'Arp', 'Delay']) {
      await expect(chip.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
    }
    const arp = chip.getByRole('slider', { name: 'Arp' });
    await expect(arp).toHaveValue('0');
    // The TB-303 of this track has a bitcrusher where the others have their drive
    const acid = deck.locator('[data-synth="lead"]');
    await expect(acid.getByRole('slider', { name: 'Bit' })).toHaveCount(1);
    await expect(acid.getByRole('slider', { name: 'Drive' })).toHaveCount(0);

    // Bar 17 has the chords
    await deck.getByRole('slider', { name: 'Position in the song' }).focus();
    for (let jump = 0; jump < 2; jump += 1) await page.keyboard.press('PageUp');
    await machine.getByRole('button', { name: 'Play Insider' }).click();
    await expect(deck.locator('.now').first()).toBeVisible();
    await arp.fill('40');
    await page.waitForTimeout(800);
    expect(errors).toEqual([]);
  });

  test('Last Barrel has the percussion of a TR-727 and a sampler with two loops', async ({ page }) => {
    await page.goto('/');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Last Barrel' }).click();
    await expect(machine.locator('.tempo')).toHaveText('112 BPM');
    const deck = machine.locator('[data-deck="lastbarrel"]');
    await expect(deck.locator('h3')).toHaveText([
      /Drums/,
      /Synth\s+Bass/,
      /TB-303\s+Lead/,
      /JP-8000\s+Arp/,
      /Synth\s+Lead/,
      /Sampler\s+C-64/,
    ]);
    const drums = deck.locator('[data-track="drums"]');
    await expect(drums.locator('.switch[data-drum]')).toHaveText([
      'Kick',
      'Snare',
      'Shaker',
      'Lo Conga',
      'Hi Conga',
      'Lo Bongo',
      'Hi Bongo',
    ]);
    const kits = drums.getByRole('group', { name: 'Kit' }).getByRole('button');
    await expect(kits).toHaveText(['TR-707', 'TR-909', 'TR-808', 'TR-606']);
    await expect(kits.first()).toHaveAttribute('aria-pressed', 'true');
    const sounds = (synth: string) =>
      deck.locator(`[data-synth="${synth}"]`).getByRole('group', { name: 'Sound' }).getByRole('button');
    // The JP-8000 has more sounds here than in the other tracks
    await expect(sounds('jp8000')).toHaveText(['Supersaw', 'Pulse', 'Octave', 'Square', 'Fifth']);
    await expect(sounds('bass')).toHaveText(['Perc', 'FM', 'Saw', 'Square']);
    await expect(sounds('synth')).toHaveText(['Analog', 'Pulse', 'Choir']);
    await expect(sounds('c64')).toHaveText(['Drums']);
    const sampler = deck.locator('[data-synth="c64"]');
    for (const knob of ['Cutoff', 'Reso', 'Drive', 'Bit', 'Delay']) {
      await expect(sampler.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
    }

    // The first bars play the first loop of the sampler
    const play = machine.getByRole('button', { name: 'Play Last Barrel' });
    await play.click();
    await expect(deck.locator('.now').first()).toBeVisible();
    await page.waitForTimeout(500);
    await play.click();
    await expect(machine).not.toHaveAttribute('data-playing');
    // Bar 57 has every machine of the track, and the second loop
    await deck.getByRole('slider', { name: 'Position in the song' }).focus();
    for (let jump = 0; jump < 7; jump += 1) await page.keyboard.press('PageUp');
    await play.click();
    await expect(deck.locator('.now').first()).toBeVisible();
    for (const sound of ['Square', 'Fifth']) {
      await sounds('jp8000').filter({ hasText: sound }).click();
      await page.waitForTimeout(300);
    }
    await kits.last().click();
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test('machines of A Luminium have the knobs of the Waldorf Pulse', async ({ page }) => {
    await page.goto('/');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'A Luminium' }).click();
    const deck = machine.locator('[data-deck="aluminium"]');
    await expect(deck.locator('h3')).toHaveText([/Drums/, /Pulse\s+Bass/, /Pulse\s+Noise/, /Pulse\s+Lead/]);
    for (const id of ['bass', 'noise', 'lead']) {
      const pulse = deck.locator(`[data-synth="${id}"]`);
      // The cutoff knob of the Pulse is red, and its other knobs are silver as everywhere else
      await expect(pulse.locator('.knobs .dial.red')).toHaveCount(1);
      await expect(pulse.locator('.knobs .dial.red').getByRole('slider')).toHaveAccessibleName('Cutoff');
      for (const knob of ['Cutoff', 'Env1', 'Mod', 'Reso', 'Delay']) {
        await expect(pulse.getByRole('slider', { name: knob, exact: true })).toHaveCount(1);
      }
      await expect(pulse.locator('.knobs').getByRole('slider')).toHaveCount(5);
    }
    const noise = deck.locator('[data-synth="noise"]');

    // Bar 33 has the noise
    await deck.getByRole('slider', { name: 'Position in the song' }).focus();
    for (let jump = 0; jump < 4; jump += 1) await page.keyboard.press('PageUp');
    await machine.getByRole('button', { name: 'Play A Luminium' }).click();
    await expect(deck.locator('.now').first()).toBeVisible();
    for (const knob of ['Cutoff', 'Env1', 'Mod', 'Reso', 'Delay']) {
      await noise.getByRole('slider', { name: knob, exact: true }).fill('20');
    }
    await page.waitForTimeout(800);
    expect(errors).toEqual([]);
  });

  test('Random Acid Song is another song each time it starts from its beginning', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Random Acid Song' }).click();
    const deck = machine.locator('[data-deck="randomacid"]');
    // The machines of Electrostatic, with ten patterns each and one more that is silence
    await expect(deck.locator('h3')).toHaveText([/Drums/, /TB-303\s+Bass/, /TB-303\s+Lead/]);
    await expect(deck.locator('.pattern')).toHaveText([/^PTN \d\d\/11$/, /^PTN \d\d\/11$/, /^PTN \d\d\/11$/]);
    // The bass has a sub and a bitcrusher in place of the drive and the delay
    for (const [synth, knobs] of [
      ['bass', ['Tuning', 'Cutoff', 'Reso', 'Env', 'Decay', 'Accent', 'Sub', 'Bit']],
      ['lead', ['Tuning', 'Cutoff', 'Reso', 'Env', 'Decay', 'Accent', 'Drive', 'Delay']],
    ] as const) {
      const sliders = deck.locator(`[data-synth="${synth}"]`).locator('.knobs').getByRole('slider');
      await expect(sliders).toHaveCount(knobs.length);
      for (const [index, knob] of knobs.entries())
        await expect(sliders.nth(index)).toHaveAccessibleName(knob);
    }

    const slider = deck.getByRole('slider', { name: 'Position in the song' });
    /** Length of the song, its map, and what the machines play in bar 17, where all of them play */
    const written = async () => {
      const bars = Number(await slider.getAttribute('aria-valuemax'));
      expect(bars).toBeGreaterThanOrEqual(60);
      expect(bars).toBeLessThanOrEqual(90);
      await slider.focus();
      await page.keyboard.press('Home');
      await page.keyboard.press('PageUp');
      await page.keyboard.press('PageUp');
      await expect(machine.locator('output')).toHaveText(`017/${String(bars).padStart(3, '0')}`);
      // Every machine has a row on the map, and a line for each bar but the first
      await expect(deck.locator('.song svg line')).toHaveCount(bars - 1 + 2);
      const map = await deck.locator('.song svg').innerHTML();
      const cells = await deck
        .locator('.steps i')
        .evaluateAll((all) => all.map((cell) => `${cell.className}${cell.getAttribute('style')}`).join());
      expect(cells).toContain('note');
      expect(cells).toMatch(/--v: ?0\.[1-9]/);
      return { map, cells: cells.replaceAll(' now', '') };
    };
    const before = await written();

    // Started from its beginning, it is another song
    await page.keyboard.press('Home');
    const play = machine.getByRole('button', { name: 'Play Random Acid Song' });
    await play.click();
    await expect(deck.locator('.now').first()).toBeVisible();
    // The new map is drawn as the first one: its numbers are in black where a machine plays
    await expect(deck.locator('.song svg text:not(.silent)').first()).toHaveCSS('fill', 'rgb(0, 0, 0)');
    await play.click();
    const after = await written();
    expect(after.cells).not.toBe(before.cells);
    expect(after.map).not.toBe(before.map);

    // Started from the middle, it stays the same
    await play.click();
    await expect(deck.locator('.now').first()).toBeVisible();
    for (const knob of ['Sub', 'Bit']) await deck.getByRole('slider', { name: knob, exact: true }).fill('80');
    // Its tempo can be changed while it plays, between 100 and 150
    const tempo = machine.getByRole('slider', { name: 'Tempo' });
    await expect(tempo).toHaveAttribute('min', '100');
    await expect(tempo).toHaveAttribute('max', '150');
    await expect(tempo).toHaveValue('120');
    await tempo.fill('150');
    await expect(machine.getByText('150 BPM')).toBeVisible();
    await tempo.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(machine.getByText('149 BPM')).toBeVisible();
    await page.waitForTimeout(500);
    await play.click();
    expect(await written()).toEqual(after);
    // The tempo of a recording stays as it is
    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Electrostatic' }).click();
    await expect(machine.getByText(`${song.bpm} BPM`)).toBeVisible();
    await expect(machine.getByRole('slider', { name: 'Tempo' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('menu changes the track and its machines', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    const deck = machine.locator('[data-deck="europa"]');
    const total = String(europa.bars).padStart(3, '0');

    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Europa' }).click();
    await expect(machine.getByRole('combobox', { name: 'Track' })).toHaveText('TrackEuropa');
    await expect(machine.getByRole('heading', { name: 'Europa' })).toHaveCount(1);
    await expect(machine).toHaveAttribute('data-song', 'europa');
    await expect(machine.locator('[data-deck="electrostatic"]')).toBeHidden();
    await expect(machine.getByText(`${europa.bpm} BPM`)).toBeVisible();
    await expect(machine.locator('output')).toHaveText(`001/${total}`);

    // Drums, bass, two leads, piano and strings
    await expect(deck.locator('h3')).toHaveText([
      /Drums/,
      /Synth\s+Bass/,
      /TB-303\s+Lead/,
      /Supernova\s+Lead/,
      /Sampler\s+Piano/,
      /Alpha Juno\s+Strings/,
    ]);
    await expect(deck.locator('.song text[x="0%"]')).toHaveCount(6);
    // The TB-303 has the choice of a waveform and the synthesizers of a sound, and every instrument has its own knobs
    await expect(deck.getByRole('group', { name: 'Waveform' })).toHaveCount(1);
    const sounds = deck.locator('[data-synth="bass"]').getByRole('group', { name: 'Sound' });
    await expect(sounds.getByRole('button')).toHaveText(['Perc', 'FM', 'Saw']);
    await expect(sounds.getByRole('button', { name: 'Perc' })).toHaveAttribute('aria-pressed', 'true');
    await sounds.getByRole('button', { name: 'FM' }).click();
    await expect(sounds.getByRole('button', { name: 'FM' })).toHaveAttribute('aria-pressed', 'true');
    await expect(sounds.getByRole('button', { name: 'Perc' })).toHaveAttribute('aria-pressed', 'false');
    await expect(
      deck.locator('[data-synth="synth"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['Pluck', 'Square', 'Supersaw']);
    // The sampler has one sound so far
    await expect(
      deck.locator('[data-synth="piano"]').getByRole('group', { name: 'Sound' }).getByRole('button')
    ).toHaveText(['House']);
    const strings = deck.locator('[data-synth="strings"]').getByRole('group', { name: 'Sound' });
    await expect(strings.getByRole('button')).toHaveText(['Analog', 'Pulse', 'Choir']);
    await strings.getByRole('button', { name: 'Choir' }).click();
    await expect(strings.getByRole('button', { name: 'Choir' })).toHaveAttribute('aria-pressed', 'true');
    for (const knob of ['Bright', 'Enh', 'Atk', 'Rel', 'Duck']) {
      await expect(
        deck.locator('[data-synth="strings"]').getByRole('slider', { name: knob, exact: true })
      ).toHaveCount(1);
    }
    // The bass has a sub in place of the drive
    for (const knob of ['Cutoff', 'Reso', 'Env', 'Sub', 'Delay']) {
      await expect(
        deck.locator('[data-synth="bass"]').getByRole('slider', { name: knob, exact: true })
      ).toHaveCount(1);
    }
    for (const knob of ['Bright', 'Enh', 'Chorus', 'Bit', 'Delay']) {
      await expect(
        deck.locator('[data-synth="piano"]').getByRole('slider', { name: knob, exact: true })
      ).toHaveCount(1);
    }
    // The compressor is a knob of the mixer only, in every track
    await expect(page.locator('.machine').getByRole('slider', { name: 'Comp', exact: true })).toHaveCount(0);

    // The strings play a chord in the second bar: one line for each note
    await deck.getByRole('slider', { name: 'Position in the song' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(machine.locator('output')).toHaveText(`002/${total}`);
    await expect(deck.locator('[data-row="strings"] i').first().locator('b')).toHaveCount(4);

    // It plays, and the track can be changed while it does
    const play = machine.getByRole('button', { name: 'Play Europa' });
    await play.click();
    await expect(machine).toHaveAttribute('data-playing', '');
    // A light runs on the four drums and the five instruments
    await expect(deck.locator('.now')).toHaveCount(10);
    await expect(machine.locator('output')).toHaveText(`003/${total}`, { timeout: 8000 });

    await machine.getByRole('combobox', { name: 'Track' }).click();
    await machine.getByRole('option', { name: 'Electrostatic' }).click();
    await expect(deck).toBeHidden();
    await expect(machine.locator('output')).toHaveText(`001/${last}`);
    await expect(machine).toHaveAttribute('data-playing', '');
    await expect(machine.locator('[data-deck="electrostatic"] .now')).toHaveCount(7);

    await machine.getByRole('button', { name: 'Play Electrostatic' }).click();
    await expect(machine).not.toHaveAttribute('data-playing');
    expect(errors).toEqual([]);
  });
});
