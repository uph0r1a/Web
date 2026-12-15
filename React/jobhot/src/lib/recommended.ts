import { rest } from './api';
import type { Job, JobStatus } from '../types/api';

/** A job as `GET /api/v1/me/recommended-jobs` returns it (camelCase, the REST contract). */
interface RecommendedJobDto {
    id: number;
    title: string;
    company: string;
    logo?: string | null;
    location?: string;
    workType?: string;
    level?: string;
    salary?: string | null;
    deadline?: string | null;
    status?: string;
    createdAt?: string | null;
    categoryName?: string | null;
}

/** The cards and pages use the legacy snake_case `Job`; this is the one place the REST shape is converted to it. */
export const jobFromRecommended = (dto: RecommendedJobDto): Job => ({
    id: dto.id,
    title: dto.title,
    company: dto.company,
    logo: dto.logo ?? null,
    location: dto.location,
    work_type: dto.workType,
    level: dto.level,
    salary: dto.salary ?? undefined,
    deadline: dto.deadline ?? null,
    status: dto.status as JobStatus | undefined,
    created_at: dto.createdAt ?? undefined,
    category_name: dto.categoryName ?? undefined,
});

/**
 * Jobs picked for the signed-in seeker (their industry first, never one already applied to), or `null` when the call fails
 * for any reason: callers then show the ordinary latest jobs, so the home page never ends up empty because of this call.
 */
export const fetchRecommendedJobs = async (limit: number, signal?: AbortSignal): Promise<Job[] | null> => {
    const result = await rest<RecommendedJobDto[]>('/me/recommended-jobs', { query: { limit }, signal });
    return result.ok && Array.isArray(result.data) ? result.data.map(jobFromRecommended) : null;
};
