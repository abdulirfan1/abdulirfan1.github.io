// Run with Node's test runner and Playwright available on NODE_PATH.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/experience.html', ['experience.html', 'text/html']],
  ['/certifications.html', ['certifications.html', 'text/html']],
  ['/assets/stayguide-dashboard.webp', ['assets/stayguide-dashboard.webp', 'image/webp']],
  ['/assets/stayguide-guest.webp', ['assets/stayguide-guest.webp', 'image/webp']],
  ['/assets/f1hub-desktop.webp', ['assets/f1hub-desktop.webp', 'image/webp']],
  ['/assets/f1hub-mobile.webp', ['assets/f1hub-mobile.webp', 'image/webp']],
  ['/assets/watchhub-desktop.webp', ['assets/watchhub-desktop.webp', 'image/webp']],
  ['/assets/watchhub-mobile.webp', ['assets/watchhub-mobile.webp', 'image/webp']],
  ['/favicon.ico', ['favicon.ico', 'image/x-icon']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/swarm.css', ['swarm.css', 'text/css']],
  ['/race.css', ['race.css', 'text/css']],
  ['/script.js', ['script.js', 'text/javascript']],
  ['/race-model.js', ['race-model.js', 'text/javascript']],
  ['/race.js', ['race.js', 'text/javascript']],
  ['/race-input.js', ['race-input.js', 'text/javascript']],
  ['/race-manual.js', ['race-manual.js', 'text/javascript']],
  ['/race-trial.js', ['race-trial.js', 'text/javascript']],
  ['/swarm.js', ['swarm.js', 'text/javascript']]
]);

let browser;
let server;
let home;

before(async () => {
  const channel = process.env.SWARM_BROWSER_CHANNEL;
  browser = await chromium.launch(channel ? { channel } : {});
  server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/notes/field-notes.html') {
      // A new page gets the swarm through the standard includes alone.
      response.writeHead(200, { 'Content-Type': 'text/html' }).end(`
        <!doctype html><html lang="en"><head>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <link rel="stylesheet" href="../styles.css" />
          <script src="../script.js"></script>
          <title>Field notes</title>
        </head><body><main>
          <h1>Field <em>notes</em></h1>
          <article style="min-height: 125vh"><p>First entry.</p></article>
          <article id="later"><h2>Later entry</h2><p>Second entry.</p></article>
        </main></body></html>
      `);
      return;
    }
    const asset = assets.get(path);
    if (!asset) {
      response.writeHead(404).end();
      return;
    }
    const [file, mime] = asset;
    const content = await readFile(join(__dirname, '..', file));
    response.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' }).end(content);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}/`;
});

after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
});

async function withPage(options, run) {
  const page = await browser.newPage(options);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && message.text().includes('attribute d:')) errors.push(message.text());
  });
  try {
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.context().close();
  }
}

const desktop = { viewport: { width: 1365, height: 850 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const state = page => page.locator('html').getAttribute('data-swarm');
const skip = page => page.getByRole('button', { name: 'Skip intro' });
const replay = page => page.getByRole('button', { name: 'Replay intro' });
const name = page => page.locator('.hero-name');
const car = page => page.locator('#f1-topdown');
const track = page => page.locator('.race-circuit');
const trackDash = page => track(page).locator('.race-track-surface').evaluate(node => getComputedStyle(node).strokeDasharray);
const opacity = (element) => element.evaluate(node => getComputedStyle(node).opacity);

async function visit(page, path = '') {
  await page.clock.install();
  await page.goto(home + path);
}

async function assertFinished(page) {
  await page.waitForFunction(() => !document.documentElement.dataset.swarm);
  assert.equal(await state(page), null);
  assert.equal(await page.locator('.swarm-canvas, [data-swarm-visible]').count(), 0);
  assert.equal(await page.locator('[style*="--swarm-"]').count(), 0);
  assert.equal(await skip(page).count(), 0);
  assert.equal(await opacity(page.locator('main h1').first()), '1');
}

test('autoplay constructs the actual navbar and hero, then hands off without a layout shift', async () => {
  await withPage(desktop, async page => {
    const start = Date.now();
    await page.clock.install({ time: start });
    await page.clock.pauseAt(start + 1000);
    await page.goto(home);
    assert.equal(await state(page), 'building');
    assert.ok(await skip(page).isVisible());
    const initial = await name(page).boundingBox();
    assert.equal(await opacity(name(page)), '0');
    assert.equal(await opacity(car(page)), '0');
    assert.equal(await opacity(track(page)), '0');

    await page.clock.runFor(2100);
    assert.equal(await opacity(page.locator('header')), '1');
    assert.match(await name(page).evaluate(node => node.style.getPropertyValue('--swarm-clip')), /^polygon/);
    assert.equal(await name(page).textContent(), 'Abdulrehman Irfan');
    assert.equal(await opacity(car(page)), '0');
    assert.match(await page.locator('#greeting-text').textContent(), /^Hi, I'm$/);

    await page.clock.runFor(2250);
    assert.equal(await opacity(track(page)), '1');
    assert.equal(await opacity(car(page)), '0');
    const firstDash = await trackDash(page);
    assert.match(firstDash, /^\d+(\.\d+)?px,/);
    await page.clock.runFor(500);
    assert.ok(parseFloat(await trackDash(page)) > parseFloat(firstDash));
    assert.equal(await opacity(car(page)), '0');

    await page.clock.runFor(1300);
    assert.equal(await trackDash(page), 'none');
    assert.equal(await opacity(track(page).locator('.race-track-markings')), '1');
    assert.equal(await page.locator('.hero-cta [data-swarm-part="button"][data-swarm-visible]').count(), 4);
    assert.equal(await page.locator('.hero-cta [data-swarm-label][data-swarm-visible]').count(), 4);
    assert.ok(Number(await opacity(car(page))) > 0);
    const parked = await car(page).evaluate(node => node.style.transform);
    await page.clock.runFor(1250);
    assert.equal(await state(page), 'scroll');
    assert.equal(await page.locator('.swarm-canvas, [data-swarm-part][data-swarm-visible]').count(), 0);
    assert.deepEqual(await name(page).boundingBox(), initial);
    assert.notEqual(await car(page).evaluate(node => node.style.transform), parked);
    await page.clock.resume();
    await page.mouse.move(1000, 350);
    await page.waitForFunction(() => document.querySelector('#hero').style.getPropertyValue('--glow-x') !== '');

    await page.reload();
    await assertFinished(page);
    assert.ok(await replay(page).isVisible());
  });
});

test('keyboard skip and repeatable manual replay restore focus and normal navigation', async () => {
  await withPage(desktop, async page => {
    await visit(page);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'swarm-skip');
    await page.keyboard.press('Enter');
    await assertFinished(page);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'nav-logo');

    await page.locator('footer').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('#nav-links .active'));
    await replay(page).click();
    assert.equal(await state(page), 'building');
    assert.equal(await page.locator('#nav-links .active').count(), 0);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'swarm-skip');
    await page.keyboard.press('Escape');
    await assertFinished(page);

    await replay(page).click();
    assert.equal(await page.locator('.swarm-canvas').count(), 1);
    await page.clock.runFor(4350);
    assert.notEqual(await trackDash(page), 'none');
    await skip(page).click();
    await assertFinished(page);
    assert.equal(await trackDash(page), 'none');
    assert.equal(await opacity(track(page)), '1');
    await page.locator('.hero-cta a[href="experience.html"]').click();
    await page.waitForURL('**/experience.html');
    await replay(page).waitFor({ state: 'visible' });
    assert.equal(await state(page), 'building');
    await page.goBack();
    await assertFinished(page);
  });
});

test('mobile places the actual hamburger and four buttons, and ordinary links still work', async () => {
  await withPage(phone, async page => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async value => { window.testClipboard = value; } }
      });
    });
    await visit(page);
    await page.clock.runFor(1600);
    assert.equal(await opacity(page.locator('.nav-toggle')), '1');
    assert.equal(await page.locator('.nav-links').evaluate(node => getComputedStyle(node).visibility), 'hidden');
    await page.clock.runFor(1750);
    assert.equal(await track(page).getAttribute('viewBox'), '0 0 380 194');
    assert.equal(await opacity(track(page)), '1');
    assert.match(await trackDash(page), /^\d+(\.\d+)?px,/);
    assert.equal(await opacity(car(page)), '0');
    await page.clock.runFor(2300);
    assert.equal(await state(page), 'scroll');
    assert.equal(await trackDash(page), 'none');

    const menu = page.getByRole('button', { name: 'Toggle navigation' });
    await menu.click();
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    await page.locator('#nav-links a[href="#projects"]').click();
    await page.waitForURL('**/#projects');
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#projects .project-card')).opacity === '1');
    assert.equal(await state(page), 'scroll');
    assert.equal(await opacity(page.locator('#contact h2')), '0');

    await page.locator('a[href="#hero"]').click();
    const contact = page.getByRole('button', { name: 'Get In Touch' });
    await contact.click();
    assert.equal(await contact.getAttribute('aria-expanded'), 'true');
    const copy = page.getByRole('menuitem', { name: 'Copy Email' });
    const email = await copy.getAttribute('data-copy');
    assert.equal(email, 'contact@abdulirfan.com');
    assert.equal(await page.locator('#contact a[href^="mailto:"] span').last().textContent(), email);
    assert.equal(await page.locator('#contact a[href^="mailto:"]').getAttribute('href'), `mailto:${email}`);
    assert.equal(await page.locator('a[href^="tel:"], [data-label="Phone"]').count(), 0);
    await copy.click();
    await page.locator('.copy-toast.show').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => window.testClipboard), email);
  });
});

async function jumpTo(page, selector, inset = 112) {
  await page.evaluate(({ selector, inset }) => {
    const element = document.querySelector(selector);
    window.scrollTo({ top: scrollY + element.getBoundingClientRect().top - inset, behavior: 'instant' });
    // Deliver the scroll before advancing the JavaScript clock. The browser
    // compositor can otherwise post its scroll event after the clock advances.
    window.dispatchEvent(new Event('scroll'));
  }, { selector, inset });
  await page.clock.runFor(65);
}

test('only viewport content is built and scroll waves sleep between sections', async () => {
  await withPage(desktop, async page => {
    await visit(page);
    await page.clock.runFor(10000);
    const aboutTitle = page.locator('#about h2');
    const firstProject = page.locator('.project-card').first();
    assert.equal(await state(page), 'scroll');
    assert.equal(await opacity(aboutTitle), '0');
    assert.equal(await opacity(firstProject), '0');
    assert.equal(await page.locator('.swarm-canvas').count(), 0);

    await jumpTo(page, '#about h2', 330);
    await page.clock.runFor(300);
    assert.match(await aboutTitle.evaluate(node => node.style.getPropertyValue('--swarm-clip')), /^polygon/);
    assert.equal(await page.locator('.swarm-canvas').count(), 1);
    await page.clock.runFor(2500);
    assert.equal(await opacity(aboutTitle), '1');
    assert.equal(await opacity(page.locator('.about-details')), '1');
    assert.equal(await opacity(firstProject), '0');
    await page.clock.runFor(2700);
    assert.equal(await page.locator('.swarm-canvas').count(), 0);

    await jumpTo(page, '#projects h2');
    await page.clock.runFor(1400);
    assert.equal(await firstProject.locator('h3').textContent(), 'StayGuide');
    assert.equal(await opacity(firstProject), '1');
    assert.equal(await opacity(aboutTitle), '1');
    assert.equal(await opacity(page.locator('#contact h2')), '0');

    await replay(page).click();
    assert.equal(await state(page), 'building');
    assert.equal(await opacity(aboutTitle), '0');
    assert.equal(await page.evaluate(() => scrollY), 0);
  });
});

test('a fast jump clears passed content and completes the last visible wave', async () => {
  await withPage({ viewport: { ...desktop.viewport, height: 740 } }, async page => {
    await visit(page);
    await jumpTo(page, '#about h2');
    await page.clock.runFor(330);
    assert.equal(await page.locator('.swarm-canvas').count(), 1);
    await jumpTo(page, '#contact h2');
    const projectParts = page.locator('.project-card, .project-card [data-swarm-scroll]');
    for (const part of await projectParts.all()) {
      assert.equal(await opacity(part), '1');
      assert.equal(await part.evaluate(node => node.style.getPropertyValue('--swarm-clip')), '');
    }
    await page.clock.runFor(1500);
    await assertFinished(page);
    assert.equal(await opacity(page.locator('#contact .contact-item').first()), '1');
    await jumpTo(page, '#about h2');
    assert.equal(await page.locator('.swarm-canvas').count(), 0);
  });
});

test('a phone clears passed project details while its card is still being built', async () => {
  await withPage(phone, async page => {
    await visit(page);
    await page.clock.runFor(10000);
    const tags = page.locator('.project-card--stayguide .project-tags');
    await jumpTo(page, '#projects h2', 185);
    assert.equal(await page.locator('.swarm-canvas').count(), 1);
    assert.equal(await opacity(tags), '0');

    await jumpTo(page, '.project-card--stayguide .project-links', 50);
    assert.equal(await state(page), 'scroll');
    assert.equal(await page.locator('.swarm-canvas').count(), 1);
    assert.equal(await opacity(tags), '1');
    assert.equal(await tags.evaluate(node => node.style.getPropertyValue('--swarm-clip')), '');
  });
});

test('workers pick up the next section when part of the old wave is still visible', async () => {
  await withPage(desktop, async page => {
    await visit(page);
    await page.clock.runFor(10000);
    await jumpTo(page, '#about h2');
    await page.clock.runFor(270);
    const aboutTitle = page.locator('#about h2');
    assert.match(await aboutTitle.evaluate(node => node.style.getPropertyValue('--swarm-clip')), /^polygon/);
    const skill = page.locator('#skills .skill-group').last();
    assert.equal(await opacity(skill), '0');

    await jumpTo(page, '#skills h2', 96);
    await page.clock.runFor(650);
    assert.equal(await aboutTitle.evaluate(node => node.style.getPropertyValue('--swarm-clip')), '');
    assert.equal(await opacity(skill), '1');
    assert.equal(await opacity(page.locator('#contact h2')), '0');
  });
});

test('scrolling past the hero hands off immediately during the opening', async () => {
  await withPage(desktop, async page => {
    await visit(page);
    assert.equal(await state(page), 'building');
    await jumpTo(page, '#skills h2');
    assert.equal(await state(page), 'scroll');
    assert.equal(await opacity(name(page)), '1');
    await page.clock.runFor(300);
    assert.match(await page.locator('#skills h2').evaluate(node => node.style.getPropertyValue('--swarm-clip')), /^polygon/);
  });
});

test('a height change on mobile keeps the remaining scroll build armed', async () => {
  await withPage(phone, async page => {
    await visit(page);
    await jumpTo(page, '#about h2');
    await page.setViewportSize({ width: 390, height: 780 });
    await page.clock.runFor(2300);
    assert.equal(await state(page), 'scroll');
    assert.equal(await opacity(page.locator('#about h2')), '1');
    assert.equal(await opacity(page.locator('#projects h2')), '0');
  });
});

test('the replay button stays in the lower-right corner and responds to hover', async () => {
  await withPage(desktop, async page => {
    await visit(page);
    const button = replay(page);
    const original = await button.boundingBox();
    assert.equal(desktop.viewport.width - original.x - original.width, 16);
    assert.equal(desktop.viewport.height - original.y - original.height, 16);
    await button.hover();
    await page.waitForFunction(() => {
      const button = document.querySelector('.swarm-replay');
      return new DOMMatrix(getComputedStyle(button, '::before').transform).m42 <= -2.9;
    });
    assert.deepEqual(await button.boundingBox(), original);
    assert.equal(await opacity(button.locator('span')), '1');
    await jumpTo(page, '#about h2');
    assert.equal((await button.boundingBox()).x, original.x);
  });
});

test('deep links open the destination without waiting for construction', async () => {
  await withPage(desktop, async page => {
    await visit(page, '#projects');
    await assertFinished(page);
    await page.goto(home + 'certifications.html#certificate');
    await assertFinished(page);
    await page.locator('a[href="index.html#hero"]').click();
    await page.waitForURL('**/index.html#hero');
    await assertFinished(page);
  });
});

test('work experience builds its visible cards and waits for later roles', async () => {
  await withPage(phone, async page => {
    await visit(page, 'experience.html');
    assert.equal(await state(page), 'building');
    assert.equal(await opacity(page.locator('main h1')), '0');
    const cards = page.locator('main article');
    const initial = await cards.first().boundingBox();
    await page.clock.runFor(2000);
    assert.equal(await state(page), 'scroll');
    assert.equal(await opacity(cards.first()), '1');
    assert.equal(await opacity(cards.last()), '0');
    assert.deepEqual(await cards.first().boundingBox(), initial);

    await jumpTo(page, 'main article:last-child');
    await page.clock.runFor(1400);
    assert.equal(await opacity(cards.last()), '1');
    assert.equal(await page.locator('[aria-current="page"]').textContent(), 'Work Experience');

    await page.reload();
    await assertFinished(page);
    assert.ok(await replay(page).isVisible());
  });
});

test('card copy advances glyph by glyph after the shell is placed', async () => {
  await withPage(desktop, async page => {
    await visit(page, 'experience.html');
    const article = page.locator('main article').first();
    const bullet = article.locator('li').first();
    const fullText = await bullet.textContent();
    const selector = 'main article:first-child li:first-child';
    const mask = element => element.evaluate(node => node.style.getPropertyValue('--swarm-clip'));
    assert.equal(await opacity(bullet), '0');
    await page.waitForFunction(selector => document.querySelector(selector).style.getPropertyValue('--swarm-clip').startsWith('polygon'),
      selector);
    const first = await mask(bullet);
    assert.match(first, /^polygon/);
    assert.equal(await mask(article), '');
    await page.waitForFunction(({ selector, first }) => {
      const clip = document.querySelector(selector).style.getPropertyValue('--swarm-clip');
      return clip.startsWith('polygon') && clip !== first;
    }, { selector, first });
    assert.equal(await bullet.textContent(), fullText);

    await page.clock.runFor(3500);
    assert.equal(await mask(bullet), '');
    assert.equal(await opacity(bullet), '1');
  });
});

test('a short scroll keeps the hero building instead of cutting to its finished state', async () => {
  await withPage(desktop, async page => {
    await visit(page);
    await page.clock.runFor(500);
    await page.evaluate(() => {
      window.scrollTo({ top: 92, behavior: 'instant' });
      window.dispatchEvent(new Event('scroll'));
    });
    await page.clock.runFor(110);
    assert.equal(await state(page), 'building');
    assert.equal(await opacity(name(page)), '0');
    assert.equal(await page.locator('.swarm-canvas').count(), 1);

    await jumpTo(page, '#about h2');
    await page.clock.runFor(500);
    assert.ok(await page.locator('#about h2').evaluate(node => node.hasAttribute('data-swarm-visible')));
    await page.clock.runFor(2600);
    assert.equal(await state(page), 'scroll');
    assert.equal(await opacity(name(page)), '1');
  });
});

test('certifications has its own first visit and replays on the same page', async () => {
  const shortPhone = { ...phone, viewport: { width: 390, height: 450 } };
  await withPage(shortPhone, async page => {
    await visit(page, 'experience.html');
    await skip(page).click();
    await page.goto(home + 'certifications.html');
    assert.equal(await state(page), 'building');
    await page.clock.runFor(1900);
    assert.equal(await opacity(page.locator('main article').first()), '1');
    assert.equal(await opacity(page.locator('main article').last()), '0');

    await jumpTo(page, 'main article:last-child');
    await page.clock.runFor(1200);
    assert.equal(await opacity(page.locator('main article').last()), '1');

    await replay(page).click();
    assert.equal(await state(page), 'building');
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.ok(page.url().endsWith('/certifications.html'));
    await page.keyboard.press('Escape');
    await assertFinished(page);
  });
});

test('a new nested page gets scroll construction from the shared CSS and script', async () => {
  await withPage(desktop, async page => {
    await visit(page, 'notes/field-notes.html');
    await page.clock.runFor(1300);
    assert.equal(await state(page), 'scroll');
    assert.equal(await opacity(page.locator('h1')), '1');
    assert.equal(await page.locator('h1 em').textContent(), 'notes');
    assert.equal(await opacity(page.locator('#later')), '0');
    await jumpTo(page, '#later');
    await page.clock.runFor(1200);
    await assertFinished(page);
    assert.equal(await opacity(page.locator('#later')), '1');
  });
});

test('scrolling during the opening hands off to scroll mode, and resize and motion changes release all content', async () => {
  await withPage(desktop, async page => {
    await visit(page);
    await page.mouse.wheel(0, 750);
    await page.waitForFunction(() => document.documentElement.dataset.swarm === 'scroll');
    assert.ok(await page.evaluate(() => scrollY > 0));
    assert.equal(await opacity(name(page)), '1');
    assert.equal(await opacity(page.locator('#contact .section-title')), '0');

    await replay(page).click();
    await page.setViewportSize({ width: 768, height: 820 });
    await assertFinished(page);

    await replay(page).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await assertFinished(page);
    assert.equal(await replay(page).count(), 0);
    assert.equal(await page.locator('#greeting-text').textContent(), "Hi, I'm");
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await replay(page).waitFor({ state: 'visible' });
  });
});

test('reduced motion bypasses autoplay on a fresh visit', async () => {
  await withPage({ ...desktop, reducedMotion: 'reduce' }, async page => {
    await visit(page);
    await assertFinished(page);
    assert.equal(await replay(page).count(), 0);
    const parked = await car(page).evaluate(node => node.style.transform);
    await page.clock.runFor(1250);
    assert.equal(await car(page).evaluate(node => node.style.transform), parked);
  });
});

test('missing or unusable animation assets always reveal the original page', async () => {
  for (const asset of ['swarm.js', 'swarm.css']) {
    await withPage(desktop, async page => {
      await page.route(`**/${asset}`, route => route.abort());
      await visit(page);
      await page.clock.runFor(1000);
      await assertFinished(page);
      await page.clock.runFor(1000);
      assert.ok((await page.locator('#greeting-text').textContent()).length > 0);
    });
  }
  await withPage(desktop, async page => {
    await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    await visit(page);
    await assertFinished(page);
  });
  await withPage(desktop, async page => {
    await page.addInitScript(() => {
      CanvasRenderingContext2D.prototype.clearRect = () => { throw new Error('paint failed'); };
    });
    await visit(page);
    await page.clock.runFor(50);
    await assertFinished(page);
  });
});

test('skip works while the animation engine is still downloading', async () => {
  await withPage(desktop, async page => {
    let releaseScript;
    const blocked = new Promise(resolve => { releaseScript = resolve; });
    await page.route('**/swarm.js', async route => {
      await blocked;
      await route.continue();
    });
    try {
      await page.clock.install();
      await page.goto(home, { waitUntil: 'commit' });
      await skip(page).click();
      await assertFinished(page);
    } finally {
      releaseScript();
      await page.waitForLoadState();
    }
    await assertFinished(page);
  });
});

test('a phone still has native navigation and a contact link with scripting disabled', async () => {
  await withPage({ ...phone, javaScriptEnabled: false }, async page => {
    await page.goto(home);
    assert.equal(await state(page), null);
    assert.equal(await skip(page).count(), 0);
    assert.equal(await replay(page).count(), 0);
    assert.ok(await name(page).isVisible());
    assert.ok(await page.locator('#nav-links a[href="experience.html"]').isVisible());
    assert.ok(await page.getByRole('link', { name: 'Get In Touch' }).isVisible());
    assert.equal(await page.getByRole('complementary', { name: 'Simulated racing telemetry' }).isVisible(), false);
  });
});

const raceValue = (page, name) => page.locator(`[data-race="${name}"]`).textContent();
const racePose = page => car(page).evaluate(node => node.style.transform);
const raceControl = (page, action) => page.getByRole('button', { name: `${action} racing simulation` });

test('both circuits brake before bends, steer, shift, gate DRS and time continuous laps', async () => {
  await withPage(desktop, async page => {
    await visit(page, '#hero');
    const results = await page.evaluate(() => {
      const { layouts, createCircuit, createDrive, advanceDrive } = portfolioRace;
      return Object.values(layouts).map(layout => {
        const circuit = createCircuit(document.querySelector('#race-line').cloneNode(), layout);
        return [60, 120].map(hz => {
          const drive = createDrive();
          const gears = new Set();
          const sectors = new Set();
          const laps = [];
          let opensDRS = false;
          let drsOutsideZone = false;
          let brakesOnApproach = false;
          let maxHeadingChange = 0;
          let maxSteering = 0;
          let fastest = 0;
          let slowestCorner = Infinity;
          while (drive.lap < 3 && drive.elapsed < 75) {
            const before = circuit.position(drive.distance);
            const lap = drive.lap;
            advanceDrive(drive, circuit, 1 / hz);
            const after = circuit.position(drive.distance);
            gears.add(drive.gear);
            sectors.add(circuit.sector(drive.distance));
            opensDRS ||= drive.drs;
            drsOutsideZone ||= drive.drs && !circuit.canOpenDRS(drive.distance);
            const ahead = circuit.position(drive.distance + 32);
            brakesOnApproach ||= Math.abs(after.curvature) < 0.01 &&
              Math.abs(ahead.curvature) > 0.02 && drive.brake > 0.12;
            maxHeadingChange = Math.max(maxHeadingChange, Math.abs((after.angle - before.angle + 540) % 360 - 180));
            maxSteering = Math.max(maxSteering, Math.abs(drive.steering));
            fastest = Math.max(fastest, drive.speed);
            if (Math.abs(after.curvature) > 0.025) slowestCorner = Math.min(slowestCorner, drive.speed);
            if (drive.lap !== lap) laps.push({ best: drive.bestTime, clock: drive.lapTime });
          }
          return {
            gears: gears.size, sectors: [...sectors], opensDRS, drsOutsideZone, brakesOnApproach,
            maxHeadingChange, maxSteering, fastest, slowestCorner, laps
          };
        });
      });
    });
    for (const frames of results) {
      for (const run of frames) {
        assert.ok(run.gears >= 4);
        assert.deepEqual(run.sectors, [1, 2, 3]);
        assert.ok(run.opensDRS && !run.drsOutsideZone);
        assert.ok(run.brakesOnApproach);
        assert.ok(run.maxSteering > 10 && run.maxHeadingChange < 3);
        assert.ok(run.fastest > 2 * run.slowestCorner);
        assert.equal(run.laps.length, 2);
        assert.ok(run.laps[1].best < run.laps[0].best);
        assert.ok(run.laps.every(lap => lap.clock >= 0 && lap.clock <= 1 / 60));
      }
      assert.ok(Math.abs(frames[0].laps[1].best - frames[1].laps[1].best) < 0.03);
    }
  });
});

test('the car and telemetry advance together, including DRS, trail, sectors and best lap', async () => {
  await withPage(desktop, async page => {
    await visit(page, '#hero');
    const parked = await racePose(page);
    await page.clock.runFor(3000);
    assert.notEqual(await racePose(page), parked);
    assert.ok(Number(await raceValue(page, 'speed')) > 100);
    assert.ok(Number(await raceValue(page, 'gear')) > 1);
    assert.equal(await raceValue(page, 'drs'), 'Open');
    assert.match(await page.locator('.race-flap').getAttribute('transform'), /scale\(0\.[3-5]/);
    assert.ok(await page.locator('.race-trail path[d]').count() > 0);
    assert.match(await page.locator('.race-graph-line').getAttribute('d'), /^M.*L/);
    await page.clock.runFor(2600);
    assert.equal(await raceValue(page, 'drs'), 'Off');
    assert.notEqual(await page.locator('.race-steering').first().getAttribute('transform'), 'rotate(0.0)');
    await page.clock.runFor(4000);
    assert.equal(await raceValue(page, 'sector'), '2');
    for (let i = 0; i < 26 && await raceValue(page, 'lap') === '01'; i++) await page.clock.runFor(1000);
    assert.equal(await raceValue(page, 'lap'), '02');
    assert.match(await raceValue(page, 'best'), /^0:[2-3]\d\.\d{3}$/);
    assert.match(await raceValue(page, 'time'), /^0:0[01]\.\d{3}$/);
    const raceLink = page.locator('.race-telemetry').getByRole('link', { name: 'F1Hub' });
    assert.equal(await raceLink.getAttribute('href'), 'https://f1-hub-test.vercel.app/');
  });
});

test('viewport, tab visibility and accessible controls preserve the paused simulation', async () => {
  await withPage(desktop, async page => {
    await page.addInitScript(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => Boolean(window.testTabHidden) });
    });
    await visit(page, '#hero');
    await page.clock.runFor(2300);
    await raceControl(page, 'Pause').focus();
    await page.keyboard.press('Enter');
    await raceControl(page, 'Resume').waitFor();
    const time = await raceValue(page, 'time');
    const parked = await racePose(page);
    await page.clock.runFor(1000);
    assert.equal(await racePose(page), parked);
    assert.equal(await raceValue(page, 'time'), time);

    for (const viewport of [{ width: 820, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      const viewBox = viewport.width === 390 ? '0 0 380 194' : '0 0 560 338';
      await page.waitForFunction(box => document.querySelector('.race-circuit').getAttribute('viewBox') === box,
        viewBox, { polling: 25 });
      assert.equal(await raceValue(page, 'time'), time);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
      const copy = await page.locator('.hero-copy').boundingBox();
      const circuit = await page.locator('.race-scene').boundingBox();
      assert.ok(circuit.y > copy.y + copy.height);
    }
    assert.equal(await page.locator('.race-graph').isVisible(), false);
    await raceControl(page, 'Resume').click();
    await page.clock.runFor(500);
    assert.notEqual(await raceValue(page, 'time'), time);

    const scrollRace = visible => page.evaluate(inView => new Promise(resolve => {
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting !== inView) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(document.querySelector('.race-stage'));
      const top = inView ? 0 : scrollY + document.querySelector('#skills').getBoundingClientRect().top;
      window.scrollTo({ top, behavior: 'instant' });
    }), visible);
    await scrollRace(false);
    const offscreen = await racePose(page);
    await page.clock.runFor(500);
    assert.equal(await racePose(page), offscreen);
    await scrollRace(true);
    await page.clock.runFor(400);
    assert.notEqual(await racePose(page), offscreen);

    const setHidden = hidden => page.evaluate(value => {
      window.testTabHidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await setHidden(true);
    const hidden = await racePose(page);
    await page.clock.runFor(500);
    assert.equal(await racePose(page), hidden);
    await setHidden(false);
    await page.clock.runFor(500);
    assert.notEqual(await racePose(page), hidden);
  });
});

test('reduced motion parks the race until the visitor opts in', async () => {
  await withPage({ ...phone, reducedMotion: 'reduce' }, async page => {
    await visit(page);
    await raceControl(page, 'Resume').waitFor();
    const parked = await racePose(page);
    await page.clock.runFor(1500);
    assert.equal(await racePose(page), parked);
    assert.equal(await raceValue(page, 'time'), '0:00.000');
    await raceControl(page, 'Resume').click();
    await page.clock.runFor(500);
    assert.notEqual(await racePose(page), parked);
    assert.equal(await page.locator('.race-trail').isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await replay(page).waitFor({ state: 'visible' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await raceControl(page, 'Resume').waitFor();
    const stopped = await racePose(page);
    await page.clock.runFor(500);
    assert.equal(await racePose(page), stopped);
  });
});

test('manual steering, braking and DRS use the focused circuit and Escape restores autopilot', async () => {
  await withPage(desktop, async page => {
    await visit(page, '#hero');
    await raceControl(page, 'Pause').click();
    const autopilotPose = await racePose(page);
    await page.getByRole('button', { name: 'Drive manually' }).click();
    const scene = page.getByRole('group', { name: 'Driving circuit' });
    assert.ok(await scene.evaluate(node => node === document.activeElement));
    assert.equal(await raceValue(page, 'time'), '0:00.000');

    await page.keyboard.down('w');
    await page.clock.runFor(2450);
    assert.ok(Number(await raceValue(page, 'speed')) > 100);
    assert.ok(Number(await raceValue(page, 'gear')) > 1);
    assert.equal(await raceValue(page, 'drs'), 'Ready');
    await page.keyboard.press('Space');
    await page.clock.runFor(150);
    assert.equal(await raceValue(page, 'drs'), 'Open');
    assert.ok(await page.locator('.race-shift-lights [data-lit]').count() > 0);

    const fast = Number(await raceValue(page, 'speed'));
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('ArrowRight');
    await page.clock.runFor(390);
    assert.ok(parseInt(await raceValue(page, 'brake'), 10) > 70);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('ArrowDown');
    await page.keyboard.up('w');
    assert.ok(Number(await raceValue(page, 'speed')) < fast);
    assert.equal(await raceValue(page, 'drs'), 'Off');
    assert.match(await racePose(page), /rotate\([1-9]/);

    const restart = page.getByRole('button', { name: 'Restart session' });
    await restart.focus();
    const parked = await racePose(page);
    await page.keyboard.down('w');
    await page.clock.runFor(500);
    await page.keyboard.up('w');
    assert.equal(await racePose(page), parked);
    assert.equal(await raceValue(page, 'status'), 'Focus the circuit to drive');

    await restart.click();
    assert.equal(await raceValue(page, 'speed'), '0');
    assert.equal(await raceValue(page, 'time'), '0:00.000');
    await page.keyboard.press('Escape');
    assert.equal(await racePose(page), autopilotPose);
    assert.ok(await raceControl(page, 'Resume').isVisible());
    assert.ok(await page.getByRole('button', { name: 'Drive manually' }).evaluate(node => node === document.activeElement));
  });
});

test('free driving can complete legal laps, while leaving the road and skipping gates invalidate the run', async () => {
  await withPage(desktop, async page => {
    await visit(page, '#hero');
    const runs = await page.evaluate(() => {
      const { layouts, createCircuit } = portfolioRace;
      const { createCourse, createManualDrive, advanceManual } = portfolioRaceManual;
      const { createSession, advanceTiming, saveBest, loadBest, deltaAt } = portfolioRaceTrial;
      const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

      return Object.values(layouts).map(layout => {
        const circuit = createCircuit(document.querySelector('#race-line').cloneNode(), layout);
        const course = createCourse(circuit, layout);
        const width = layout.width * 0.108;
        const driver = createManualDrive(course, width, null);
        const dt = 1 / 60;
        // Drive the free-moving car with test inputs and verify it passes every gate in order.
        while (driver.elapsed < 80 && driver.session.lap === 1) {
          const distance = driver.track.center?.distance;
          if (distance == null) break;
          const goal = circuit.position(distance + 9 + 0.2 * driver.speed);
          const angle = Math.atan2(goal.y - driver.y, goal.x - driver.x) - driver.heading;
          const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
          const target = Math.min(24, circuit.speedLimit(distance + 14) * 0.66);
          advanceManual(driver, course, {
            throttle: clamp((target - driver.speed) * 0.29 + 0.13, 0, 1),
            brake: clamp((driver.speed - target) * 0.32, 0, 1),
            steer: clamp(turn * 2.2, -1, 1)
          }, dt);
        }

        const offRoad = createManualDrive(course, width, null);
        let roadPeak = 0;
        let offRoadSpeed;
        for (let i = 0; i < 9 * 60; i++) {
          advanceManual(offRoad, course, { throttle: 1, brake: 0, steer: 0 }, dt);
          if (offRoad.track.surface === 'track') roadPeak = Math.max(roadPeak, offRoad.speed);
          if (offRoad.track.wheels === 0) offRoadSpeed = offRoad.speed;
        }

        const skipped = createSession(null);
        const before = circuit.position(circuit.length - 1);
        const after = { ...circuit.position(1), track: { wheels: 4 } };
        advanceTiming(skipped, course.timing, before, after, dt);
        advanceTiming(skipped, course.timing, before, after, dt);
        const session = driver.session;
        if (session.personalBest) saveBest(course.timing, session.personalBest);
        return {
          legal: session.lastValid, time: session.bestTime, splits: session.lastSplits,
          delta: deltaAt(session, course.timing, driver.track.center?.distance),
          record: loadBest(course.timing)?.time, recordKey: course.timing.recordKey,
          limits: offRoad.session.invalid, roadPeak, offRoadSpeed, skipped: skipped.lastValid
        };
      });
    });
    for (const run of runs) {
      assert.equal(run.legal, true);
      assert.equal(run.record, run.time);
      assert.ok(run.splits.every(split => split > 0));
      assert.ok(Math.abs(run.splits.reduce((a, b) => a + b) - run.time) < 0.005);
      assert.ok(Number.isFinite(run.delta));
      assert.equal(run.limits, true);
      assert.ok(run.offRoadSpeed < run.roadPeak);
      assert.equal(run.skipped, false);
    }
    assert.notEqual(runs[0].recordKey, runs[1].recordKey);
    await page.reload();
    assert.equal(await raceValue(page, 'best'), '—');
    await page.getByRole('button', { name: 'Drive manually' }).click();
    assert.match(await raceValue(page, 'personal'), /^0:\d{2}\.\d{3}$/);
  });
});

test('mobile driving supports simultaneous touch controls and returns to a compact autopilot', async () => {
  await withPage({ ...phone, reducedMotion: 'reduce' }, async page => {
    await visit(page, '#hero');
    assert.equal(await page.locator('.race-touch').isVisible(), false);
    await page.getByRole('button', { name: 'Drive manually' }).tap();
    assert.ok(await page.locator('.race-touch').isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), phone.viewport.width);

    const client = await page.context().newCDPSession(page);
    const point = async (action, id) => {
      const { x, y, width, height } = await page.locator(`[data-race-input=${action}]`).boundingBox();
      return { id, x: x + width / 2, y: y + height / 2 };
    };
    const pedal = await point('throttle', 1);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pedal] });
    await page.clock.runFor(900);
    assert.ok(Number(await raceValue(page, 'speed')) > 20);
    const straight = await racePose(page);
    const steering = await point('right', 2);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pedal, steering] });
    await page.clock.runFor(260);
    assert.notEqual(await racePose(page), straight);
    assert.match(await racePose(page), /rotate\([1-9]/);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    await page.getByRole('button', { name: 'Return to autopilot' }).tap();
    assert.equal(await page.locator('.race-touch').isVisible(), false);
    assert.ok(await raceControl(page, 'Resume').isVisible());
  });
});
