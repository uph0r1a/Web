// Hand-written DTOs for the current PHP API (TODO §8). Replace with generated types once the .NET OpenAPI spec exists.

export type Role = 'user' | 'employer' | 'admin';
/** Value sent when registering; the API stores it as `user` / `employer`. */
export type RegisterRole = 'job_seeker' | 'employer';
export type JobStatus = 'pending' | 'active' | 'closed';
export type ApplicationStatus = 'new' | 'reviewing' | 'shortlisted' | 'rejected';
export type UserStatus = 'active' | 'suspended';

// Vocabulary of the job form and the filters (TODO TS-07). The lists are the single source: the unions are derived from them, so a list and its type cannot drift.
// `jobs.work_type` / `jobs.level` are free text (VARCHAR 50) that the API does not validate yet (BUG-12), so a value *read* from the API can be outside
// these unions: DTO fields stay `string` and are narrowed with `isWorkType` / `isLevel`. Values the app *offers* come from these lists.
export const WORK_TYPES = ['Full-time', 'Part-time', 'Freelancer', 'Thực tập'] as const;
export type WorkType = (typeof WORK_TYPES)[number];
export const LEVELS = ['Thực tập sinh', 'Nhân viên', 'Senior', 'Trưởng nhóm', 'Manager', 'Giám đốc'] as const;
export type Level = (typeof LEVELS)[number];

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value);
export const isWorkType = (value: unknown): value is WorkType => isOneOf(WORK_TYPES, value);
export const isLevel = (value: unknown): value is Level => isOneOf(LEVELS, value);

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data?: T;
}

export interface RelatedJob {
  id: number | string;
  title: string;
  company: string;
  location?: string;
  salary?: string;
}

export interface Job {
  id: number | string;
  title: string;
  company: string;
  logo?: string | null;
  location?: string;
  work_type?: string;
  level?: string;
  salary?: string;
  deadline?: string | null;
  status?: JobStatus;
  created_at?: string;
  category_name?: string;
  description?: string;
  requirements?: string;
  benefits?: string;
  responsibilities?: string;
  quantity?: number | string | null;
  gender?: string;
  experience?: string;
  company_size?: string;
  company_field?: string;
  company_address?: string;
  company_website?: string;
  company_description?: string;
  related_jobs?: RelatedJob[];
}

export interface Category {
  label: string;
  icon?: string;
  count: number;
}

export interface LoginData {
  token: string;
  role: Role;
  name?: string;
  industry?: string;
  company?: string;
  avatar?: string;
}

export interface JobStatusFlags {
  applied: boolean;
  saved: boolean;
}

/** One row of `get-applied-jobs`. */
export interface AppliedJob {
  id: number | string;
  job_id: number | string;
  status: ApplicationStatus;
  applied_at?: string;
  title: string;
  company: string;
  logo?: string | null;
  location?: string;
  salary?: string;
}

export interface UserProfile {
  full_name?: string;
  email?: string;
  phone?: string;
  dob?: string;
  gender?: string;
  address?: string;
  position?: string;
  experience?: string;
  industry?: string;
  skills?: string;
  bio?: string;
  cv_name?: string;
}

export interface EmployerProfile {
  company?: string;
  email?: string;
  phone?: string;
  address?: string;
  website?: string;
  company_size?: string;
  industry?: string;
  bio?: string;
}
