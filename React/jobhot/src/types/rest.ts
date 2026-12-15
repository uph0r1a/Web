// DTOs of the ASP.NET Core REST API (`/api/v1`). Hand-written to match backend/src/JobHot.Api/Endpoints/Dtos.cs
// until the OpenAPI spec exists (TODO §8). camelCase on the wire; dates are ISO strings.
import type { ApplicationStatus, JobStatus, UserStatus } from './api';

export interface EmployerSummary {
    activeJobs: number;
    pendingJobs: number;
    closedJobs: number;
    totalApplicants: number;
    newApplicants: number;
    shortlistedApplicants: number;
}

export interface EmployerJobSummary {
    id: number;
    title: string;
    location: string;
    workType: string;
    level: string;
    salary: string | null;
    status: JobStatus;
    deadline: string | null;
    createdAt: string | null;
    categoryName: string | null;
    applicationCount: number;
}

/** A full job (`GET /employer/jobs/{id}`). */
export interface EmployerJobDetail {
    id: number;
    title: string;
    company: string;
    location: string;
    workType: string;
    level: string;
    salary: string | null;
    description: string | null;
    requirements: string | null;
    benefits: string | null;
    responsibilities: string | null;
    quantity: number | null;
    gender: string | null;
    experience: string | null;
    categoryId: number | null;
    deadline: string | null;
    status: JobStatus;
}

/** Body of `POST /employer/jobs` and `PUT /employer/jobs/{id}` (PUT replaces: send every field). */
export interface EmployerJobBody {
    title: string;
    description: string;
    requirements: string | null;
    benefits: string | null;
    responsibilities: string | null;
    salary: string | null;
    location: string;
    workType: string;
    level: string;
    categoryId: number | null;
    quantity: number | null;
    gender: string | null;
    experience: string | null;
    deadline: string;
}

export interface Applicant {
    applicationId: number;
    jobId: number;
    jobTitle: string;
    status: ApplicationStatus;
    appliedAt: string | null;
    userId: number;
    fullName: string;
    email: string;
    phone: string | null;
    address: string | null;
    position: string | null;
    experience: string | null;
    /** Comma-separated, as the candidate typed it. */
    skills: string | null;
    hasCv: boolean;
    cvName: string | null;
}

/** `GET /categories` (public). */
export interface CategoryOption {
    id: number;
    name: string;
    icon: string | null;
    jobCount: number;
}

// ---- administration ------------------------------------------------------------------------------------------------
export interface AdminStatsDto {
    totalJobs: number;
    activeJobs: number;
    pendingJobs: number;
    totalUsers: number;
    totalEmployers: number;
    totalSeekers: number;
    totalCategories: number;
    totalApplications: number;
    categoryStats: Array<{ name: string; icon: string | null; jobCount: number }>;
}

export interface AdminUserRow {
    id: number;
    fullName: string;
    email: string;
    role: 'user' | 'employer';
    status: UserStatus;
    company: string | null;
    position: string | null;
    createdAt: string | null;
}

export interface AdminJobRow {
    id: number;
    title: string;
    company: string;
    location: string;
    workType: string;
    level: string;
    salary: string | null;
    status: JobStatus;
    createdAt: string | null;
    deadline: string | null;
    applicationCount: number;
    categoryId: number | null;
    categoryName: string | null;
    categoryIcon: string | null;
}

export interface AdminCategoryRow {
    id: number;
    name: string;
    icon: string | null;
    createdAt: string | null;
    jobCount: number;
}

// ---- inbox + audit trail -------------------------------------------------------------------------------------------
export interface ContactMessage {
    id: number;
    name: string;
    email: string;
    message: string;
    createdAt: string | null;
}

export interface Rating {
    id: number;
    rating: number;
    comment: string | null;
    createdAt: string | null;
}

export interface RatingSummary {
    count: number;
    average: number;
    /** Ratings per star; index 0 = one star … index 4 = five stars. */
    distribution: number[];
}

export interface AuditEntry {
    id: number;
    adminId: number;
    adminName: string | null;
    adminEmail: string | null;
    action: string;
    targetType: string;
    targetId: number | null;
    targetLabel: string | null;
    details: string | null;
    /** ISO, UTC (ends in Z). */
    createdAt: string;
}
