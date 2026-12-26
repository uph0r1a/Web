import { afterEach, describe, expect, it, vi } from 'vitest';
import { jobDto } from '../test/dto';
import { mockFetch } from '../test/fetchMock';
import { sortJobs } from './jobSort';
import { fetchJobs } from './jobs';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('sponsored ranking across result pages (FEAT-20)', () => {
    it('moves a sponsored job from the third API page to the top, and keeps it there in the default order', async () => {
        vi.stubEnv('VITE_BILLING', 'true');
        const asked: number[] = [];
        mockFetch({
            'GET /api/v1/jobs': (request) => {
                const page = Number(request.query.get('page'));
                asked.push(page);
                const items = Array.from({ length: page < 3 ? 100 : 50 }, (_, index) => jobDto({ id: (page - 1) * 100 + index + 1 }));
                return { body: { items, page, pageSize: 100, total: 250 } };
            },
            'GET /api/v1/billing/featured': { body: [250] },
        });

        const { jobs } = await fetchJobs();

        expect(asked).toEqual([1, 2, 3]);
        expect(jobs).toHaveLength(250);
        expect(jobs.slice(0, 2).map((job) => [job.id, job.featured])).toEqual([
            [250, true],
            [1, false],
        ]);
        expect(sortJobs(jobs, '')[0]?.id).toBe(250);
    });
});
