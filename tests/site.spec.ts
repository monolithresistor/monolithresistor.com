import { expect, test, type Page } from '@playwright/test';

// Expectations come from Prismic, so editing content does not break the tests.
// The site under test must have been built from the currently published content.
const API = 'https://monolithresistor.cdn.prismic.io/api/v2';

interface Slice {
  slice_type: string;
  primary: any;
}

let doc: { title: string; title_style: string; description: string; image: { url: string }; body: Slice[] };

test.beforeAll(async ({ request }) => {
  const { refs } = await (await request.get(API)).json();
  const ref = refs.find((r: any) => r.isMasterRef).ref;
  const response = await request.get(`${API}/documents/search`, {
    params: { ref, q: '[[at(my.page.uid,"index")]]' },
  });
  doc = (await response.json()).results[0].data;
});

const slices = (type: string) => doc.body.filter((s) => s.slice_type === type).map((s) => s.primary);

// Third-party embeds are slow and not under test.
test.beforeEach(async ({ page }) => {
  await page.route(/youtube\.com|soundcloud\.com/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '' })
  );
});

// Embeds load only when scrolled near
const scrollThroughEmbeds = async (page: Page) => {
  for (const iframe of await page.locator('#___gatsby iframe').all()) {
    await iframe.scrollIntoViewIfNeeded();
    await expect(iframe).toHaveAttribute('src', /^https:/);
  }
};

const meta = (page: Page, key: string) =>
  page.locator(`meta[name="${key}"], meta[property="${key}"]`).first();

test.describe('content', () => {
  test('hero shows title and image', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(doc.title, { exact: true }).first()).toBeVisible();
    const backgrounds = await page.evaluate(() =>
      Array.from(document.querySelectorAll('div'), (el) => getComputedStyle(el).backgroundImage)
    );
    expect(backgrounds.some((b) => b.includes(doc.image.url))).toBe(true);
  });

  test('logo and footer are present', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('svg').first()).toBeVisible();
    await expect(page.getByText('© Monolith Resistor')).toBeVisible();
  });

  test('every heading, paragraph and link from Prismic is rendered in order', async ({ page }) => {
    await page.goto('/');
    const text = slices('heading_and_text');
    await expect(page.locator('h2')).toHaveText(text.map((s) => s.heading));

    const blocks = text.flatMap((s) => s.text);
    await expect(page.locator('p')).toHaveText(
      blocks.filter((b: any) => b.type === 'paragraph').map((b: any) => b.text)
    );

    const links = blocks.flatMap((b: any) =>
      b.spans
        .filter((s: any) => s.type === 'hyperlink')
        .map((s: any) => ({ text: b.text.slice(s.start, s.end), href: s.data.url }))
    );
    const rendered = await page
      .locator('p a')
      .evaluateAll((els) => els.map((el) => ({ text: el.textContent, href: el.getAttribute('href') })));
    expect(rendered).toEqual(links);
  });

  test('every iframe from Prismic is rendered with title and link', async ({ page }) => {
    await page.goto('/');
    const expected = slices('iframe');
    await expect(page.locator('h3')).toHaveText(expected.map((s) => s.iframe_title));
    await scrollThroughEmbeds(page);
    const rendered = await page
      .locator('#___gatsby iframe')
      .evaluateAll((els) =>
        els.map((el) => ({ title: el.getAttribute('title'), src: el.getAttribute('src') }))
      );
    expect(rendered).toEqual(
      expected.map((s) => ({ title: s.iframe_title, src: s.iframe_link.url.replaceAll('&amp;', '&') }))
    );
  });

  // YouTube shows error 153 without a referrer. Hosting headers can remove it, so run this against previews too.
  test('embeds are requested with the site as referrer', async ({ page, baseURL }) => {
    const referrers: (string | undefined)[] = [];
    page.on('request', (request) => {
      if (/youtube\.com|soundcloud\.com/.test(request.url())) {
        referrers.push(request.headers().referer);
      }
    });
    await page.goto('/');
    await scrollThroughEmbeds(page);
    const expected = slices('iframe').map(() => `${new URL(baseURL!).origin}/`);
    await expect.poll(() => referrers).toEqual(expected);
  });

  test('embeds below the window are not loaded up front', async ({ page }) => {
    let requested = 0;
    page.on('request', (request) => {
      if (/youtube\.com|soundcloud\.com/.test(request.url())) {
        requested++;
      }
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(requested).toBeLessThanOrEqual(1);
  });

  test('fonts come from the site itself', async ({ page }) => {
    const thirdParty: string[] = [];
    page.on('request', (request) => {
      if (/googleapis\.com|gstatic\.com/.test(request.url())) {
        thirdParty.push(request.url());
      }
    });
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

  test('content is in the server-rendered HTML', async ({ request }) => {
    const html = await (await request.get('/')).text();
    for (const { heading } of slices('heading_and_text')) {
      expect(html).toContain(heading);
    }
    expect(html.match(/<iframe/g)).toHaveLength(slices('iframe').length);
  });

  test('page loads without errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.waitForLoadState('load');
    await expect(page.locator('h2').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('unknown path gives the 404 page', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByText('But nothing found for you #404')).toBeVisible();
  });
});

test.describe('metadata', () => {
  test('title and descriptions', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(doc.title);
    for (const key of ['description', 'og:description', 'twitter:description']) {
      await expect(meta(page, key)).toHaveAttribute('content', doc.description);
    }
    for (const key of ['og:title', 'twitter:title']) {
      await expect(meta(page, key)).toHaveAttribute('content', doc.title);
    }
    await expect(meta(page, 'twitter:card')).toHaveAttribute('content', 'summary_large_image');
  });

  test('favicon and manifest load', async ({ page, request }) => {
    await page.goto('/');
    for (const rel of ['icon', 'manifest']) {
      const href = await page.locator(`link[rel~="${rel}"]`).first().getAttribute('href');
      expect((await request.get(href!)).ok()).toBe(true);
    }
    await expect(meta(page, 'theme-color')).toHaveAttribute('content', '#3b28cc');
  });

  // Broken in the 2020 build: og:url was "undefined/" and og:image was relative.
  test('social URLs are absolute', async ({ page, request }) => {
    await page.goto('/');
    await expect(meta(page, 'og:url')).toHaveAttribute('content', 'https://www.monolithresistor.com/');
    for (const key of ['og:image', 'twitter:image']) {
      await expect(meta(page, key)).toHaveAttribute('content', /^https:\/\//);
    }
    // The front page shares the Prismic image
    const image = await meta(page, 'og:image').getAttribute('content');
    expect(image).toContain(doc.image.url.split('?')[0]);
    const response = await request.get(image!);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toBe('image/jpeg');
  });

  test('404 page shares the logo', async ({ page, request }) => {
    await page.goto('/no-such-page');
    const image = await meta(page, 'og:image').getAttribute('content');
    expect((await request.get(new URL(image!).pathname)).ok()).toBe(true);
  });

  test('language and main heading', async ({ page, request }) => {
    expect(await (await request.get('/')).text()).toMatch(/<html[^>]* lang="en"/);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('h1')).toHaveText([doc.title]);
  });

  // Broken in the 2020 build: the 404 page had an empty title.
  test('404 page has a title', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page).toHaveTitle(/Monolith Resistor/);
  });
});

test.describe('layout', () => {
  // Measured from the 2020 build. Hero is 34vw from 992px up.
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

      const layout = await page.evaluate(() => {
        const heroEl = Array.from(document.querySelectorAll('div')).find((el) =>
          getComputedStyle(el).backgroundImage.startsWith('url(')
        )!;
        return {
          fontSize: getComputedStyle(document.documentElement).fontSize,
          hero: Math.round(heroEl.getBoundingClientRect().height),
          scrollWidth: document.documentElement.scrollWidth,
        };
      });
      expect(layout).toEqual({ fontSize, hero, scrollWidth: width });

      // Full-width embeds are 16:9 but never taller than the window; others use the Prismic height.
      const expected = slices('iframe').map((s) =>
        s.iframe_full_width ? Math.min(width * 0.5625, height) : s.iframe_height
      );
      await expect(async () => {
        const heights = await page
          .locator('#___gatsby iframe')
          .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
        expect(heights).toHaveLength(expected.length);
        heights.forEach((h, i) => expect(Math.abs(h - expected[i])).toBeLessThanOrEqual(1));
      }).toPass({ timeout: 5000 });
    });
  }
});
