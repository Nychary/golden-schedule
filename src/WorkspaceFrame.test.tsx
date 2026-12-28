// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceFrame } from './WorkspaceFrame';
import {
  CHARACTER_VISIBLE_LEFT_RATIO,
  SCHEDULE_CHARACTER_GAP,
} from './workspaceScale';

const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

type ResizeObserverCallback = (entries: ResizeObserverEntry[], observer: ResizeObserver) => void;

class ControllableResizeObserver {
  static instances: ControllableResizeObserver[] = [];

  constructor(readonly callback: ResizeObserverCallback) {
    ControllableResizeObserver.instances.push(this);
  }

  observe() {}

  disconnect() {}

  trigger() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

function setViewport(width: number, height: number, devicePixelRatio = 1) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    value: devicePixelRatio,
  });
}

describe('WorkspaceFrame', () => {
  let container: HTMLDivElement;
  let root: Root;

  async function renderFrame(
    characterVisibleLeftRatio?: number,
    characterScheduleOverlap?: number,
  ) {
    await act(async () => {
      root.render(
        <WorkspaceFrame
          characterSrc="character.png"
          characterAlt="Tutor character"
          characterVisibleLeftRatio={characterVisibleLeftRatio}
          characterScheduleOverlap={characterScheduleOverlap}
        >
          <main>Schedule</main>
        </WorkspaceFrame>,
      );
    });
  }

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    ControllableResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', ControllableResizeObserver);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('publishes independent schedule and character dimensions', async () => {
    setViewport(1920, 1080);
    await renderFrame();

    const viewport = container.querySelector<HTMLElement>('.workspace-viewport');
    expect(viewport?.dataset.workspaceMode).toBe('desktop');
    expect(Number(viewport?.style.getPropertyValue('--workspace-scale'))).toBeCloseTo(1.045896292, 6);
    expect(Number(viewport?.style.getPropertyValue('--workspace-scaled-width').replace('px', ''))).toBeCloseTo(1514.457831, 6);
    expect(Number(viewport?.style.getPropertyValue('--workspace-scaled-height').replace('px', ''))).toBeCloseTo(1129.567996, 6);
    expect(Number(viewport?.style.getPropertyValue('--workspace-character-width').replace('px', ''))).toBeCloseTo(576, 6);
    expect(Number(viewport?.style.getPropertyValue('--workspace-character-height').replace('px', ''))).toBeCloseTo(888.289157, 6);
    expect(Number(viewport?.style.getPropertyValue('--workspace-viewport-width').replace('px', ''))).toBeCloseTo(1514.457831, 6);
    expect(
      Number(viewport?.style.getPropertyValue('--workspace-character-right').replace('px', '')),
    ).toBeCloseTo(-112.192771084337, 6);
    expect(container.querySelector('.workspace-scroll-content')).not.toBeNull();
  });

  it('publishes a ratio-specific inset without changing character dimensions', async () => {
    const visibleLeftRatio = 0.03;
    setViewport(1920, 1080);
    await renderFrame(visibleLeftRatio);

    const viewport = container.querySelector<HTMLElement>('.workspace-viewport');
    const scheduleWidth = Number(
      viewport?.style.getPropertyValue('--workspace-viewport-width').replace('px', ''),
    );
    const characterWidth = Number(
      viewport?.style.getPropertyValue('--workspace-character-width').replace('px', ''),
    );
    const characterRight = Number(
      viewport?.style.getPropertyValue('--workspace-character-right').replace('px', ''),
    );
    const firstVisiblePixel =
      1920 - characterWidth - characterRight + characterWidth * visibleLeftRatio;

    expect(characterWidth).toBeCloseTo(576, 6);
    expect(firstVisiblePixel).toBeCloseTo(scheduleWidth + SCHEDULE_CHARACTER_GAP, 6);
  });

  it('publishes a 60px visible overlap without changing character dimensions', async () => {
    setViewport(1920, 1080);
    await renderFrame(CHARACTER_VISIBLE_LEFT_RATIO, 60);

    const viewport = container.querySelector<HTMLElement>('.workspace-viewport');
    const scheduleWidth = Number(
      viewport?.style.getPropertyValue('--workspace-viewport-width').replace('px', ''),
    );
    const characterWidth = Number(
      viewport?.style.getPropertyValue('--workspace-character-width').replace('px', ''),
    );
    const characterRight = Number(
      viewport?.style.getPropertyValue('--workspace-character-right').replace('px', ''),
    );
    const firstVisiblePixel =
      1920
      - characterWidth
      - characterRight
      + characterWidth * CHARACTER_VISIBLE_LEFT_RATIO;

    expect(characterWidth).toBeCloseTo(576, 6);
    expect(firstVisiblePixel).toBeCloseTo(scheduleWidth - 60, 6);
  });

  it('lets browser zoom scale the schedule while inversely correcting the character', async () => {
    setViewport(1920, 1080, 1);
    await renderFrame();
    const viewport = container.querySelector<HTMLElement>('.workspace-viewport');
    const initialScheduleScale = viewport?.style.getPropertyValue('--workspace-scale');
    const initialScheduleWidth = viewport?.style.getPropertyValue('--workspace-scaled-width');

    setViewport(1536, 864, 1.25);
    await act(async () => window.dispatchEvent(new Event('resize')));

    expect(viewport?.style.getPropertyValue('--workspace-scale')).toBe(initialScheduleScale);
    expect(viewport?.style.getPropertyValue('--workspace-scaled-width')).toBe(initialScheduleWidth);
    expect(Number(viewport?.style.getPropertyValue('--workspace-viewport-width').replace('px', ''))).toBeCloseTo(1211.566265, 6);
    expect(Number(viewport?.style.getPropertyValue('--workspace-character-width').replace('px', ''))).toBeCloseTo(460.8, 6);
    expect(Number(viewport?.style.getPropertyValue('--workspace-character-height').replace('px', ''))).toBeCloseTo(710.631325, 6);
    expect(
      Number(viewport?.style.getPropertyValue('--workspace-character-right').replace('px', '')),
    ).toBeCloseTo(-89.7542168674699, 6);
  });

  it('changes only the schedule scale on a width-only resize', async () => {
    setViewport(2560, 1080);
    await renderFrame();
    const viewport = container.querySelector<HTMLElement>('.workspace-viewport');
    const initialCharacterWidth = viewport?.style.getPropertyValue('--workspace-character-width');
    const initialCharacterHeight = viewport?.style.getPropertyValue('--workspace-character-height');

    setViewport(2400, 1080);
    await act(async () => window.dispatchEvent(new Event('resize')));

    expect(Number(viewport?.style.getPropertyValue('--workspace-scale'))).toBeCloseTo(1.327117864, 6);
    expect(viewport?.style.getPropertyValue('--workspace-character-width')).toBe(initialCharacterWidth);
    expect(viewport?.style.getPropertyValue('--workspace-character-height')).toBe(initialCharacterHeight);
  });

  it('uses the unscaled mobile structure at 900px', async () => {
    setViewport(900, 768);
    await renderFrame();

    const viewport = container.querySelector<HTMLElement>('.workspace-viewport');
    expect(viewport?.dataset.workspaceMode).toBe('mobile');
    expect(viewport?.style.getPropertyValue('--workspace-character-right')).toBe('16px');
    expect(container.querySelector('.workspace-character')).not.toBeNull();
  });

  it('removes the registered resize handler on unmount', async () => {
    setViewport(1920, 1080);
    const addEventListener = vi.spyOn(window, 'addEventListener');
    const removeEventListener = vi.spyOn(window, 'removeEventListener');
    await renderFrame();

    const resizeHandler = addEventListener.mock.calls.find(([event]) => event === 'resize')?.[1];
    act(() => root.unmount());

    expect(resizeHandler).toBeTypeOf('function');
    expect(removeEventListener).toHaveBeenCalledWith('resize', resizeHandler);
  });

  it('scales observed content height beyond the reference minimum', async () => {
    setViewport(1366, 768);
    await renderFrame();
    const contentCanvas = container.querySelector<HTMLElement>('.workspace-content-canvas');
    Object.defineProperty(contentCanvas, 'scrollHeight', { configurable: true, value: 1400 });

    await act(async () => ControllableResizeObserver.instances[0].trigger());

    const viewport = container.querySelector<HTMLElement>('.workspace-viewport');
    const scale = 0.7401262508597928;
    expect(Number(viewport?.style.getPropertyValue('--workspace-content-height').replace('px', ''))).toBeCloseTo(1400 * scale, 6);
  });

  it('transforms only the schedule and independently anchors the character', () => {
    const characterCanvasRule = styles.match(/\.workspace-character-canvas\s*\{([^}]*)\}/s)?.[1] ?? '';

    expect(styles).toMatch(
      /\.workspace-size-reserver\s*\{[^}]*width:\s*var\(--workspace-viewport-width\)[^}]*overflow-x:\s*auto[^}]*overflow-y:\s*hidden[^}]*margin:\s*0\s*;/s,
    );
    expect(styles).toMatch(
      /\.workspace-scroll-content\s*\{[^}]*width:\s*var\(--workspace-scaled-width\)[^}]*min-height:\s*var\(--workspace-content-height\)[^}]*overflow-x:\s*clip/s,
    );
    expect(styles).toMatch(/\.workspace-content-canvas\s*\{[^}]*transform:\s*scale\(var\(--workspace-scale\)\)/s);
    expect(styles).toMatch(
      /\.workspace-character-frame\s*\{[^}]*position:\s*fixed[^}]*right:\s*var\(--workspace-character-right\)[^}]*bottom:\s*0[^}]*width:\s*var\(--workspace-character-width\)[^}]*height:\s*var\(--workspace-character-height\)[^}]*pointer-events:\s*none[^}]*z-index:\s*1/s,
    );
    expect(styles).toMatch(
      /@media\s*\(max-width:\s*900px\)[\s\S]*\.workspace-scroll-content[\s\S]*overflow:\s*visible/s,
    );
    expect(styles).toMatch(
      /@media\s*\(max-width:\s*900px\)[\s\S]*\.workspace-character,[\s\S]*right:\s*auto/s,
    );
    expect(characterCanvasRule).toMatch(/width:\s*100%/);
    expect(characterCanvasRule).toMatch(/height:\s*100%/);
    expect(characterCanvasRule).not.toMatch(/transform:\s*scale/);
    expect(styles).toMatch(/\.workspace-character\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/s);
    expect(styles).toMatch(/\.workspace-character img\s*\{[^}]*object-fit:\s*contain[^}]*object-position:\s*50% 100%/s);
  });

  it('fills the marked desktop width while preserving the mobile shell', () => {
    expect(styles).toMatch(
      /@media\s*\(min-width:\s*901px\)[\s\S]*?\.workspace-content-canvas\s*>\s*\.app-shell\s*\{[^}]*width:\s*min\(1784px,\s*calc\(100%\s*-\s*32px\)\)[^}]*margin:\s*0\s+auto\s+0\s+16px/s,
    );
    expect(styles).not.toMatch(/@media\s*\(min-width:\s*901px\)\s*\{\s*\.app-shell\s*\{/s);
    expect(styles).toMatch(
      /@media\s*\(max-width:\s*760px\)[\s\S]*?\.app-shell\s*\{[^}]*width:\s*min\(100%\s*-\s*20px,\s*1500px\)/s,
    );
  });
});
