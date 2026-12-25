import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { parse } from 'yaml';

// Expectations come from the Markdown files, so editing content does not break the tests.
const dir = 'src/content/pages';

interface Frontmatter {
  title: string;
  description?: string;
  color?: string;
  menu?: { label: string; order: number };
  hero?: { alt: string };
  albums?: {
    title: string;
    type: string;
    year: number;
    folder: string;
    tracks: { title: string; length: string; bpm?: number; beat?: number }[];
  }[];
  players?: { title: string; youtube: string }[];
  gallery?: { alt: string; large?: boolean }[];
  contactForm?: boolean;
  hidden?: boolean;
}

const pages = readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.md'))
  .map((file) => {
    // The text can have more lines of ---
    const [, frontmatter, ...parts] = readFileSync(`${dir}/${file}`, 'utf8').split(/^---\r?$/m);
    const body = parts.join('');
    const id = file.replaceAll('\\', '/').replace(/\.md$/, '');
    return {
      path: id === 'index' ? '/' : `/${id}/`,
      data: parse(frontmatter) as Frontmatter,
      headings: Array.from(body.matchAll(/^## (.+?)\r?$/gm), ([, text]) => text),
      links: Array.from(body.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g), ([, text, href]) => ({ text, href })),
    };
  });

// Third-party players are slow and not under test.
test.beforeEach(async ({ page }) => {
  await page.route(/youtube\.com/, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
});

const embeds = (page: Page) => page.locator('main iframe');

// Players load only when scrolled near
const scrollThroughPlayers = async (page: Page) => {
  for (const iframe of await embeds(page).all()) {
    await iframe.scrollIntoViewIfNeeded();
    await expect(iframe).toHaveAttribute('src', /^https:/);
  }
};

const meta = (page: Page, key: string) => page.locator(`meta[name="${key}"], meta[property="${key}"]`);

const collectRequests = (page: Page, pattern: RegExp) => {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (pattern.test(request.url())) {
      urls.push(request.url());
    }
  });
  return urls;
};

for (const { path, data, headings, links } of pages) {
  test.describe(`page ${path}`, () => {
    test('shows the content of its Markdown file', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(path);
      await expect(page.locator('h1')).toHaveText([data.title]);
      await expect(page.locator('.text h2')).toHaveText(headings);
      const rendered = await page
        .locator('.text > :is(p, ul, ol) a')
        .evaluateAll((els) => els.map((el) => ({ text: el.textContent, href: el.getAttribute('href') })));
      expect(rendered).toEqual(links);
      // The player on the front page and the jukebox have headings of their own
      await expect(page.locator('h3:not(.machine *, .jukebox *)')).toHaveText(
        (data.players ?? []).map(({ title }) => title)
      );
      if (data.color) {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(data.color!.slice(i, i + 2), 16));
        await expect(page.locator('header')).toHaveCSS('background-color', `rgb(${r}, ${g}, ${b})`);
      }
      await expect(page.locator('form')).toHaveCount(data.contactForm ? 1 : 0);
      expect(errors).toEqual([]);
    });

    test('has metadata', async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page).toHaveTitle(path === '/' ? data.title : `${data.title} – Monolith Resistor`);
      if (data.description) {
        for (const key of ['description', 'og:description', 'twitter:description']) {
          await expect(meta(page, key)).toHaveAttribute('content', data.description);
        }
      }
      await expect(meta(page, 'og:url')).toHaveAttribute(
        'content',
        `https://www.monolithresistor.com${path}`
      );
      await expect(meta(page, 'robots')).toHaveCount(data.hidden ? 1 : 0);
    });

    test('has a working share image', async ({ page, request }) => {
      await page.goto(path);
      const image = await meta(page, 'og:image').getAttribute('content');
      expect(image).toMatch(/^https:\/\/www\.monolithresistor\.com\//);
      const response = await request.get(new URL(image!).pathname);
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toBe('image/jpeg');
    });
  });
}

test.describe('site', () => {
  test('menu leads to its pages and the logo back to the front page', async ({ page }) => {
    const menu = pages
      .filter(({ data }) => data.menu)
      .sort((a, b) => a.data.menu!.order - b.data.menu!.order)
      .map(({ path, data }) => ({ path, label: data.menu!.label, title: data.title }));
    await page.goto('/');
    await expect(page.locator('nav a')).toHaveText(menu.map(({ label }) => label));
    for (const { path, label, title } of menu) {
      await page.locator('nav').getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(path);
      await expect(page.locator('h1')).toHaveText(title);
      await expect(page.locator('nav a[aria-current="page"]')).toHaveText(label);
      await page.locator('header').getByRole('link', { name: 'Monolith Resistor' }).click();
      await expect(page).toHaveURL('/');
    }
  });

  test('front page image has a bad signal', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    const canvas = page.locator('.screen canvas');
    // The effect sets the size of the canvas when it starts
    await expect
      .poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width === el.clientWidth))
      .toBe(true);
    const first = await canvas.screenshot();
    await expect.poll(async () => first.equals(await canvas.screenshot())).toBe(false);
    expect(errors).toEqual([]);
  });

  test('front page image itself shows if the browser loses the WebGL context', async ({ page }) => {
    // Counts the pictures that the effect draws
    await page.addInitScript(() => {
      const { drawArrays } = WebGLRenderingContext.prototype;
      WebGLRenderingContext.prototype.drawArrays = function (...args) {
        document.documentElement.dataset.drawn = String(
          Number(document.documentElement.dataset.drawn ?? 0) + 1
        );
        drawArrays.apply(this, args);
      };
    });
    await page.goto('/');
    const html = page.locator('html');
    const canvas = page.locator('.screen canvas');
    await expect(html).toHaveAttribute('data-drawn', /./);
    await canvas.evaluate((el: HTMLCanvasElement) =>
      el.getContext('webgl')!.getExtension('WEBGL_lose_context')!.loseContext()
    );
    await expect(canvas).toBeHidden();
    await expect(page.locator('.screen img')).toBeVisible();
    const drawn = await html.getAttribute('data-drawn');
    await page.waitForTimeout(300);
    await expect(html).toHaveAttribute('data-drawn', drawn!);
  });

  test('front page image shows the faces in turn on a phone', async ({ page }) => {
    const canvas = page.locator('.screen canvas');
    // All three faces fit a wide screen
    await page.goto('/');
    await expect
      .poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width === el.clientWidth))
      .toBe(true);
    await expect(canvas).not.toHaveAttribute('data-face');

    // A phone starts from the face in the middle and changes it every few seconds
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(canvas).toHaveAttribute('data-face', /^[012]$/);
    const first = await canvas.getAttribute('data-face');
    await expect(canvas).not.toHaveAttribute('data-face', first!, { timeout: 8000 });

    // Nothing moves for those who have asked for that
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(canvas).not.toHaveAttribute('data-face');
  });

  test('the band in the front page image moves at random times', async ({ page }) => {
    const canvas = page.locator('.screen canvas');
    await page.goto('/');
    // Each one starts in a few seconds, on the left 0, in the middle 1 and on the right 2
    await expect(canvas).toHaveAttribute('data-moving', /^[012]( [012])*$/, { timeout: 15000 });

    // Nothing moves for those who have asked for that
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(canvas).not.toHaveAttribute('data-moving');
  });

  test('light flashes through the logo, except with reduced motion', async ({ page }) => {
    const light = page.locator('header .light');
    await page.goto('/');
    await expect(light).toHaveCSS('animation-duration', '6s');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(light).toHaveCSS('animation-name', 'none');
  });

  test('copyright stays at the bottom of the menu on wide screens', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    const footer = page.locator('footer');
    const inMenu = async () => {
      const box = (await footer.boundingBox())!;
      return box.x === 0 && box.x + box.width <= 300 && Math.round(box.y + box.height) === 720;
    };
    expect(await inMenu()).toBe(true);
    await page.evaluate(() => scrollTo(0, 300));
    expect(await inMenu()).toBe(true);
    // Below the page on phones
    await page.setViewportSize({ width: 375, height: 700 });
    const main = (await page.locator('main').boundingBox())!;
    expect((await footer.boundingBox())!.y).toBeGreaterThanOrEqual(main.y + main.height - 1);
  });

  for (const { path, data } of pages.filter(({ data }) => !data.hero)) {
    test(`title of ${path} is drawn as ANSI graphics`, async ({ page }) => {
      for (const width of [320, 375, 1280]) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: data.title })).toHaveCount(1);
        const words = page.locator('h1 svg');
        await expect(words).toHaveCount(data.title.split(' ').length);
        for (const word of await words.all()) {
          const box = (await word.boundingBox())!;
          expect(box.width).toBeGreaterThan(100);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
        }
      }
    });
  }

  test('lines between the sections of the front page are as wide as the text', async ({ page }) => {
    await page.goto('/');
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const lines = page.locator('.text hr');
      await expect(lines).toHaveCount((await page.locator('.text h2').count()) - 1);
      const text = (await page.locator('.text').boundingBox())!;
      for (const line of await lines.all()) {
        const box = (await line.boundingBox())!;
        expect(box.width).toBeGreaterThan(text.width * 0.85);
        expect(box.x + box.width).toBeLessThan(width);
      }
    }
  });

  test('menu shows static under the mouse', async ({ page }) => {
    await page.goto('/');
    const canvas = page.locator('header canvas');
    await expect(canvas).toHaveCSS('opacity', '0');
    await page.locator('nav').hover();
    await expect(canvas).not.toHaveCSS('opacity', '0');
    await page.locator('main p').first().hover();
    await expect(canvas).toHaveCSS('opacity', '0');
  });

  test('unknown path gives the 404 page', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByText('But nothing found for you #404')).toBeVisible();
    await expect(page).toHaveTitle(/Monolith Resistor/);
  });

  test('favicon and manifest load', async ({ page, request }) => {
    await page.goto('/');
    for (const rel of ['icon', 'apple-touch-icon', 'manifest']) {
      const href = await page.locator(`link[rel="${rel}"]`).getAttribute('href');
      expect((await request.get(href!)).ok()).toBe(true);
    }
    const { icons } = await (await request.get('/manifest.webmanifest')).json();
    for (const { src } of icons) {
      expect((await request.get(src)).ok()).toBe(true);
    }
  });

  test('fonts come from the site itself', async ({ page }) => {
    const thirdParty = collectRequests(page, /googleapis\.com|gstatic\.com/);
    await page.goto('/', { waitUntil: 'networkidle' });
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return Array.from(document.fonts)
        .filter((font) => font.status === 'loaded')
        .map((font) => font.family.replace(/["']/g, ''));
    });
    expect(loaded).toEqual(expect.arrayContaining(['Concert One', 'Jersey 10', 'VT323']));
    expect(thirdParty).toEqual([]);
  });

  for (const { path } of pages) {
    test(`text of ${path} stays in place when the fonts load`, async ({ page }) => {
      // The fonts wait until the page has been drawn without them
      let release = () => {};
      let painted = Promise.resolve();
      await page.route(/\.woff2?$/, async (route) => {
        await painted;
        await route.continue();
      });
      for (const width of [390, 1400]) {
        painted = new Promise((resolve) => (release = resolve));
        await page.setViewportSize({ width, height: 850 });
        await page.goto(path, { waitUntil: 'domcontentloaded' });
        await expect
          .poll(() => page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length))
          .toBe(1);
        expect(await page.evaluate(() => document.fonts.check('20px VT323'))).toBe(false);
        release();
        await expect.poll(() => page.evaluate(() => document.fonts.check('20px VT323'))).toBe(true);
        const shift = await page.evaluate(async () => {
          await document.fonts.ready;
          return new Promise<number>((resolve) => {
            let sum = 0;
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                sum += (entry as PerformanceEntry & { value: number }).value;
              }
            }).observe({ type: 'layout-shift', buffered: true });
            setTimeout(() => resolve(sum), 300);
          });
        });
        // Up to 0.1 is considered good
        expect(shift, `${width} px`).toBeLessThan(0.1);
      }
    });
  }
});

for (const { path, data } of pages.filter(({ data }) => data.players?.length)) {
  const players = data.players!;
  test.describe(`players on ${path}`, () => {
    test('have the right addresses', async ({ page }) => {
      await page.goto(path);
      await scrollThroughPlayers(page);
      const sources = await embeds(page).evaluateAll((els) => els.map((el) => (el as HTMLIFrameElement).src));
      expect(sources).toEqual(players.map(({ youtube }) => `https://www.youtube.com/embed/${youtube}`));
    });

    // YouTube shows error 153 without a referrer. Hosting headers can remove it, so run this against previews too.
    test('are requested with the site as referrer', async ({ page, baseURL }) => {
      const referrers: (string | undefined)[] = [];
      page.on('request', (request) => {
        if (/youtube\.com/.test(request.url())) {
          referrers.push(request.headers().referer);
        }
      });
      await page.goto(path);
      await scrollThroughPlayers(page);
      await expect.poll(() => referrers).toEqual(players.map(() => `${new URL(baseURL!).origin}/`));
    });

    test('below the window are not loaded up front', async ({ page }) => {
      const requests = collectRequests(page, /youtube\.com/);
      await page.goto(path, { waitUntil: 'networkidle' });
      expect(requests.length).toBeLessThanOrEqual(1);
    });
  });
}

for (const { path, data } of pages.filter(({ data }) => data.albums?.length)) {
  const albums = data.albums!;
  const [first, second] = albums;
  test.describe(`jukebox on ${path}`, () => {
    const shelf = (page: Page) => page.getByRole('group', { name: 'Records' }).getByRole('button');
    const tracks = (page: Page) => page.locator('.jukebox ol button:visible');
    const current = (page: Page) => page.locator('.jukebox [aria-current]');
    const deck = (page: Page, side = 'A') => page.locator(`.jukebox .deck[data-side="${side}"]`);
    /** Where to use the mouse. In the middle, as Netlify has a toolbar at the bottom of its previews. */
    const boxInView = async (locator: Locator) => {
      await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      return (await locator.boundingBox())!;
    };
    const screen = (page: Page, side = 'A') => deck(page, side).locator('.screen');
    const sound = (page: Page, side = 'A') => deck(page, side).locator('audio');
    const position = (page: Page, side = 'A') =>
      sound(page, side).evaluate((audio: HTMLAudioElement) => audio.currentTime);
    const seekbar = (page: Page, side = 'A') =>
      page.getByRole('slider', { name: `Position in track ${side}` });
    const crossfader = (page: Page) => page.getByRole('slider', { name: 'Crossfader' });
    const toEnd = (page: Page, side = 'A') =>
      sound(page, side).evaluate((audio: HTMLAudioElement) => {
        audio.currentTime = audio.duration - 0.3;
      });
    const song = (page: Page, side = 'A') => screen(page, side).locator('.song');

    test('shows every record with its tracks', async ({ page }) => {
      await page.goto(path);
      await expect(shelf(page)).toHaveCount(albums.length);
      await expect(shelf(page).locator('.year')).toHaveText(albums.map(({ year }) => String(year)));
      for (const [i, { title, type, year, tracks: songs }] of albums.entries()) {
        await shelf(page).nth(i).click();
        await expect(shelf(page).nth(i)).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.jukebox h3:visible')).toHaveText(title);
        await expect(page.locator('.jukebox .about:visible')).toHaveText(`${type}, ${year}`);
        await expect(tracks(page).locator('.name')).toHaveText(songs.map((song) => song.title));
        await expect(tracks(page).locator('.tempo-of')).toHaveText(
          songs.map(({ bpm }) => (bpm ? `${Math.round(bpm)} BPM` : ''))
        );
        await expect(tracks(page).locator('.length')).toHaveText(songs.map((song) => song.length));
      }
    });

    test('has every track in both formats, and its levels', async ({ page, request }) => {
      await page.goto(path);
      const files = await page
        .locator('.jukebox ol button')
        .evaluateAll((els) => els.map((el) => el.dataset.file!));
      const lengths = albums.flatMap((album) => album.tracks).map(({ length }) => length);
      expect(files).toHaveLength(lengths.length);
      const check = async (file: string, index: number) => {
        for (const format of ['webm', 'mp3']) {
          const response = await request.head(`${file}.${format}`);
          expect(response.ok(), `${file}.${format}`).toBe(true);
          expect(Number(response.headers()['content-length'])).toBeGreaterThan(100_000);
        }
        // Two channels 20 times a second
        const levels = await (await request.get(`${file}.vu`)).body();
        const [minutes, seconds] = lengths[index].split(':').map(Number);
        expect(Math.abs(levels.length / 40 - minutes * 60 - seconds), `${file}.vu`).toBeLessThan(1);
        // Two bands 100 times a second
        const wave = await (await request.get(`${file}.wave`)).body();
        expect(Math.abs(wave.length / 200 - levels.length / 40), `${file}.wave`).toBeLessThan(0.1);
      };
      // Eight at a time, as one by one takes half a minute over the network
      for (let from = 0; from < files.length; from += 8) {
        await Promise.all(files.slice(from, from + 8).map((file, n) => check(file, from + n)));
      }
    });

    test('loads no music before it is played', async ({ page }) => {
      const requests = collectRequests(page, /\.(webm|mp3)$/);
      await page.goto(path, { waitUntil: 'networkidle' });
      expect(requests).toEqual([]);
    });

    test('plays, pauses and seeks a track', async ({ page }) => {
      await page.goto(path);
      await tracks(page).nth(1).click();
      await expect(song(page)).toHaveText(first.tracks[1].title);
      await expect(current(page).locator('.name')).toHaveText(first.tracks[1].title);
      await expect.poll(() => position(page)).toBeGreaterThan(0.3);

      await seekbar(page).fill('100');
      await expect.poll(() => position(page)).toBeGreaterThan(100.2);
      expect(await position(page)).toBeLessThan(115);

      await deck(page).getByRole('button', { name: 'Pause' }).click();
      const stopped = await position(page);
      await page.waitForTimeout(300);
      expect(await position(page)).toBe(stopped);
      await deck(page).getByRole('button', { name: 'Play', exact: true }).click();
      await expect.poll(() => position(page)).toBeGreaterThan(stopped);
    });

    test('goes on by itself, from the last track to the next record', async ({ page }) => {
      await page.goto(path);
      await tracks(page).first().click();
      // The other deck stays empty until then
      await expect(song(page, 'B')).toHaveText('Empty');
      await expect(deck(page, 'B').getByRole('button', { name: 'Play' })).toBeDisabled();
      await expect(page.locator('.jukebox .mix')).toBeDisabled();
      await expect.poll(() => position(page)).toBeGreaterThan(0);
      await toEnd(page);
      await expect.poll(() => position(page, 'B')).toBeGreaterThan(0);
      await expect(current(page).locator('.name')).toHaveText(first.tracks[1].title);
      await expect(song(page, 'B')).toHaveText(first.tracks[1].title);
      await expect(song(page)).toHaveText('Empty');
      await expect(crossfader(page)).toHaveValue('100');

      await deck(page, 'B').locator('.play').click();
      await tracks(page).last().click();
      await expect.poll(() => position(page, 'B')).toBeGreaterThan(0);
      const after = second ?? first;
      await toEnd(page, 'B');
      await expect.poll(() => position(page)).toBeGreaterThan(0);
      await expect(song(page)).toHaveText(after.tracks[0].title);
      await expect(page.locator('.jukebox h3:visible')).toHaveText(after.title);
      await expect(screen(page).locator('.from')).toHaveText(after.title);
    });

    test('puts a chosen track on the free deck and plays it next', async ({ page }) => {
      await page.goto(path);
      await tracks(page).first().click();
      await expect.poll(() => position(page)).toBeGreaterThan(0);
      await shelf(page).last().click();
      await tracks(page).nth(1).click();
      const chosen = albums.at(-1)!.tracks[1].title;
      await expect(song(page, 'B')).toHaveText(chosen);
      await expect(song(page)).toHaveText(first.tracks[0].title);
      await expect(deck(page)).toHaveAttribute('data-playing');
      await expect(deck(page, 'B')).not.toHaveAttribute('data-playing');
      await toEnd(page);
      await expect.poll(() => position(page, 'B')).toBeGreaterThan(0);
      await expect(song(page, 'B')).toHaveText(chosen);
    });

    test('mixes the next track in on the beat', async ({ page }) => {
      await page.goto(path);
      const exact = (index: number) => first.tracks[index] as { bpm: number; beat: number };
      // Two tracks one after another whose tempos are near each other
      const from = first.tracks.findIndex(
        ({ bpm, beat }, index) =>
          bpm &&
          beat &&
          first.tracks[index + 1]?.beat &&
          Math.abs(first.tracks[index + 1].bpm! / bpm - 1) < 0.1
      );
      expect(from).toBeGreaterThanOrEqual(0);
      await tracks(page).nth(from).click();
      await expect.poll(() => position(page)).toBeGreaterThan(0);
      await seekbar(page).fill('60');
      await tracks(page)
        .nth(from + 1)
        .click();
      await expect(song(page, 'B')).toHaveText(first.tracks[from + 1].title);
      await page.locator('.jukebox .mix').click();
      await expect(deck(page, 'B')).toHaveAttribute('data-playing');
      await expect.poll(async () => Number(await crossfader(page).inputValue())).toBeGreaterThan(40);
      const late = await page.evaluate(
        ([a, b]) => {
          const [one, two] = document.querySelectorAll<HTMLAudioElement>('.jukebox audio');
          const beats = ((one.currentTime - a.beat) * a.bpm) / 60 - ((two.currentTime - b.beat) * b.bpm) / 60;
          return ((beats - Math.round(beats)) * 60) / b.bpm;
        },
        [exact(from), exact(from + 1)]
      );
      expect(Math.abs(late)).toBeLessThan(0.03);

      await expect(crossfader(page)).toHaveValue('100', { timeout: 10_000 });
      await expect(deck(page)).not.toHaveAttribute('data-playing');
      await expect(song(page)).toHaveText('Empty');
      await expect(current(page).locator('.name')).toHaveText(first.tracks[from + 1].title);
      // The tempo goes back to that of the track
      await expect
        .poll(() => sound(page, 'B').evaluate((audio: HTMLAudioElement) => audio.playbackRate), {
          timeout: 12_000,
        })
        .toBe(1);
    });

    test('has a crossfader', async ({ page }) => {
      await page.goto(path);
      const volumes = () =>
        page.locator('.jukebox audio').evaluateAll((els) => els.map((el) => (el as HTMLAudioElement).volume));
      await tracks(page).first().click();
      expect(await volumes()).toEqual([1, 0]);
      await crossfader(page).fill('50');
      for (const value of await volumes()) {
        expect(value).toBeCloseTo(Math.SQRT1_2, 2);
      }
    });

    test('has a compressor that makes the music louder', async ({ page }) => {
      // Listens to what goes to the speakers
      await page.addInitScript(() => {
        type Connect = (this: AudioNode, to: AudioNode, ...rest: number[]) => AudioNode;
        const connect = AudioNode.prototype.connect as Connect;
        const listening: Connect = function (to, ...rest) {
          if (to instanceof AudioDestinationNode) {
            const analyser = this.context.createAnalyser();
            analyser.fftSize = 32768;
            connect.call(this, analyser);
            Object.assign(window, { analyser });
          }
          return connect.call(this, to, ...rest);
        };
        AudioNode.prototype.connect = listening as typeof AudioNode.prototype.connect;
      });
      await page.goto(path);
      const comp = page.getByRole('slider', { name: 'Compressor' });
      const loudness = async () => {
        // The same second of the track every time
        await seekbar(page).fill('60');
        await expect.poll(() => position(page)).toBeGreaterThan(61);
        return page.evaluate(() => {
          const { analyser } = window as unknown as { analyser: AnalyserNode };
          const samples = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(samples);
          return Math.sqrt(samples.reduce((sum, sample) => sum + sample ** 2, 0) / samples.length);
        });
      };
      await tracks(page).first().click();
      await comp.fill('1');
      const before = await loudness();
      expect(before).toBeGreaterThan(0.01);

      const dial = page.locator('.jukebox .dial');
      const box = await boxInView(dial);
      await page.mouse.move(box.x + 20, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + 20, box.y - 100);
      await page.mouse.up();
      await expect(comp).toHaveValue('100');
      expect(await loudness()).toBeGreaterThan(before * 1.1);
      await dial.dblclick();
      await expect(comp).toHaveValue('0');
    });

    test('lights the VU meters with the music', async ({ page }) => {
      await page.goto(path);
      const levels = () =>
        page
          .locator('.jukebox .meter')
          .evaluateAll((els) =>
            els.map((el) => Number((el as HTMLElement).style.getPropertyValue('--level')))
          );
      expect(await levels()).toEqual([0, 0]);
      await tracks(page).first().click();
      await seekbar(page).fill('120');
      await expect.poll(async () => Math.min(...(await levels()))).toBeGreaterThan(0.5);
      await deck(page).locator('.play').click();
      await expect.poll(async () => Math.max(...(await levels()))).toBe(0);
    });

    test('shows the beats in a waveform that moves and can be pulled', async ({ page }) => {
      await page.goto(path);
      const zoom = page.locator('.jukebox .zoom[data-side="A"] canvas');
      await zoom.scrollIntoViewIfNeeded();
      /** The columns with the mark of a beat at the top */
      const marks = () =>
        zoom.evaluate((el: HTMLCanvasElement) => {
          const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, 1);
          return Array.from({ length: el.width }, (_, x) => x).filter(
            (x) => data[x * 4] === 255 && data[x * 4 + 2] === 255 && data[x * 4 - 4] !== 255
          );
        });
      await tracks(page).first().click();
      await expect.poll(() => position(page)).toBeGreaterThan(0);
      await deck(page).locator('.play').click();
      await seekbar(page).fill('60');
      // Eight seconds are shown
      const beats = (8 * first.tracks[0].bpm!) / 60;
      await expect.poll(async () => Math.abs((await marks()).length - beats)).toBeLessThanOrEqual(1);

      const still = await marks();
      await deck(page).locator('.play').click();
      await expect.poll(marks).not.toEqual(still);
      await deck(page).locator('.play').click();

      // An eighth of the width is one second
      await seekbar(page).fill('60');
      const box = await boxInView(zoom);
      await page.mouse.move(box.x + box.width / 2, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.4, box.y + 20);
      await page.mouse.move(box.x + box.width * 0.375, box.y + 20);
      await page.mouse.up();
      expect(await position(page)).toBeCloseTo(61, 1);
    });

    test('draws the waveform and seeks where it is clicked', async ({ page }) => {
      await page.goto(path);
      const canvas = screen(page).locator('canvas');
      // The columns are of different heights when the levels have loaded
      await expect
        .poll(() =>
          canvas.evaluate((el: HTMLCanvasElement) => {
            const { data, width, height } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
            const heights = Array.from({ length: Math.floor(width / 3) - 1 }, (_, column) => {
              const x = (column + 1) * 3;
              return Array.from({ length: height }, (_, y) => data[(y * width + x) * 4 + 3]).filter(Boolean)
                .length;
            });
            return new Set(heights).size;
          })
        )
        .toBeGreaterThan(5);
      const box = await boxInView(canvas);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const [minutes, seconds] = first.tracks[0].length.split(':').map(Number);
      const half = (minutes * 60 + seconds) / 2;
      await deck(page).locator('.play').click();
      await expect.poll(() => position(page)).toBeGreaterThan(half - 3);
      expect(await position(page)).toBeLessThan(half + 10);
    });

    test('has a cue point, sync and a tempo fader', async ({ page }) => {
      await page.goto(path);
      const cue = deck(page).getByRole('button', { name: 'Cue' });
      await tracks(page).first().click();
      await expect.poll(() => position(page)).toBeGreaterThan(0);
      await deck(page).locator('.play').click();
      await seekbar(page).fill('60');
      await cue.click();
      await seekbar(page).fill('90');
      await deck(page).locator('.play').click();
      await expect.poll(() => position(page)).toBeGreaterThan(90.2);
      await cue.click();
      await expect(deck(page)).not.toHaveAttribute('data-playing');
      expect(await position(page)).toBeCloseTo(60, 1);

      // The other side takes the tempo of this one
      const near = first.tracks.findIndex(
        ({ bpm }, index) =>
          bpm && first.tracks[index + 1]?.bpm && Math.abs(first.tracks[index + 1].bpm! / bpm - 1) < 0.1
      );
      await tracks(page).nth(near).click();
      await tracks(page)
        .nth(near + 1)
        .click();
      const sync = deck(page, 'B').getByRole('button', { name: 'Sync' });
      await sync.click();
      await expect(sync).toHaveAttribute('aria-pressed', 'true');
      const rate = () => sound(page, 'B').evaluate((audio: HTMLAudioElement) => audio.playbackRate);
      const tempo = (side: string) => deck(page, side).getByRole('slider', { name: 'Tempo' });
      expect(await rate()).toBeCloseTo(first.tracks[near].bpm! / first.tracks[near + 1].bpm!, 3);
      await expect(screen(page, 'B').locator('.bpm')).toHaveText(`${first.tracks[near].bpm!.toFixed(1)} BPM`);

      // A synced side follows the fader of the other one, until its own fader is moved
      await tempo('A').fill('2');
      await sound(page).evaluate((audio: HTMLAudioElement) => audio.play());
      const matched = (first.tracks[near].bpm! * 1.02) / first.tracks[near + 1].bpm!;
      await expect.poll(rate).toBeCloseTo(matched, 2);
      await tempo('B').fill('5');
      await expect(sync).toHaveAttribute('aria-pressed', 'false');
      expect(await rate()).toBeCloseTo(1.05, 4);
      await deck(page, 'B').getByRole('button', { name: 'Reset the tempo' }).click();
      expect(await rate()).toBe(1);
    });

    test('tells if a track does not load', async ({ page }) => {
      await page.route(/\/music\//, (route) => route.abort());
      await page.goto(path);
      await tracks(page).first().click();
      await expect(page.locator('.jukebox [role="alert"]')).toHaveText(/could not be loaded/);
      await page.unroute(/\/music\//);
      await deck(page).getByRole('button', { name: 'Play', exact: true }).click();
      await expect.poll(() => position(page)).toBeGreaterThan(0);
      await expect(page.locator('.jukebox [role="alert"]')).toBeEmpty();
    });
  });
}

for (const { path, data } of pages.filter(({ data }) => data.gallery?.length)) {
  const photos = data.gallery!;
  test.describe(`gallery on ${path}`, () => {
    test('shows every photo', async ({ page }) => {
      await page.goto(path);
      const images = page.locator('.gallery img');
      await expect(images).toHaveCount(photos.length);
      for (const [i, { alt }] of photos.entries()) {
        const image = images.nth(i);
        await expect(image).toHaveAttribute('alt', alt);
        await image.scrollIntoViewIfNeeded();
        await expect
          .poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
          .toBe(true);
      }
    });

    test('shows a photo in the 16 EGA colours under the mouse', async ({ page }) => {
      await page.goto(path);
      const canvas = page.locator('.gallery canvas');
      const photo = page.locator('.gallery a').first();
      await expect
        .poll(() => photo.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
      await expect(canvas).toHaveCount(0);
      await photo.hover();
      const colors = await canvas.evaluate((el: HTMLCanvasElement) => {
        const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
        return [...new Set(new Uint32Array(data.buffer))].length;
      });
      expect(colors).toBeGreaterThan(4);
      expect(colors).toBeLessThanOrEqual(16);
      await page.locator('h1').hover();
      await expect(canvas).toHaveCount(0);
    });

    test('shows a touched photo in the EGA colours until another one is touched', async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width: 390, height: 700 },
        hasTouch: true,
        isMobile: true,
      });
      const page = await context.newPage();
      await page.goto(path);
      const canvas = page.locator('.gallery canvas');
      const links = page.locator('.gallery a');
      const dialog = page.getByRole('dialog');
      for (const link of [links.nth(0), links.nth(1)]) {
        await expect
          .poll(() => link.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
          .toBeGreaterThan(0);
      }

      // A tap opens the photo, and it is still in EGA graphics when the larger view closes
      await links.nth(0).tap();
      await expect(dialog).toBeVisible();
      await expect(links.nth(0).locator('canvas')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(links.nth(0).locator('canvas')).toHaveCount(1);
      // Nor does it change when something else is selected
      await page.locator('nav a').first().focus();
      await expect(links.nth(0).locator('canvas')).toHaveCount(1);

      // A touch that scrolls the page turns the other photo into EGA graphics and does not open it
      await links.nth(1).scrollIntoViewIfNeeded();
      const box = (await links.nth(1).boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const before = await page.evaluate(() => scrollY);
      const client = await context.newCDPSession(page);
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await expect(links.nth(1).locator('canvas')).toHaveCount(1);
      for (let moved = 20; moved <= 200; moved += 20) {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: y - moved }],
        });
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
      await expect(dialog).toBeHidden();
      await expect(links.nth(1).locator('canvas')).toHaveCount(1);
      await expect(canvas).toHaveCount(1);
      await context.close();
    });

    test('opens photos in a larger view', async ({ page }) => {
      await page.goto(path);
      const dialog = page.getByRole('dialog');
      const large = dialog.locator('img');
      await expect(dialog).toBeHidden();
      await page.locator('.gallery a').first().click();
      await expect(large).toHaveAttribute('alt', photos[0].alt);
      await expect
        .poll(() => large.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
        .toBe(true);
      await page.keyboard.press('ArrowLeft');
      await expect(large).toHaveAttribute('alt', photos.at(-1)!.alt);
      await dialog.getByRole('button', { name: 'Next' }).click();
      await expect(large).toHaveAttribute('alt', photos[0].alt);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(path);
    });

    test('stays in place behind an open photo', async ({ playwright, baseURL }) => {
      // Playwright hides the scrollbars, and without them nothing could move sideways
      const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
      const page = await browser.newPage({ baseURL });
      const photo = page.locator('.gallery a').first();
      const place = () => photo.evaluate((el) => [el.getBoundingClientRect().x, el.clientWidth, scrollY]);
      // With a scrollbar, and in a window so high that there is none
      for (const [height, scrolls] of [
        [720, true],
        [2000, false],
      ] as const) {
        await page.setViewportSize({ width: 1280, height });
        await page.goto(path);
        expect(await page.evaluate(() => innerWidth > document.documentElement.clientWidth)).toBe(scrolls);
        const before = await place();
        await photo.click();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await place()).toEqual(before);
        await page.mouse.wheel(0, 600);
        // Long enough for the page to scroll, if it did
        await page.waitForTimeout(500);
        expect(await place()).toEqual(before);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
        expect(await place()).toEqual(before);
        if (scrolls) {
          // The page scrolls again when the photo is closed
          await page.mouse.wheel(0, 600);
          await expect.poll(async () => (await place())[2]).toBeGreaterThan(0);
        }
      }
      await browser.close();
    });
  });
}

test.describe('contact form', () => {
  test('is set up for Netlify', async ({ page, request }) => {
    await page.goto('/contact/');
    const form = page.locator('form');
    await expect(form).toHaveAttribute('method', /^post$/i);
    await expect(form.locator('input[name="form-name"]')).toHaveValue('contact');
    await expect(form.locator('input[name="website"]')).toBeHidden();
    const action = await form.getAttribute('action');
    expect((await request.get(action!)).ok()).toBe(true);
  });

  // Nothing is submitted, so the tests never send messages to the band.
  test('requires a name, a valid email and a message', async ({ page }) => {
    await page.goto('/contact/');
    const isValid = () => page.locator('form').evaluate((form) => (form as HTMLFormElement).checkValidity());
    expect(await isValid()).toBe(false);
    await page.getByLabel('Name').fill('Test');
    await page.getByLabel('Message').fill('Hello');
    await page.getByLabel('Email').fill('not an address');
    expect(await isValid()).toBe(false);
    await page.getByLabel('Email').fill('test@example.com');
    expect(await isValid()).toBe(true);
  });
});

test.describe('layout', () => {
  const sizes = [
    { width: 320, height: 640 },
    { width: 375, height: 812 },
    { width: 600, height: 900 },
    { width: 800, height: 1024 },
    { width: 1100, height: 900 },
    { width: 1600, height: 1000 },
    { width: 1920, height: 900 },
  ];

  for (const { width, height } of sizes) {
    test(`${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const { path, data } of pages) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(width);
        // Text must not run over the edge, where it would be cut off
        const cutOff = await page
          .locator('h1:not(.visually-hidden, .ansi), h1 svg, h2, h3, p, nav a')
          .evaluateAll((els) =>
            els
              .filter((el) => {
                if (el instanceof SVGElement) {
                  return el.getBoundingClientRect().right > window.innerWidth;
                }
                const range = document.createRange();
                range.selectNodeContents(el);
                return range.getBoundingClientRect().right > window.innerWidth;
              })
              .map((el) => el.textContent)
          );
        expect(cutOff, path).toEqual([]);
        if (data.hero) {
          const box = (await page.getByAltText(data.hero.alt).boundingBox())!;
          expect(box.x + box.width).toBe(width);
          expect(box.height).toBeLessThan(height);
        }
        // Videos are 16:9 but never taller than the window
        const frames = await embeds(page).evaluateAll((els) =>
          els.map((el) => ({ width: el.clientWidth, height: el.clientHeight }))
        );
        const players = data.players ?? [];
        expect(frames).toHaveLength(players.length);
        for (const frame of frames) {
          expect(Math.abs(frame.height - Math.min(frame.width * 0.5625, height))).toBeLessThanOrEqual(1);
        }
      }
    });
  }
});
