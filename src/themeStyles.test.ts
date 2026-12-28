import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');
const lightBlock = styles.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
const darkBlock = styles.match(/:root\[data-theme=['"]dark['"]\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';

describe('theme stylesheet contract', () => {
  it('uses the approved softer role-based dark palette without changing light anchors', () => {
    expect(lightBlock).toContain('--text-primary: #241914;');
    expect(lightBlock).toContain('--calendar-art-filter: none;');

    expect(darkBlock).toContain('#2b1c14');
    expect(darkBlock).toContain('#5c4940');
    expect(darkBlock).toContain('167, 138, 120');
    expect(darkBlock).toContain('#e9c3a3');
    expect(darkBlock).toContain('#c79b55');
    expect(darkBlock).not.toContain('#120c09');
    expect(darkBlock).not.toContain('18, 12, 9');
  });

  it('defines semantic light defaults and dark overrides', () => {
    for (const token of [
      '--page-background',
      '--page-overlay',
      '--surface-panel',
      '--surface-control',
      '--surface-field',
      '--text-primary',
      '--text-secondary',
      '--border-default',
      '--focus-ring',
      '--calendar-art-filter',
      '--lesson-english-background',
      '--lesson-physics-background',
      '--modal-backdrop',
    ]) {
      expect(styles).toContain(`${token}:`);
    }

    expect(styles).toMatch(/:root\[data-theme=['"]dark['"]\]\s*\{/);
  });

  it('routes critical components through semantic variables', () => {
    expect(styles).toMatch(/:root\s*\{[^}]*color:\s*var\(--text-primary\)[^}]*background:\s*var\(--page-background\)/s);
    expect(styles).toMatch(/\.calendar::before\s*\{[^}]*filter:\s*var\(--calendar-art-filter\)/s);
    expect(styles).toMatch(/\.lesson-card\.subject-english[^}]*background:\s*var\(--lesson-english-background\)/s);
    expect(styles).toMatch(/\.lesson-card\.subject-physics[^}]*background:\s*var\(--lesson-physics-background\)/s);
    expect(styles).toMatch(/\.modal-backdrop\s*\{[^}]*background:\s*var\(--modal-backdrop\)/s);
  });

  it('uses themed readable colors for disabled buttons and fields', () => {
    expect(styles).toMatch(/:root\s*\{[^}]*--surface-disabled:[^;]+;[^}]*--text-disabled:[^;]+;[^}]*--border-disabled:/s);
    expect(styles).toMatch(/:root\[data-theme=['"]dark['"]\]\s*\{[^}]*--surface-disabled:[^;]+;[^}]*--text-disabled:[^;]+;[^}]*--border-disabled:/s);
    expect(styles).toMatch(/button:disabled:not\(\.slot\),\s*input:disabled:not\(\[type=['"]radio['"]\]\),\s*select:disabled,\s*textarea:disabled\s*\{[^}]*border-color:\s*var\(--border-disabled\)[^}]*background:\s*var\(--surface-disabled\)[^}]*color:\s*var\(--text-disabled\)[^}]*-webkit-text-fill-color:\s*var\(--text-disabled\)[^}]*box-shadow:\s*none[^}]*cursor:\s*not-allowed[^}]*opacity:\s*1/s);
  });

  it('shows segmented radio focus on its visible label', () => {
    expect(styles).toMatch(/\.segmented-control label:focus-within\s*\{[^}]*outline:\s*3px solid var\(--focus-ring\)[^}]*outline-offset:\s*1px/s);
  });

  it('gives the header slogan the approved stronger size', () => {
    expect(styles).toMatch(/\.hero-line\s*\{[^}]*font-size:\s*16px;/s);
  });

  it('keeps the Mora icon minimal and aligned with neighboring controls', () => {
    expect(styles).toMatch(/\.mora-icon\s*\{[^}]*width:\s*20px;[^}]*height:\s*20px;[^}]*display:\s*block;/s);
    expect(styles).not.toMatch(/\.mora-(star|mark|cut|inner-ring)\s*\{/);
    expect(styles).not.toMatch(/\.mora-icon\s*\{[^}]*drop-shadow/s);
  });

  it('draws the classroom behind the calendar once, so no seam shows', () => {
    const [calendarBackground] = styles.match(/\.calendar::before\s*\{[^}]*\}/s) ?? [];

    expect(calendarBackground?.match(/chibi-classroom/g)).toHaveLength(1);
    expect(calendarBackground).toMatch(/chibi-classroom[^,]*left top \/ cover no-repeat/);
  });
});
