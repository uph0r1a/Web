// UI-03: one self-hosted font setup with the Vietnamese subset, and a reading style for long job text.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/index.css', 'utf8');
const tokens = readFileSync('docs/design/tokens.css', 'utf8');
const detail = readFileSync('src/pages/JobDetail.tsx', 'utf8');

describe('fonts are self-hosted with the Vietnamese subset', () => {
    it('imports only @fontsource packages, never a font CDN', () => {
        expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic|@import\s+url\(/);
        expect(readFileSync('index.html', 'utf8')).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
        expect(css).toMatch(/@fontsource-variable\/fraunces/);
        expect(css).toMatch(/@fontsource\/be-vietnam-pro/);
    });

    it('every imported weight ships a vietnamese file', () => {
        for (const m of css.matchAll(/@import "(@fontsource[^"]+)"/g)) {
            const [, pkg] = m;
            const name = pkg.split('/').slice(0, 2).join('/');
            const stylesheet = readFileSync(`node_modules/${pkg}`, 'utf8');
            expect(stylesheet, pkg).toMatch(/unicode-range:[^;]*U\+0102-0103/); // Vietnamese-only letters (ă) live in this subset
            const files = [...stylesheet.matchAll(/url\(\.\/files\/([^)]+)\)/g)].map((x) => x[1]);
            expect(
                files.some((f) => f.includes('vietnamese')),
                pkg,
            ).toBe(true);
            for (const f of files) expect(existsSync(`node_modules/${name}/files/${f}`), f).toBe(true);
        }
        expect(readdirSync('node_modules/@fontsource/be-vietnam-pro/files').length).toBeGreaterThan(0);
    });

    it('both families are declared as tokens', () => {
        expect(tokens).toMatch(/--font-display:\s*"Fraunces Variable"/);
        expect(tokens).toMatch(/--font-sans:\s*"Be Vietnam Pro"/);
    });
});

describe('reading style for long job text', () => {
    const block = tokens.match(/@utility reading \{([^}]*)\}/)?.[1] ?? '';

    it('limits the measure and sets a generous line-height', () => {
        const ch = Number(block.match(/max-width:\s*(\d+)ch/)?.[1]);
        expect(ch).toBeGreaterThanOrEqual(60);
        expect(ch).toBeLessThanOrEqual(75);
        expect(Number(block.match(/line-height:\s*([\d.]+)/)?.[1])).toBeGreaterThanOrEqual(1.5);
        expect(block).toMatch(/overflow-wrap:\s*anywhere/);
    });

    it('is applied to the description, the list items and the company blurb', () => {
        expect(detail).toMatch(/className="reading whitespace-pre-line text-muted"/);
        expect(detail).toMatch(/className="reading pl-1 text-muted"/);
        expect(detail).toMatch(/className="reading mt-2 whitespace-pre-line text-sm text-muted"/);
        expect(detail).not.toMatch(/leading-relaxed/);
    });
});
