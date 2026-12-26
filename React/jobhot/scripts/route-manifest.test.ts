import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rolesFor, ROUTES, type RoutePath } from '../src/routes/manifest';

describe('router and route manifest (DES-05)', () => {
    it('wraps every restricted route in its own rule, and writes no role list of its own', () => {
        const source = readFileSync('src/routes/index.tsx', 'utf8');
        for (const path of (Object.keys(ROUTES) as RoutePath[]).filter((item) => rolesFor(item))) {
            expect(source).toContain(`<Route path="${path}" element={guarded('${path}', `);
        }
        expect(source).not.toMatch(/allowedRoles=\{\[/);
    });
});
