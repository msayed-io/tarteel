import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IDENTITY as TS_IDENTITY,
  boundary as tsBoundary,
  intensity as tsIntensity,
  multiply as tsMultiply,
  rasterRim as tsRasterRim,
  sampleRim as tsSampleRim,
} from '../src/lib/specular-rim.ts';
import {
  rasterizeSpecularRim,
  roundedRectBoundaryPoint,
  screenNormal,
  specularRimIntensity,
} from '../src/lib/specular-rim.js';
import { applyRimIntensity, normalizeRimIntensity, readRimIntensity, RIM_INTENSITY_KEY } from '../src/lib/rim-preference.js';

const here = dirname(fileURLToPath(import.meta.url));
const rootFile = path => readFileSync(resolve(here, '..', path), 'utf8');
const css = rootFile('src/styles.css');
const settingsCss = rootFile('src/PrayerSettings.css');
const main = rootFile('src/main.jsx');
const rimTs = rootFile('src/lib/rim.ts');
const rimCoreTs = rootFile('src/lib/specular-rim.ts');
const blurComponent = rootFile('src/components/ProgressiveBlur.jsx');
const engine = rootFile('src/lib/specular-rim.js');
const table = rootFile('src/DailyPrayerTable.jsx');
const settings = rootFile('src/PrayerSettingsPage.jsx');
const island = rootFile('island.html');
const sqrt2 = Math.SQRT2;

function sampleTsAlpha(frame, x, y, dpr) {
  const px = Math.max(0, Math.min(frame.width - 1, Math.floor(x * dpr)));
  const py = Math.max(0, Math.min(frame.height - 1, Math.floor(y * dpr)));
  return frame.pixels[(py * frame.width + px) * 4 + 3] / 255;
}

function countTsStraightPixels(frame, x, dpr) {
  const px = Math.max(0, Math.min(frame.width - 1, Math.floor(x * dpr)));
  let count = 0;
  for (let py = 0; py < Math.min(frame.height, Math.ceil(2 * dpr)); py += 1) {
    if (frame.pixels[(py * frame.width + px) * 4 + 3] / 255 >= 0.06 * 0.95) count += 1;
  }
  return count;
}

describe('الحافة اللامعة (<canvas class="qf-specular-rim">) والتدرج الضبابي العلوي', () => {
  it('1. اختبار الأحمر/العزل: لا بكسلات إلا في حلقة الحافة (1px) والداخل نقي تمامًا', () => {
    const frame = tsRasterRim(120, 48, 24, TS_IDENTITY, 3);
    const cx = Math.floor(frame.width / 2);
    const cy = Math.floor(frame.height / 2);
    expect(frame.pixels[(cy * frame.width + cx) * 4 + 3]).toBe(0);
    expect(sampleTsAlpha(frame, 60, 0.5, 3)).toBeGreaterThan(0);

    let ringPixels = 0;
    for (let py = 0; py < frame.height; py += 1) {
      const y = (py + 0.5) / 3;
      for (let px = 0; px < frame.width; px += 1) {
        const offset = (py * frame.width + px) * 4;
        const alpha = frame.pixels[offset + 3];
        if (alpha === 0) continue;
        ringPixels += 1;
        expect(frame.pixels[offset]).toBe(255);
        expect(frame.pixels[offset + 1]).toBe(255);
        expect(frame.pixels[offset + 2]).toBe(255);
        const x = (px + 0.5) / 3;
        const { distance } = tsBoundary(x, y, 120, 48, 24);
        expect(distance).toBeGreaterThanOrEqual(-1.25);
        expect(distance).toBeLessThanOrEqual(0.25);
      }
    }
    expect(ringPixels).toBeGreaterThan(0);
    expect(css).not.toContain('.rim::after');
    expect(css).not.toContain('mask-composite');
  });

  it('2. يطابق قيم نموذج I(n) الحرفية (0.60 / 0.34 / 0.1275 / 0.095 / 0.06) في specular-rim.ts', () => {
    expect(tsIntensity(-1 / sqrt2, -1 / sqrt2)).toBeCloseTo(0.60, 6);
    expect(tsIntensity(1 / sqrt2, 1 / sqrt2)).toBeCloseTo(0.34, 6);
    expect(tsIntensity(0, -1)).toBeCloseTo(0.1275, 6);
    expect(tsIntensity(-1, 0)).toBeCloseTo(0.1275, 6);
    expect(tsIntensity(0, 1)).toBeCloseTo(0.095, 6);
    expect(tsIntensity(1, 0)).toBeCloseTo(0.095, 6);
    expect(tsIntensity(1 / sqrt2, -1 / sqrt2)).toBeCloseTo(0.06, 6);
    expect(tsIntensity(-1 / sqrt2, 1 / sqrt2)).toBeCloseTo(0.06, 6);

    const w = 350;
    const h = 60;
    const r = 30;
    const dpr = 3;
    const frame = tsRasterRim(w, h, r, TS_IDENTITY, dpr);
    const off = r * (1 - Math.SQRT1_2) + 0.5 * Math.SQRT1_2;
    expect(sampleTsAlpha(frame, off, off, dpr)).toBeCloseTo(0.60, 2);
    expect(sampleTsAlpha(frame, w - off, h - off, dpr)).toBeCloseTo(0.34, 2);
    expect(sampleTsAlpha(frame, w - off, off, dpr)).toBeCloseTo(0.06, 2);
    expect(sampleTsAlpha(frame, off, h - off, dpr)).toBeCloseTo(0.06, 2);
    expect(sampleTsAlpha(frame, w / 2, 0.5, dpr)).toBeCloseTo(0.1275, 2);
    expect(sampleTsAlpha(frame, w / 2, h - 0.5, dpr)).toBeCloseTo(0.095, 2);
  });

  it('3. يحافظ على قمتي 0.60 و0.34 في الأزرار الدائرية الصغيرة 44×44 و36×36', () => {
    for (const size of [44, 36]) {
      const r = size / 2;
      const dpr = 3;
      const frame = tsRasterRim(size, size, r, TS_IDENTITY, dpr);
      const off = r * (1 - Math.SQRT1_2) + 0.5 * Math.SQRT1_2;
      expect(sampleTsAlpha(frame, off, off, dpr)).toBeCloseTo(0.60, 2);
      expect(sampleTsAlpha(frame, size - off, size - off, dpr)).toBeCloseTo(0.34, 2);
      expect(sampleTsAlpha(frame, size - off, off, dpr)).toBeCloseTo(0.06, 2);
    }
  });

  it('4. يرسم سماكة شعرية بمقدار 1 CSS px عند DPR 1× و2× و3× مع تنعيم المنحنيات', () => {
    for (const dpr of [1, 2, 3]) {
      const frame = tsRasterRim(120, 44, 22, TS_IDENTITY, dpr);
      expect(countTsStraightPixels(frame, 60, dpr)).toBe(dpr);
      const corner = roundedRectBoundaryPoint(120, 44, 22, 2 * (120 - 44) + 3 * (22 * Math.PI / 2) + (22 * Math.PI / 4));
      const samples = [];
      for (let offset = -2; offset <= 2; offset += 1) {
        const px = Math.max(0, Math.min(frame.width - 1, Math.floor((corner.x + offset / dpr) * dpr)));
        const py = Math.max(0, Math.min(frame.height - 1, Math.floor((corner.y + offset / dpr) * dpr)));
        samples.push(frame.pixels[(py * frame.width + px) * 4 + 3]);
      }
      expect(samples.some(value => value > 0 && value < 255)).toBe(true);
    }
  });

  it('5. يثبّت الضوء في إحداثيات الشاشة تحت الدوران والتكبير والقص (inverse transpose)', () => {
    const rot90 = [0, 1, -1, 0];
    const oldTopLeft = tsSampleRim(30 * (1 - Math.SQRT1_2) + 0.5 * Math.SQRT1_2, 30 * (1 - Math.SQRT1_2) + 0.5 * Math.SQRT1_2, 350, 60, 30, rot90, 2);
    expect(oldTopLeft.intensity).toBeCloseTo(0.06, 4);
    const newTopLeft = tsSampleRim(30 * (1 - Math.SQRT1_2) + 0.5 * Math.SQRT1_2, 60 - (30 * (1 - Math.SQRT1_2) + 0.5 * Math.SQRT1_2), 350, 60, 30, rot90, 2);
    expect(newTopLeft.intensity).toBeCloseTo(0.60, 4);

    const rotPlus45 = [Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2];
    const rotatedCW = tsMultiply(rotPlus45, [1.3, 0, 0, 1.15]);
    const cwSample = tsSampleRim(175, 0.5, 350, 60, 30, rotatedCW, 2);
    expect(cwSample.coverage).toBeGreaterThan(0.5);
    expect(cwSample.intensity).toBeCloseTo(0.06, 4);

    const rotMinus45 = [Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2];
    const rotatedCCW = tsMultiply(rotMinus45, [1.3, 0, 0, 1.15]);
    const ccwSample = tsSampleRim(175, 0.5, 350, 60, 30, rotatedCCW, 2);
    expect(ccwSample.coverage).toBeGreaterThan(0.5);
    expect(ccwSample.intensity).toBeGreaterThan(0.55);

    const scaled = tsRasterRim(120, 44, 22, [2, 0, 0, 2], 1);
    expect(scaled.width).toBe(240);
    expect(scaled.height).toBe(88);
  });

  it('6. يربط التطبيق الرئيسي وصفحة الإعدادات بمواصفة observeRims + ProgressiveBlur بدون تكرار', () => {
    expect(rimTs).not.toContain('\\n');
    expect(rimTs).toContain("from './specular-rim.ts'");
    expect(rimTs).toContain('export function observeRims()');
    expect(rimTs).toContain('qf-specular-rim');
    expect(rimTs).toContain('data-qf-rim');
    expect(rimTs).toContain('nested');
    expect(rimCoreTs).toContain('.06 + .54 * Math.max(0, dot) ** 6 + .28 * Math.max(0, -dot) ** 6');

    expect(main).toContain("import { observeRims } from './lib/rim.ts'");
    expect(main).toContain('const uninstallRim = observeRims();');
    expect(main).toContain("import { ProgressiveBlur } from './components/ProgressiveBlur.jsx'");
    expect(main).toContain('<ProgressiveBlur edge="top" />');
    expect(main).not.toContain('installSpecularRim');
    expect(main).not.toContain('document.body.prepend');

    expect(table.match(/className="times-place glass rim"/g)).toHaveLength(2);
    expect(main).toContain('className="brand glass rim"');
    expect(main).toContain('className="tabs glass rim"');
    expect(main).toContain('className="search glass rim"');
    expect(main).toContain('className="circle glass btn rim"');
    expect(main).toContain('className="fav rim"');
    expect(main).toContain('className="tbtn rim"');
    expect(main).toContain('className="tbtn play rim"');
    expect(main).toContain('className="player glass big"');
    expect(main).not.toContain('player glass big rim');

    expect(settings).toContain("import { ProgressiveBlur } from './components/ProgressiveBlur.jsx'");
    expect(settings).toContain('<ProgressiveBlur edge="top" />');
    expect(settings).not.toContain('observeRims');
    expect(settings).toContain('className="brand glass rim"');
    expect(settings).toContain('className="circle glass btn rim"');
    expect(settings).toContain('glass btn block');
    expect(settings).toContain('rim remote');

    expect(blurComponent).toContain('progressive-blur-${edge}');
    expect(blurComponent).toContain('[6, 22].map');
    expect(css).toContain('[data-qf-rim]>.qf-specular-rim');
    expect(css).toContain('[data-qf-rim="nested"]>.qf-specular-rim{--qf-rim-layer:.85}');
    expect(css).toContain('--qf-rim-accessibility:.5');
    expect(css).toContain('--solid:rgba(30,32,37,1)');
    expect(css).toContain('.glass,.glass[data-qf-rim]{background:var(--solid);-webkit-backdrop-filter:none;backdrop-filter:none}');
    expect(css).toContain('.progressive-blur{position:fixed;inset-inline:0;top:0;height:calc(var(--qf-top) + 88px);z-index:18;pointer-events:none');
    expect(css).toContain('--qf-blur:6px');
    expect(css).toContain('--qf-blur:22px');
    expect(settingsCss).not.toContain('.rim::after');
    expect(settingsCss).not.toContain('.glass::after');
    expect(settingsCss).not.toContain('mask-composite');
    expect(settingsCss).not.toContain('.topbar::before');
    expect(settingsCss).toContain('--qf-rim-accessibility:.5');
  });

  it('7. يحافظ على محرك الحافة اللامعة الأصلي للجزيرة (island.html) وإعداد الشدة الثابت 100%', () => {
    const islandImage = rasterizeSpecularRim({ width: 80, height: 44, radius: 22 });
    const half = rasterizeSpecularRim({ width: 80, height: 44, radius: 22, intensity: 0.5 });
    const full = rasterizeSpecularRim({ width: 80, height: 44, radius: 22, intensity: 1 });
    const sample = (Math.floor(0.5 * full.scaleY) * full.width + Math.floor(40 * full.scaleX)) * 4 + 3;
    expect(Math.abs(half.data[sample] - full.data[sample] / 2)).toBeLessThanOrEqual(1);
    expect(islandImage.width).toBeGreaterThan(0);

    const rotate90 = { a: 0, b: 1, c: -1, d: 0 };
    const oldTopLeft = screenNormal(-1 / sqrt2, -1 / sqrt2, rotate90);
    expect(specularRimIntensity(oldTopLeft.nx, oldTopLeft.ny)).toBeCloseTo(0.06, 6);
    const newScreenTopLeft = screenNormal(-1 / sqrt2, 1 / sqrt2, rotate90);
    expect(specularRimIntensity(newScreenTopLeft.nx, newScreenTopLeft.ny)).toBeCloseTo(0.60, 6);

    expect(island).toContain('installSpecularRim(document)');
    expect(island).toContain('class="idle-prayer rim"');
    expect(island).toContain('class="pill main rim"');
    expect(island).toContain('<button class="tbtn" id="tb"');
    const toolsMarkup = island.match(/<div class="layer tools"[\s\S]*?(?=<div class="layer alert")/)?.[0] ?? '';
    expect(toolsMarkup).not.toMatch(/class="[^"]*\brim\b/);
    expect(island).toContain('.rim{--rim-system:.5}');
    expect(island).toContain('background-size:100% 100%');
    expect(island).not.toContain('mask-composite');
    expect(engine).toContain('styles.rotate');

    const values = new Map([[RIM_INTENSITY_KEY, '0.35']]);
    const storage = {
      getItem: key => values.get(key) ?? null,
      removeItem: key => values.delete(key),
    };
    expect(readRimIntensity(storage)).toBe(1);
    expect(values.has(RIM_INTENSITY_KEY)).toBe(false);
    expect(normalizeRimIntensity(0)).toBe(1);
    expect(readRimIntensity({ removeItem: () => { throw new Error('storage blocked'); } })).toBe(1);

    const styles = {};
    const events = [];
    const documentRef = {
      documentElement: { style: { setProperty: (name, value) => { styles[name] = value; } } },
      defaultView: { Event: class { constructor(type) { this.type = type; } } },
      dispatchEvent: event => events.push(event.type),
    };
    expect(applyRimIntensity(0, documentRef)).toBe(1);
    expect(styles['--rim']).toBe('1');
    expect(events).toEqual(['tarteel-rim-change']);
    expect(settings).not.toContain('ps-rim-intensity');
    expect(settings).not.toContain('شدة الحافة اللامعة');
  });

  it('يفصل مراقب خصائص العنصر عند unregister دون استدعاء API غير مدعوم', () => {
    expect(engine).not.toContain('intensityObserver.unobserve(');
    expect(engine).toContain('intensityObservers.get(element)?.disconnect()');
    expect(engine).toContain('intensityObservers.forEach(intensityObserver => intensityObserver.disconnect())');
  });
});
