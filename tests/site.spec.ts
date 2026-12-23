import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';

// Expectations come from the Markdown files, so editing content does not break the tests.
const dir = 'src/content/pages';

interface Frontmatter {
  title: string;
  description?: string;
  menu?: { label: string; order: number };
  hero?: { alt: string };
  players?: { title: string; youtube?: string; soundcloud?: number; height?: number }[];
  gallery?: { alt: string; large?: boolean }[];
  contactForm?: boolean;
  hidden?: boolean;
}

const pages = readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.md'))
  .map((file) => {
    const [, frontmatter, body] = readFileSync(`${dir}/${file}`, 'utf8').split(/^---\r?$/m);
    const id = file.replaceAll('\\', '/').replace(/\.md$/, '');
    return {
      path: id === 'index' ? '/' : `/${id}/`,
      data: parse(frontmatter) as Frontmatter,
      headings: Array.from(body.matchAll(/^## (.+?)\r?$/gm), ([, text]) => text),
      links: Array.from(body.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g), ([, text, href]) => ({ text, href })),
    };
  });
const front = pages.find(({ path }) => path === '/')!;

// Third-party players are slow and not under test.
test.beforeEach(async ({ page }) => {
  await page.route(/youtube\.com|soundcloud\.com/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '' })
  );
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
      await expect(page.locator('h2')).toHaveText(headings);
      const rendered = await page
        .locator('.text > :is(p, ul, ol) a')
        .evaluateAll((els) => els.map((el) => ({ text: el.textContent, href: el.getAttribute('href') })));
      expect(rendered).toEqual(links);
      await expect(page.locator('h3')).toHaveText((data.players ?? []).map(({ title }) => title));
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
    expect(loaded).toEqual(expect.arrayContaining(['Francois One', 'Ubuntu Condensed']));
    expect(thirdParty).toEqual([]);
  });
});

for (const { path, data } of pages.filter(({ data }) => data.players?.length)) {
  const players = data.players!;
  test.describe(`players on ${path}`, () => {
    test('have the right addresses', async ({ page }) => {
      await page.goto(path);
      await scrollThroughPlayers(page);
      const sources = await embeds(page).evaluateAll((els) => els.map((el) => (el as HTMLIFrameElement).src));
      expect(sources).toHaveLength(players.length);
      players.forEach(({ youtube, soundcloud }, i) => {
        const url = new URL(sources[i]);
        if (youtube) {
          expect(url.href).toBe(`https://www.youtube.com/embed/${youtube}`);
        } else {
          expect(url.host).toBe('w.soundcloud.com');
          expect(url.searchParams.get('url')).toBe(`https://api.soundcloud.com/playlists/${soundcloud}`);
          expect(url.searchParams.get('auto_play')).toBe('false');
        }
      });
    });

    // YouTube shows error 153 without a referrer. Hosting headers can remove it, so run this against previews too.
    test('are requested with the site as referrer', async ({ page, baseURL }) => {
      const referrers: (string | undefined)[] = [];
      page.on('request', (request) => {
        if (/youtube\.com|soundcloud\.com/.test(request.url())) {
          referrers.push(request.headers().referer);
        }
      });
      await page.goto(path);
      await scrollThroughPlayers(page);
      await expect.poll(() => referrers).toEqual(players.map(() => `${new URL(baseURL!).origin}/`));
    });

    test('below the window are not loaded up front', async ({ page }) => {
      const requests = collectRequests(page, /youtube\.com|soundcloud\.com/);
      await page.goto(path, { waitUntil: 'networkidle' });
      expect(requests.length).toBeLessThanOrEqual(1);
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
  // The hero is 34vw from 992px up.
  const sizes = [
    { width: 375, height: 812, fontSize: '12px', hero: 120 },
    { width: 600, height: 900, fontSize: '15px', hero: 200 },
    { width: 800, height: 1024, fontSize: '18px', hero: 320 },
    { width: 1100, height: 900, fontSize: '24px', hero: 374 },
    { width: 1600, height: 1000, fontSize: '24px', hero: 544 },
    { width: 1920, height: 900, fontSize: '24px', hero: 653 },
  ];

  for (const { width, height, fontSize, hero } of sizes) {
    test(`${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const image = page.getByAltText(front.data.hero!.alt);
      await expect(image).toBeVisible();
      expect(Math.round((await image.boundingBox())!.height)).toBe(hero);
      const root = await page.evaluate(() => ({
        fontSize: getComputedStyle(document.documentElement).fontSize,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(root).toEqual({ fontSize, scrollWidth: width });

      for (const { path, data } of pages) {
        await page.goto(path);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(width);
        // Videos are 16:9 but never taller than the window
        const heights = await embeds(page).evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().height)
        );
        const players = data.players ?? [];
        expect(heights).toHaveLength(players.length);
        players.forEach((player, i) => {
          const expected = player.youtube ? Math.min(width * 0.5625, height) : (player.height ?? 450);
          expect(Math.abs(heights[i] - expected)).toBeLessThanOrEqual(1);
        });
      }
    });
  }
});
