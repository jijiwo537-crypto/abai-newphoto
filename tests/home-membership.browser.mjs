import assert from 'node:assert/strict';
import { webkit } from '@playwright/test';

const browser = await webkit.launch();
const url = new URL(process.env.ABAI_TEST_URL ?? 'http://127.0.0.1:46809/');
try {
  for (const [width, height, reduce] of [[390, 844, 'no-preference'], [320, 568, 'reduce']]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: reduce });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
    await page.goto(url.href);
    const tiles = page.locator('button[data-home-tile]');
    await tiles.last().waitFor({ state: 'visible' });
    assert.equal(await tiles.count(), 8);
    for (const tile of await tiles.all()) {
      await tile.scrollIntoViewIfNeeded();
      const paint = () => tile.evaluate(button => {
        const s = getComputedStyle(button);
        return [s.webkitTapHighlightColor, getComputedStyle(button.querySelector('span')).webkitTapHighlightColor, s.backgroundColor, s.filter];
      });
      const before = await paint();
      assert.deepEqual(before.slice(0, 2), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
      const box = await tile.boundingBox();
      assert.ok(box);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      assert.deepEqual(await paint(), before);
      await page.mouse.move(0, 0);
      await page.mouse.up();
    }
    const nav = page.getByRole('navigation', { name: '主導覽' });
    await nav.getByRole('button', { name: '我的', exact: true }).click();
    const explore = page.getByRole('button', { name: '方案詳情' });
    const open = () => explore.click();
    await open();
    const dialog = page.getByRole('dialog', { name: '方案詳情' });
    await dialog.waitFor({ state: 'visible' });
    assert.equal(await dialog.evaluate(el => el.matches(':modal')), true);
    const amounts = dialog.locator('.abai-plan-unlock-value');
    const pricesSection = dialog.locator('.abai-plan-options');
    const freeValues = dialog.locator('.abai-plan-free-value');
    const referenceStrike = () => amounts.first().evaluate(n => new DOMMatrixReadOnly(getComputedStyle(n, '::after').transform).a);
    const freeOpacity = () => freeValues.first().evaluate(n => Number(getComputedStyle(n).opacity));
    assert.deepEqual(await freeValues.allTextContents(), ['NT$0', 'NT$0']);
    assert.deepEqual(await amounts.allTextContents(), ['NT$149', 'NT$990']);
    if (reduce !== 'reduce') {
      assert.equal(await dialog.locator('.abai-plan-footer button').innerText(), '免費解鎖終身會員');
      assert.equal(await dialog.locator('.abai-plan-footer button').isDisabled(), false);
      const firstY = await dialog.locator('.abai-plan-screen').evaluate(el => el.getBoundingClientRect().y);
      assert.ok(firstY > 0, 'entry should begin below its final position');
      assert.equal(await pricesSection.getAttribute('data-price-stage'), 'before');
      assert.equal(await referenceStrike(), 0);
      assert.equal(await freeOpacity(), 0);
    }
    await page.waitForFunction(() => document.querySelector('.abai-plan-screen')?.getBoundingClientRect().y === 0);
    assert.deepEqual(await amounts.allTextContents(), ['NT$149', 'NT$990']);
    if (reduce !== 'reduce') {
      await pricesSection.locator('xpath=self::*[@data-price-stage="reveal"]').waitFor({state:'attached'});
      const clocks = await pricesSection.evaluate(panel => {
        const line = getComputedStyle(panel.querySelector('.abai-plan-unlock-value'), '::after');
        const zero = getComputedStyle(panel.querySelector('.abai-plan-free-value'));
        return [line.animationDelay, line.animationDuration, zero.animationDelay, zero.animationDuration];
      });
      assert.deepEqual(clocks, ['0.65s', '0.38s', '1.12s', '0.16s']);
      assert.equal(await referenceStrike(), 0);
      assert.equal(await freeOpacity(), 0);
      await page.waitForFunction(() => {
        const n = document.querySelector('.abai-plan-unlock-value');
        const zero = document.querySelector('.abai-plan-free-value');
        const strike = new DOMMatrixReadOnly(getComputedStyle(n, '::after').transform).a;
        return strike > 0 && strike < 1 && Number(getComputedStyle(zero).opacity) === 0;
      });
      await page.waitForFunction(() => {
        const n = document.querySelector('.abai-plan-unlock-value');
        const zero = document.querySelector('.abai-plan-free-value');
        const strike = new DOMMatrixReadOnly(getComputedStyle(n, '::after').transform).a;
        return strike === 1 && Number(getComputedStyle(zero).opacity) === 0;
      });
    }
    await pricesSection.locator('xpath=self::*[@data-price-stage="complete"]').waitFor({state:'attached'});
    assert.equal(await referenceStrike(), 1);
    assert.equal(await freeOpacity(), 1);
    assert.equal(await freeValues.first().evaluate(n => getComputedStyle(n).transform), 'none');
    const geometry = await dialog.boundingBox();
    assert.deepEqual(geometry, { x: 0, y: 0, width, height });
    assert.equal(await nav.isVisible(), false);
    assert.equal(await dialog.getByRole('heading', {name:'ABAI Pro',exact:true}).count(), 1);
    assert.equal(await dialog.locator('.abai-plan-features li').count(), 3);
    assert.equal(await dialog.getByRole('button', {name:'免費',exact:true}).count(), 0);
    const footer = dialog.locator('.abai-plan-footer');
    const footerY = (await footer.boundingBox()).y;
    assert.equal(await footer.evaluate(el => getComputedStyle(el).paddingBottom), '34px');
    assert.equal(await footer.locator('#abai-plan-payment-note').evaluate(el => getComputedStyle(el).fontSize), '11px');
    const initialCTA = await footer.getByRole('button').boundingBox();
    assert.ok(Math.abs(height - initialCTA.y - initialCTA.height - 56.3) < .5);
    const position = async () => (await dialog.locator('#abai-plan-name').boundingBox()).y;
    const titleTop = await position();
    const checkTitleType = async () => {
      const font = await dialog.locator('#abai-plan-name').evaluate(el => {
        const css = getComputedStyle(el);
        return { size: parseFloat(css.fontSize), weight: css.fontWeight, tracking: css.letterSpacing, spacing: parseFloat(css.wordSpacing) };
      });
      assert.ok(font.size >= 30 && font.size <= 35 && font.weight === '600' && font.tracking === 'normal' && font.spacing > 0);
    };
    await checkTitleType();
    const assertEvenGaps = async () => {
      const gaps = await dialog.locator('.abai-plan-content').evaluate(panel => {
        const rect = selector => panel.querySelector(selector).getBoundingClientRect();
        return [
          rect('li:first-child').top - rect('h2').bottom,
          rect('.abai-plan-status').top - rect('li:last-child').bottom,
        ];
      });
      assert.deepEqual(gaps, [14, 14]);
    };
    const assertCardSizes = async () => {
      const cards = await dialog.locator('.abai-plan-status').evaluateAll(nodes =>
        nodes.map(node => {
          const r = node.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height];
        })
      );
      assert.deepEqual(cards.map(([x, , w, h]) => [x, w, h]), [[18, width - 36, 52], [18, width - 36, 52]]);
      assert.equal(cards[1][1] - cards[0][1] - cards[0][3], 8);
    };
    const assertFreeOffer = async (prices) => {
      assert.equal(await dialog.getByRole('radio').count(), 2);
      assert.deepEqual(await dialog.locator('.abai-plan-status strong').allTextContents(), ['每月', '每年']);
      assert.deepEqual(await amounts.allTextContents(), prices);
      await pricesSection.locator('xpath=self::*[@data-price-stage="complete"]').waitFor({state:'attached'});
      assert.deepEqual(await freeValues.allTextContents(), ['NT$0', 'NT$0']);
      assert.equal(await referenceStrike(), 1);
      assert.equal(await freeOpacity(), 1);
      assert.equal(await dialog.locator('.abai-plan-price-window, .abai-plan-price-reel').count(), 0);
      assert.ok(await amounts.evaluateAll(nodes => nodes.every(n => {
        const title = n.previousElementSibling;
        const amountStyle = getComputedStyle(n), titleStyle = getComputedStyle(title);
        return Math.abs(n.getBoundingClientRect().left - title.getBoundingClientRect().right - 10) < .2
          && amountStyle.fontSize === titleStyle.fontSize
          && Number(amountStyle.fontWeight) < Number(titleStyle.fontWeight)
          && n.getAnimations().length === 0
          && n.nextElementSibling.getBoundingClientRect().left - n.getBoundingClientRect().right > 70;
      })));
      assert.equal(await dialog.locator('.abai-plan-status small').count(), 0);
      assert.equal(await footer.getByText('免費終身使用，不自動扣款。', {exact: true}).count(), 1);
      assert.ok(await footer.locator('p').evaluate(el => el.getBoundingClientRect().top > el.parentElement.previousElementSibling.getBoundingClientRect().bottom));
      assert.equal(await footer.getByRole('button', {name:'免費解鎖終身會員', exact: true}).isEnabled(), true);
      assert.equal((await footer.getByRole('button').boundingBox()).height, 46);
    };
    await assertEvenGaps();
    await assertCardSizes();
    assert.equal(await dialog.locator('.abai-plan-switch').count(), 0);
    assert.equal(await dialog.getByText(/ABAI Free|Ultra/).count(), 0);
    await assertFreeOffer(['NT$149', 'NT$990']);
    const priceCards = dialog.locator('.abai-plan-status');
    const styles = () => priceCards.evaluateAll(nodes => nodes.map(n => {
      const s = getComputedStyle(n);
      return [s.borderColor, s.backgroundColor, s.borderRadius];
    }));
    const cardUnselected = ['rgba(0, 0, 0, 0)', 'rgb(31, 31, 31)', '15px'];
    const cardSelected = ['rgb(255, 255, 255)', 'rgb(31, 31, 31)', '15px'];
    assert.equal(await dialog.getByRole('radio', {name:/每年/}).isChecked(), false);
    assert.deepEqual(await styles(), [cardUnselected, cardUnselected]);
    const priceBox = await priceCards.first().boundingBox();
    await page.mouse.move(priceBox.x + priceBox.width/2, priceBox.y + priceBox.height/2);
    await page.mouse.down();
    assert.deepEqual(await styles(), [cardUnselected, cardUnselected]);
    await page.mouse.up();
    assert.deepEqual(await styles(), [cardSelected, cardUnselected]);
    assert.equal(await dialog.getByRole('radio', {name:/每月/}).isChecked(), true);
    assert.equal(await dialog.getByRole('heading', {name:'免費方案',exact:true}).count(), 0);
    assert.equal(await position(), titleTop);
    await checkTitleType();
    await assertEvenGaps();
    await assertCardSizes();
    assert.equal(await dialog.locator('.abai-plan-subtitle, .abai-plan-badge').count(), 0);
    const hero = dialog.locator('.abai-plan-hero img');
    assert.equal(await hero.count(), process.env.ABAI_TEMPLATE_SAMPLES === '1' ? 8 : 0);
    assert.equal(await dialog.locator('.abai-plan-screen').getAttribute('data-plan-layout'), 'night-17');
    const rail = await dialog.locator('.abai-plan-content').evaluate(panel => {
      const x = selector => [...panel.querySelectorAll(selector)].map(node => node.getBoundingClientRect().x);
      return { title: x('h2'), check: x('.abai-plan-features svg'), feature: x('.abai-plan-features li > span'), cards: x('.abai-plan-status') };
    });
    assert.deepEqual(rail,{title:[18],check:[18,18,18],feature:[39,39,39],cards:[18,18]});
    if (process.env.ABAI_TEMPLATE_SAMPLES === '1') {
      await Promise.all((await hero.all()).map(pic => pic.evaluate(el => el.decode())));
      assert.ok(await hero.evaluateAll(images => images.every(img => getComputedStyle(img).filter === 'brightness(0.65)')));
      const cover = await dialog.locator('.abai-plan-hero').evaluate(el => ({
        total: el.getBoundingClientRect().height,
        extension: el.firstElementChild.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
        fades: getComputedStyle(el).maskImage.includes('rgba(0, 0, 0, 0)'),
      }));
      assert.ok(cover.total >= height * .67 && cover.extension > 40 && cover.fades, JSON.stringify(cover));
    }
    const yearly = priceCards.last();
    await yearly.click();
    assert.equal(await dialog.getByRole('radio', {name:/每年/}).isChecked(), true);
    assert.deepEqual(await styles(), [cardUnselected, cardSelected]);
    assert.equal(await dialog.getByRole('radio', {name:/每年/}).isChecked(), true);
    assert.equal(await footer.getByRole('button').evaluate(button => getComputedStyle(button).borderRadius), '23px');
    assert.equal((await footer.boundingBox()).y, footerY);
    const closeOutline = await dialog.locator('.abai-plan-close').evaluate(el => getComputedStyle(el).outlineStyle);
    assert.equal(closeOutline, 'none');
    if (reduce !== 'reduce') {
      const entry = await dialog.locator('.abai-plan-screen').evaluate(el=>({
        duration:getComputedStyle(el).transitionDuration, ease:getComputedStyle(el).transitionTimingFunction,
        backdrop:getComputedStyle(el.previousElementSibling).opacity,
      }));
      assert.deepEqual(entry,{duration:'0.56s',ease:'cubic-bezier(0.32, 0.72, 0, 1)',backdrop:'0.6'});
    }
    assert.deepEqual(await dialog.evaluate(el => {
      const result = [];
      for (const node of [el,...el.querySelectorAll('*')]) {
        const style = getComputedStyle(node);
        for (const key of ['color','backgroundColor','borderTopColor','borderBottomColor','outlineColor']) {
          const match = style[key].match(/rgba?\((\d+), (\d+), (\d+)/);
          if (match && (match[1] !== match[2] || match[2] !== match[3])) result.push(node.tagName + ':' + key + ':' + style[key]);
        }
        if (style.backgroundImage !== 'none') result.push(style.backgroundImage);
      }
      return result;
    }), []);
    const scroll = dialog.locator('.abai-plan-scroll');
    assert.ok(await scroll.evaluate(el => getComputedStyle(el).overflowY === 'auto'));
    const close = dialog.getByRole('button', { name: '關閉' });
    const closeTop = (await close.boundingBox()).y;
    if (process.env.ABAI_PLAN_SCREENSHOT && width === 390) await page.screenshot({ path: process.env.ABAI_PLAN_SCREENSHOT });
    await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
    assert.equal((await close.boundingBox()).y, closeTop);
    await close.click();
    await dialog.waitFor({ state: 'detached' });
    await nav.waitFor({ state: 'visible' });
    assert.equal(await nav.getByRole('button', { name: '我的', exact: true }).getAttribute('aria-current'), 'page');
    await open();
    await dialog.waitFor({ state: 'visible' });
    assert.equal(await scroll.evaluate(el => el.scrollTop), 0);
    await footer.getByRole('button', {name:'免費解鎖終身會員', exact:true}).click();
    const loading = footer.getByRole('button', {name:'解鎖中', exact:true});
    await loading.waitFor({timeout: 350});
    assert.equal(await loading.isDisabled(), true);
    assert.equal(await loading.getAttribute('aria-busy'), 'true');
    assert.equal(await loading.locator('.abai-plan-claim-spinner').count(), 1);
    assert.equal(await loading.innerText(), '');
    assert.equal(await footer.getByRole('button', {name:'已解鎖終身會員', exact:true}).count(), 0);
    if (reduce !== 'reduce') assert.equal(await loading.locator('.abai-plan-claim-spinner').evaluate(el => getComputedStyle(el).animationDuration), '0.56s');
    await footer.getByRole('button', {name:'已解鎖終身會員', exact:true}).waitFor({timeout: 1600});
    assert.equal(await footer.getByRole('button').isDisabled(), true);
    assert.equal(await footer.getByRole('button').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await nav.waitFor({ state: 'visible' });
    await page.getByText('終身會員', {exact:true}).waitFor();
    await page.reload();
    await nav.getByRole('button', {name:'我的', exact:true}).click();
    await page.getByText('終身會員', {exact:true}).waitFor();
    await open();
    await footer.getByRole('button', {name:'已解鎖終身會員', exact:true}).waitFor();
    assert.equal(await footer.getByRole('button').isDisabled(), true);
    assert.equal(await footer.getByText('免費終身使用，不自動扣款。', {exact:true}).count(), 0);
    const reset = dialog.getByRole('button', {name:'重置解鎖', exact:true});
    if (process.env.ABAI_QA_MEMBERSHIP_RESET === '1') {
      assert.equal(await reset.isEnabled(), true);
      await reset.click();
      const claim = footer.getByRole('button', {name:'免費解鎖終身會員', exact:true});
      await claim.waitFor();
      assert.equal(await footer.getByText('免費終身使用，不自動扣款。', {exact:true}).count(), 1);
      assert.equal(await reset.isDisabled(), true);
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      await page.reload();
      await nav.getByRole('button', {name:'我的', exact:true}).click();
      await open();
      await claim.waitFor();
      await claim.click();
      const granted = footer.getByRole('button', {name:'已解鎖終身會員', exact:true});
      await granted.waitFor();
      assert.equal(await granted.isDisabled(), true);
    } else {
      assert.equal(await reset.count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log('PASS', width, height, reduce);
    await page.close();
  }
} finally {
  await browser.close();
}
