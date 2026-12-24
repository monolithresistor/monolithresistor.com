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
      'Random Acid Song',
    ]);
    await expect(machine.getByRole('option', { name: 'Electrostatic' })).toBeFocused();
    await expect.poll(turn).toBe('matrix(0, 1, -1, 0, 0, 0)');

    await page.keyboard.press('Enter');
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
    // The drum machine is a TR-909 that can be changed for a TR-808 or a TR-606
    const kits = deck.getByRole('group', { name: 'Kit' }).getByRole('button');
    await expect(kits).toHaveText(['TR-909', 'TR-808', 'TR-606']);
    await expect(kits.first()).toHaveAttribute('aria-pressed', 'true');
    for (const synth of ['bass', 'lead']) {
      const unit = deck.locator(`[data-synth="${synth}"]`);
      await expect(unit.locator('.switch')).toHaveAttribute('aria-pressed', 'true');
      for (const knob of ['Cutoff', 'Reso', 'Env', 'Drive', 'Delay']) {
        await expect(unit.getByRole('slider', { name: knob })).toHaveCount(1);
      }
    }
  });

  test('drum samples load', async ({ request }) => {
    const samples = [
      // Every track has the kits of a TR-909, a TR-808 and a TR-606
      ...DRUMS.flatMap((drum) => [
        `/electrostatic/${drum}.wav`,
        `/electrostatic/tr808/${drum}.wav`,
        `/electrostatic/tr606/${drum}.wav`,
      ]),
      ...['bd', 'sd', 'ch', 'sh', 'rs'].flatMap((drum) => [
        `/europa/${drum}.wav`,
        `/europa/tr808/${drum}.wav`,
        `/europa/tr606/${drum}.wav`,
      ]),
      // The loop of the sampler
      '/europa/piano.flac',
      // The three kits of the third track, and the loops of its samplers
      ...['bd', 'ch', 'oh', 'rs', 'mt'].flatMap((drum) => [
        `/trustmeiamdoctor/${drum}.wav`,
        `/trustmeiamdoctor/tr808/${drum}.wav`,
        `/trustmeiamdoctor/tr606/${drum}.wav`,
      ]),
      '/trustmeiamdoctor/piano.flac',
      '/trustmeiamdoctor/vocal.flac',
      ...['bd', 'sd', 'ch', 'oh'].flatMap((drum) => [
        `/bringhere/${drum}.wav`,
        `/bringhere/tr808/${drum}.wav`,
        `/bringhere/tr606/${drum}.wav`,
      ]),
      '/bringhere/guitar.flac',
      // The three kits of the fifth track, and the loop of its sampler
      ...['bd', 'sd', 'ch', 'oh', 'mt'].flatMap((drum) => [
        `/dials/${drum}.wav`,
        `/dials/tr909/${drum}.wav`,
        `/dials/tr606/${drum}.wav`,
      ]),
      '/dials/modem.flac',
      // The three kits of the sixth track
      ...['bd', 'sd', 'cp', 'ch', 'oh', 'rd'].flatMap((drum) => [
        `/ocean/${drum}.wav`,
        `/ocean/tr808/${drum}.wav`,
        `/ocean/tr606/${drum}.wav`,
      ]),
      // The three kits of the seventh track
      ...['bd', 'sd', 'ch', 'oh', 'cy'].flatMap((drum) => [
        `/insider/${drum}.wav`,
        `/insider/tr909/${drum}.wav`,
        `/insider/tr606/${drum}.wav`,
      ]),
      // The three kits of the eighth track
      ...['bd', 'sd', 'ch', 'oh'].flatMap((drum) => [
        `/aluminium/${drum}.wav`,
        `/aluminium/tr808/${drum}.wav`,
        `/aluminium/tr909/${drum}.wav`,
      ]),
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

    // The mouse only reaches what is on the screen, and a preview of Netlify has its toolbar at the bottom of it
    await map.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = (await map.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(position).toHaveText(`${String(Math.floor(song.bars / 2) + 1).padStart(3, '0')}/${last}`);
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

  test('mixer has a fader, a level meter, a mute and a solo for each machine', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const machine = page.locator('.machine');
    const mixer = machine.locator('[data-deck="electrostatic"]').getByRole('group', { name: 'Mixer' });
    await expect(mixer.locator('.scribble')).toHaveText([
      'Drums',
      /^Bass\s*TB-303$/,
      /^Lead\s*TB-303$/,
      'Master',
    ]);
    const channel = (name: string) => mixer.getByRole('group', { name, exact: true });
    const lit = (name: string) =>
      channel(name)
        .locator('.meter')
        .first()
        .evaluate((meter) => Number(meter.style.getPropertyValue('--l')));

    // The fader moves with the keyboard and the mouse, and a double click puts it back
    const fader = channel('Drums').getByRole('slider', { name: 'Level' });
    await expect(fader).toHaveValue('80');
    await fader.focus();
    await page.keyboard.press('ArrowDown');
    await expect(fader).toHaveValue('79');
    await mixer.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = (await fader.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height, { steps: 3 });
    await page.mouse.up();
    await expect(fader).toHaveValue('29');
    await fader.dblclick({ force: true });
    await expect(fader).toHaveValue('80');

    // The level meters follow the music
    await machine.locator('.play').click();
    await expect.poll(() => lit('Drums')).toBeGreaterThan(0);
    await expect.poll(() => lit('Master fader')).toBeGreaterThan(0);

    // A muted channel is silent, and so is every other channel while one is soloed
    const mute = channel('Drums').getByRole('button', { name: 'Mute' });
    await mute.click();
    await expect(mute).toHaveAttribute('aria-pressed', 'true');
    await expect(channel('Drums')).toHaveAttribute('data-silent', '');
    await expect.poll(() => lit('Drums')).toBe(0);
    await mute.click();
    await expect(channel('Drums')).not.toHaveAttribute('data-silent');
    await expect.poll(() => lit('Drums')).toBeGreaterThan(0);
    await channel('TB-303 Bass').getByRole('button', { name: 'Solo' }).click();
    await expect(channel('Drums')).toHaveAttribute('data-silent', '');
    await expect(channel('TB-303 Bass')).not.toHaveAttribute('data-silent');
    await expect.poll(() => lit('Drums')).toBe(0);
    await channel('TB-303 Bass').getByRole('button', { name: 'Solo' }).click();

    // A fader that is all the way down is silent
    await fader.focus();
    await page.keyboard.press('Home');
    await expect.poll(() => lit('Drums')).toBe(0);

    // The master fader stays where it is when the track changes, and the others belong to the track
    const master = channel('Master fader').getByRole('slider', { name: 'Level' });
    await master.focus();
    await page.keyboard.press('ArrowDown');
    await machine.locator('.chosen').click();
    await machine.locator('[role="option"][data-song="europa"]').click();
    const other = machine.locator('[data-deck="europa"]').getByRole('group', { name: 'Mixer' });
    await expect(other.locator('.channel')).toHaveCount(7);
    await expect(
      other.getByRole('group', { name: 'Master fader' }).getByRole('slider', { name: 'Level' })
    ).toHaveValue('79');
    await expect(
      other.getByRole('group', { name: 'Drums', exact: true }).getByRole('slider', { name: 'Level' })
    ).toHaveValue('80');
    expect(errors).toEqual([]);
  });

  // Only until one of the mixers is chosen
  test('mixer can be tried as a console, as a desk and in the machines', async ({ page }) => {
    const machine = page.locator('.machine');
    const deck = machine.locator('[data-deck="electrostatic"]');
    const tries = machine.getByRole('group', { name: 'Mixer to try' });
    await expect(tries.getByRole('link')).toHaveText(['A Console', 'B Desk', 'C Inline']);
    await expect(tries.getByRole('link', { name: 'A Console' })).toHaveAttribute('aria-current', 'true');
    await expect(deck.locator('.mixer')).toBeVisible();
    await expect(deck.locator('.mixer').getByRole('slider', { name: 'Pan' })).toHaveCount(0);
    await expect(deck.locator('.inline')).toHaveCount(3);
    await expect(deck.locator('.inline').first()).toBeHidden();

    // The desk has an equalizer and a pan on every channel as well
    await tries.getByRole('link', { name: 'B Desk' }).click();
    await expect(machine).toHaveAttribute('data-mixer', 'desk');
    const drums = deck.locator('.mixer').getByRole('group', { name: 'Drums', exact: true });
    for (const knob of ['High', 'Mid', 'Low', 'Pan']) {
      await expect(drums.getByRole('slider', { name: knob })).toHaveValue('50');
    }
    await drums.getByRole('slider', { name: 'Pan' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(drums.getByRole('slider', { name: 'Pan' })).toHaveValue('51');
    await expect(drums.getByRole('slider', { name: 'Level' })).toHaveValue('80');

    // The third one has no mixer of its own: every machine has a fader in its panel
    await tries.getByRole('link', { name: 'C Inline' }).click();
    await expect(machine).toHaveAttribute('data-mixer', 'inline');
    await expect(deck.locator('.mixer')).toBeHidden();
    const level = deck.locator('[data-synth="bass"]').getByRole('slider', { name: 'Level' });
    await expect(level).toHaveValue('80');
    await level.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(level).toHaveValue('79');
    await machine.locator('.play').click();
    await expect
      .poll(() =>
        deck
          .locator('[data-track="drums"] .inline .meter')
          .evaluate((meter) => Number(meter.style.getPropertyValue('--l')))
      )
      .toBeGreaterThan(0);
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

    // The drum machine is a TR-909 that can be changed for a TR-808 or a TR-606
    const kits = deck.locator('[data-track="drums"]').getByRole('group', { name: 'Kit' });
    await expect(kits.getByRole('button')).toHaveText(['TR-909', 'TR-808', 'TR-606']);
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
    for (const knob of ['Cutoff', 'Reso', 'Comp', 'Bit', 'Delay']) {
      await expect(deck.locator('[data-synth="vocal"]').getByRole('slider', { name: knob })).toHaveCount(1);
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
    const arp = deck.locator('[data-synth="jp8000"]');
    for (const knob of ['Cutoff', 'Reso', 'Atk', 'Rel', 'Delay']) {
      await expect(arp.getByRole('slider', { name: knob })).toHaveCount(1);
    }
    await expect(arp.getByRole('slider', { name: 'Duck' })).toHaveCount(0);
    // The guitar has the filter of a DJ mixer, an envelope, a compressor and an enhancer
    const guitar = deck.locator('[data-synth="guitar"]');
    await expect(guitar.getByRole('slider')).toHaveCount(5);
    for (const knob of ['Cutoff', 'Atk', 'Rel', 'Comp', 'Enh']) {
      await expect(guitar.getByRole('slider', { name: knob })).toHaveCount(1);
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
    // The kit of the recording comes first and is the one that is on
    const kits = deck.getByRole('group', { name: 'Kit' }).getByRole('button');
    await expect(kits).toHaveText(['TR-808', 'TR-909', 'TR-606']);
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
    await expect(drums.locator('.row').last().getByRole('button')).toHaveText(['TR-909', 'TR-808', 'TR-606']);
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
      await expect(chip.getByRole('slider', { name: knob })).toHaveCount(1);
    }
    const piano = deck.locator('[data-synth="piano"]');
    for (const knob of ['Bright', 'Decay', 'Rel', 'Chorus', 'Delay']) {
      await expect(piano.getByRole('slider', { name: knob })).toHaveCount(1);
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
      await expect(chip.getByRole('slider', { name: knob })).toHaveCount(1);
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
      for (const knob of ['Cutoff', 'Env1', 'Mod', 'Reso', 'Vol']) {
        await expect(pulse.getByRole('slider', { name: knob })).toHaveCount(1);
      }
      await expect(pulse.getByRole('slider')).toHaveCount(5);
    }
    const noise = deck.locator('[data-synth="noise"]');

    // Bar 33 has the noise
    await deck.getByRole('slider', { name: 'Position in the song' }).focus();
    for (let jump = 0; jump < 4; jump += 1) await page.keyboard.press('PageUp');
    await machine.getByRole('button', { name: 'Play A Luminium' }).click();
    await expect(deck.locator('.now').first()).toBeVisible();
    for (const knob of ['Cutoff', 'Env1', 'Mod', 'Reso', 'Vol']) {
      await noise.getByRole('slider', { name: knob }).fill('20');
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
      ['bass', ['Cutoff', 'Reso', 'Env', 'Sub', 'Bit']],
      ['lead', ['Cutoff', 'Reso', 'Env', 'Drive', 'Delay']],
    ] as const) {
      const sliders = deck.locator(`[data-synth="${synth}"]`).getByRole('slider');
      await expect(sliders).toHaveCount(5);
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
    for (const knob of ['Sub', 'Bit']) await deck.getByRole('slider', { name: knob }).fill('80');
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
      await expect(deck.locator('[data-synth="strings"]').getByRole('slider', { name: knob })).toHaveCount(1);
    }
    // The bass has a sub in place of the drive
    for (const knob of ['Cutoff', 'Reso', 'Env', 'Sub', 'Delay']) {
      await expect(deck.locator('[data-synth="bass"]').getByRole('slider', { name: knob })).toHaveCount(1);
    }
    for (const knob of ['Bright', 'Enh', 'Comp', 'Bit', 'Delay']) {
      await expect(deck.locator('[data-synth="piano"]').getByRole('slider', { name: knob })).toHaveCount(1);
    }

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
