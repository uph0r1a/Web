import { useCallback, useEffect, useMemo, useRef, Suspense, lazy, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, SearchX, Briefcase, BookmarkPlus, BellRing, BellOff } from 'lucide-react';
import SearchBar from '../components/jobs/SearchBar';
import Skeleton from '../components/ui/Skeleton';
import JobCard from '../components/jobs/JobCard';
import { matchesText } from '../lib/searchText';
import { workModeLabel } from '../lib/workModes';
import Button from '../components/ui/Button';
import Chip from '../components/ui/Chip';
import Dialog from '../components/ui/Dialog';
import { Checkbox, SelectField, TextField } from '../components/ui/Field';
import { JobListSkeleton } from '../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../components/ui/States';
import useSavedJobs from '../hooks/useSavedJobs';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { cleanQuery, cx, isPublicJob } from '../lib/format';
import type { Job } from '../types/api';
import { fetchJobs } from '../lib/jobs';
import useMediaQuery from '../hooks/useMediaQuery';
import { SORTS, readSort, sortJobs } from '../lib/jobSort';
import { POSTED_WITHIN, SALARY_BANDS, matchesPosted, matchesSalary, readPosted, readSalary, type PostedKey, type SalaryKey } from '../lib/jobFilters';
import { searchQuery } from '../lib/savedSearches';
import useSavedSearches, { type SearchItem } from '../hooks/useSavedSearches';
import { useSession } from '../lib/auth';
import { useLoginPrompt } from '../providers/AppProviders';
import { clearRecentJobs, readRecentJobs } from '../lib/recentJobs';
import { jobPath } from '../lib/jobUrl';

const PAGE_SIZE = 10;
/** Tailwind's `xl`: below it, filters, list and a readable job do not fit side by side. */
const TWO_PANES = '(min-width: 1280px)';
// Downshift and tailwind-merge stay out of the first download (UI-17 budget): the job list is part of it, these two controls are not.
// The keyword box is fetched at once, so the plain input below is only on screen for a moment.
const loadKeywordInput = () => import('../components/jobs/KeywordInput');
const KeywordInput = lazy(loadKeywordInput);
const Combobox = lazy(() => import('../components/ui/Combobox'));
// only wide screens show it
const JobPreview = lazy(() => import('../components/jobs/JobPreview'));

type FilterParam = 'type' | 'level' | 'category' | 'mode' | 'experience' | 'company';
type Selected = Record<FilterParam, string[]>;

const GROUPS: ReadonlyArray<{ param: FilterParam; title: string; field: 'work_type' | 'level' | 'category_name' | 'work_mode' | 'experience' | 'company' }> = [
    { param: 'type', title: 'Hình thức', field: 'work_type' },
    { param: 'level', title: 'Cấp bậc', field: 'level' },
    { param: 'category', title: 'Ngành nghề', field: 'category_name' },
    { param: 'mode', title: 'Nơi làm việc', field: 'work_mode' },
    { param: 'experience', title: 'Kinh nghiệm', field: 'experience' },
    { param: 'company', title: 'Công ty', field: 'company' },
];

const NONE: Selected = { type: [], level: [], category: [], mode: [], experience: [], company: [] };
const valueLabel = (param: FilterParam, value: string): string => (param === 'mode' ? workModeLabel(value) || value : value);

const readList = (params: URLSearchParams, key: string): string[] => [...new Set([...params.getAll(`${key}[]`), ...params.getAll(key).flatMap((value) => value.split('|'))].filter(Boolean))];

interface FilterGroupsProps {
    options: Record<FilterParam, string[]>;
    selected: Selected;
    onToggle: (param: FilterParam, value: string) => void;
    salary: SalaryKey;
    posted: PostedKey;
    onRange: (change: { salary?: SalaryKey; posted?: PostedKey }) => void;
    idPrefix: string;
}

const FilterGroups = ({ options, selected, onToggle, salary, posted, onRange, idPrefix }: FilterGroupsProps) => (
    <div className="flex flex-col gap-6">
        <SelectField label="Mức lương" hint="Chỉ gồm tin ghi lương bằng VND." value={salary} onChange={(event) => onRange({ salary: readSalary(event.target.value) })}>
            <option value="">Mọi mức lương</option>
            {SALARY_BANDS.map(({ key, label }) => (
                <option key={key} value={key}>
                    {label}
                </option>
            ))}
        </SelectField>
        <SelectField label="Đăng trong" value={posted} onChange={(event) => onRange({ posted: readPosted(event.target.value) })}>
            <option value="">Mọi thời điểm</option>
            {POSTED_WITHIN.map(({ key, label }) => (
                <option key={key} value={key}>
                    {label}
                </option>
            ))}
        </SelectField>
        {GROUPS.map(({ param, title }) => {
            const list = options[param];
            if (list.length === 0) return null;

            // too many companies for a column of boxes: pick them one at a time, each becomes a removable chip
            if (param === 'company')
                return (
                    <Suspense key={param} fallback={<Skeleton className="h-20" />}>
                        <Combobox
                            label={title}
                            options={list.filter((value) => !selected.company.includes(value))}
                            value=""
                            onChange={(value) => value && onToggle(param, value)}
                            placeholder="Gõ tên công ty"
                        />
                    </Suspense>
                );

            return (
                <fieldset key={param}>
                    <legend className="mb-1.5 text-sm font-bold">{title}</legend>
                    {list.map((value) => (
                        <Checkbox key={value} label={valueLabel(param, value)} checked={selected[param].includes(value)} onChange={() => onToggle(param, value)} id={`${idPrefix}-${param}-${value}`} />
                    ))}
                </fieldset>
            );
        })}
    </div>
);

const Jobs = () => {
    useDocumentTitle('Việc làm');
    const [params, setParams] = useSearchParams();
    const { toggle, isSaved } = useSavedJobs();

    const keyword = params.get('keyword') ?? '';
    const location = params.get('location') ?? '';
    const sort = readSort(params.get('sort'));
    const salary = readSalary(params.get('salary'));
    const posted = readPosted(params.get('posted'));
    const openJob = params.get('job');
    const twoPanes = useMediaQuery(TWO_PANES);
    const selected: Selected = {
        type: readList(params, 'type'),
        level: readList(params, 'level'),
        category: readList(params, 'category'),
        mode: readList(params, 'mode'),
        experience: readList(params, 'experience'),
        company: readList(params, 'company'),
    };

    const [draftKeyword, setDraftKeyword] = useState(keyword);
    const [draftLocation, setDraftLocation] = useState(location);
    const [jobs, setJobs] = useState<Job[] | null>(null);
    const [error, setError] = useState('');
    const [visible, setVisible] = useState(PAGE_SIZE);
    const [sheet, setSheet] = useState<{ location: string; keyword: string; selected: Selected; salary: SalaryKey; posted: PostedKey } | null>(null);
    const openSheet = () => setSheet({ location: draftLocation, keyword: draftKeyword, selected, salary, posted });

    // Keep the inputs in step with the URL (back/forward, chip removal, links from the landing page).
    useEffect(() => {
        setDraftKeyword(keyword);
        setDraftLocation(location);
    }, [keyword, location]);

    const activeRequest = useRef<AbortController | null>(null);
    const load = useCallback(async () => {
        activeRequest.current?.abort();
        const request = new AbortController();
        activeRequest.current = request;
        setError('');
        setJobs(null);
        // every public job once: search and filters run here, without accents (FEAT-08)
        const result = await fetchJobs({}, request.signal);
        if (request.signal.aborted) return;

        if (result.ok) setJobs(result.jobs.filter(isPublicJob));
        else {
            setJobs([]);
            setError(result.message || 'Không tải được danh sách việc làm.');
        }
    }, []);

    useEffect(() => {
        void load();
        return () => activeRequest.current?.abort();
    }, [load]);
    // a new search starts from the first page; opening a job in the side pane is not a new search
    const search = searchQuery(params);
    useEffect(() => {
        setVisible(PAGE_SIZE);
    }, [search]);

    const searches = useSavedSearches();
    const saved = searches.items;
    const { isLoggedIn, role } = useSession();
    const requireLogin = useLoginPrompt();
    // employers and administrators have no alerts; a visitor is offered them and asked to sign in
    const alertsOffered = !isLoggedIn || role === 'user';
    const [recent, setRecent] = useState(readRecentJobs);

    const update = (changes: Record<string, string | string[]>) => {
        const next = new URLSearchParams(params);
        Object.entries(changes).forEach(([key, value]) => {
            next.delete(key);
            if (Array.isArray(value)) {
                next.delete(`${key}[]`);
                value.forEach((item) => next.append(`${key}[]`, item));
            } else if (value) next.set(key, value);
        });
        setParams(next, { replace: true });
    };

    useEffect(() => void loadKeywordInput(), []);
    const words = useMemo(() => (jobs ?? []).flatMap((job) => [job.title, job.company, job.category_name ?? '']).filter(Boolean), [jobs]);
    const pickSuggestion = (value: string) => {
        setDraftKeyword(value);
        update({ keyword: value });
    };
    const keywordInput = (className: string, placeholder: string, field: (input: ReactNode) => ReactNode = (input) => input) => (
        <Suspense
            fallback={field(
                <input
                    aria-label="Từ khoá"
                    type="search"
                    value={draftKeyword}
                    onChange={(event) => setDraftKeyword(event.target.value)}
                    className={className}
                    placeholder={placeholder}
                    enterKeyHint="search"
                />,
            )}
        >
            <KeywordInput value={draftKeyword} onChange={setDraftKeyword} onPick={pickSuggestion} words={words} className={className} placeholder={placeholder} field={field} />
        </Suspense>
    );

    const submitSearch = () => update({ keyword: cleanQuery(draftKeyword), location: cleanQuery(draftLocation) });

    const toggleFilter = (param: FilterParam, value: string) => {
        const list = selected[param];
        update({ [param]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] });
    };

    // Facet options come from the loaded jobs (plus anything already selected, so a chip can always be removed).
    const options = useMemo(() => {
        const result: Record<FilterParam, string[]> = { type: [], level: [], category: [], mode: [], experience: [], company: [] };
        GROUPS.forEach(({ param, field }) => {
            const counts = new Map<string, number>();
            (jobs ?? []).forEach((job) => job[field] && counts.set(job[field], (counts.get(job[field]) ?? 0) + 1));
            selected[param].forEach((value) => !counts.has(value) && counts.set(value, 0));
            result[param] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi')).map(([value]) => value);
        });
        return result;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `selected` is derived from `params`
    }, [jobs, params]);

    const results = useMemo(
        () =>
            sortJobs(
                (jobs ?? []).filter(
                    (job) =>
                        GROUPS.every(({ param, field }) => selected[param].length === 0 || selected[param].includes(job[field] ?? '')) &&
                        matchesSalary(job, salary) &&
                        matchesPosted(job, posted) &&
                        matchesText(keyword, job.title, job.company, job.category_name, job.location, job.description, job.requirements, job.responsibilities, job.benefits) &&
                        matchesText(location, job.location),
                ),
                sort,
            ),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `selected`, `salary`, `posted` and `sort` are derived from `params`
        [jobs, params],
    );

    const activeChips = [
        ...(keyword ? [{ key: 'keyword', label: `“${keyword}”`, remove: () => update({ keyword: '' }) }] : []),
        ...(location ? [{ key: 'location', label: location, remove: () => update({ location: '' }) }] : []),
        ...(salary ? [{ key: 'salary', label: SALARY_BANDS.find((band) => band.key === salary)?.label ?? salary, remove: () => update({ salary: '' }) }] : []),
        ...(posted ? [{ key: 'posted', label: POSTED_WITHIN.find((item) => item.key === posted)?.label ?? posted, remove: () => update({ posted: '' }) }] : []),
        ...GROUPS.flatMap(({ param }) => selected[param].map((value) => ({ key: `${param}-${value}`, label: valueLabel(param, value), remove: () => toggleFilter(param, value) }))),
    ];

    const clearAll = () => setParams(sort ? { sort } : {}, { replace: true });

    const stored: SearchItem | undefined = saved.find((item) => item.query === search);
    const canSave = activeChips.length > 0 && !stored;
    const searchLabel = () => activeChips.map((chip) => chip.label).join(' · ');
    const askAlerts = () => {
        if (!requireLogin('để nhận email khi có việc mới')) return;
        if (stored) searches.setAlerts(stored, true);
        else searches.save(search, searchLabel(), true);
    };

    const current = twoPanes ? (results.find((job) => String(job.id) === openJob) ?? results[0]) : undefined;
    // a plain click shows the job beside the list; a modified one (new tab or window) keeps the link's own behaviour
    const openBeside = (event: MouseEvent, id: Job['id']) => {
        if (!twoPanes || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (!(event.target as Element).closest('a')) return;
        event.preventDefault();
        update({ job: String(id) });
    };

    return (
        <div className="mx-auto max-w-page px-page pb-16 pt-6 md:pt-10">
            <h1 className="mb-5 text-4xl md:mb-6 md:text-5xl">Việc làm</h1>

            <SearchBar
                keyword={draftKeyword}
                location={draftLocation}
                onKeywordChange={setDraftKeyword}
                onLocationChange={setDraftLocation}
                onSubmit={submitSearch}
                hideLocationOnMobile
                keywordInput={(className, field) => keywordInput(className, 'Vị trí, kỹ năng, công ty', field)}
                className="max-md:hidden"
            />

            <div className="flex gap-3 lg:hidden md:mt-4">
                <form
                    role="search"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submitSearch();
                    }}
                    className="relative flex-1 md:hidden"
                >
                    {keywordInput('h-12 w-full rounded-control border-2 border-ink bg-surface px-4 text-base placeholder:text-muted focus-ring', 'Vị trí, kỹ năng')}
                </form>
                <Button variant="secondary" size="lg" className="h-12 border-2" onClick={openSheet}>
                    <SlidersHorizontal className="size-4" aria-hidden="true" />
                    Lọc <span className="hidden md:inline">việc làm</span>
                </Button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-muted">
                {activeChips.length > 0 && <span>Đang lọc:</span>}
                {activeChips.map((chip) => (
                    <button key={chip.key} type="button" onClick={chip.remove} aria-label={`Bỏ lọc ${chip.label}`} className="rounded-pill focus-ring">
                        <Chip tone="ember" className="gap-1.5 hover:brightness-95">
                            {chip.label}
                            <X className="size-3.5" aria-hidden="true" />
                        </Chip>
                    </button>
                ))}
                {activeChips.length > 0 && (
                    <button type="button" onClick={clearAll} className="rounded-md px-1 font-semibold text-ember-deep underline-offset-4 hover:underline focus-ring">
                        Xóa tất cả
                    </button>
                )}
                <span className="tnum ml-auto" aria-live="polite">
                    {jobs === null || error ? '' : `${results.length} kết quả`}
                </span>
            </div>

            {saved.length > 0 && (
                <section aria-label="Tìm kiếm đã lưu" className="mt-3">
                    <ul className="flex flex-wrap items-center gap-2 text-sm">
                        <li className="text-muted">Đã lưu:</li>
                        {saved.map((item) => (
                            <li key={item.query} className="flex max-w-full items-center rounded-pill border border-line-strong bg-surface">
                                <button
                                    type="button"
                                    onClick={() => setParams(new URLSearchParams(item.query), { replace: true })}
                                    aria-current={item.query === search ? 'true' : undefined}
                                    className="min-h-11 truncate rounded-pill pl-4 pr-1 font-semibold focus-ring"
                                >
                                    {item.label}
                                </button>
                                {searches.remote && (
                                    <button
                                        type="button"
                                        onClick={() => searches.setAlerts(item, !item.alerts)}
                                        aria-pressed={item.alerts}
                                        aria-label={`Email việc mới cho ${item.label}`}
                                        className="flex size-11 shrink-0 items-center justify-center rounded-pill focus-ring"
                                    >
                                        {item.alerts ? <BellRing className="size-4 text-ember-deep" aria-hidden="true" /> : <BellOff className="size-4" aria-hidden="true" />}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => searches.remove(item)}
                                    aria-label={`Xóa tìm kiếm đã lưu ${item.label}`}
                                    className="flex size-11 shrink-0 items-center justify-center rounded-pill focus-ring"
                                >
                                    <X className="size-3.5" aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                <SelectField label="Sắp xếp" value={sort} onChange={(event) => update({ sort: event.target.value })} className="w-48">
                    {SORTS.map(({ key, label }) => (
                        <option key={key} value={key}>
                            {label}
                        </option>
                    ))}
                </SelectField>
                <div className="flex flex-wrap gap-2">
                    {canSave && (
                        <Button variant="secondary" onClick={() => searches.save(search, searchLabel())}>
                            <BookmarkPlus className="size-4" aria-hidden="true" />
                            Lưu tìm kiếm
                        </Button>
                    )}
                    {alertsOffered && activeChips.length > 0 && !stored?.alerts && (
                        <Button variant="secondary" onClick={askAlerts}>
                            <BellRing className="size-4" aria-hidden="true" />
                            Nhận email việc mới
                        </Button>
                    )}
                </div>
            </div>
            {searches.error && (
                <p role="alert" className="mt-2 text-sm text-danger">
                    {searches.error}
                </p>
            )}
            {recent.length > 0 && (
                <section aria-label="Đã xem gần đây" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted">Đã xem gần đây:</span>
                    {recent.map((job) => (
                        <Link key={job.id} to={jobPath(job)} className="inline-flex min-h-11 max-w-full items-center truncate rounded-pill border border-line bg-surface px-4 focus-ring">
                            {job.title} · {job.company}
                        </Link>
                    ))}
                    <button
                        type="button"
                        onClick={() => {
                            clearRecentJobs();
                            setRecent([]);
                        }}
                        className="min-h-11 rounded-md px-2 font-semibold text-ember-deep hover:underline focus-ring"
                    >
                        Xóa lịch sử
                    </button>
                </section>
            )}

            <div className={cx('mt-5 grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]', current && !error && 'xl:grid-cols-[220px_minmax(0,380px)_minmax(0,1fr)]')}>
                <aside aria-label="Bộ lọc" className="hidden rounded-card border border-line bg-surface p-5 lg:block">
                    <FilterGroups options={options} selected={selected} onToggle={toggleFilter} salary={salary} posted={posted} onRange={update} idPrefix="side" />
                </aside>

                <section aria-label="Kết quả tìm kiếm">
                    {jobs === null ? (
                        <JobListSkeleton />
                    ) : error ? (
                        <ErrorState message={error} onRetry={load} className="rounded-card border border-line bg-surface" />
                    ) : results.length === 0 ? (
                        <EmptyState
                            icon={activeChips.length ? SearchX : Briefcase}
                            title={activeChips.length ? 'Không tìm thấy việc phù hợp' : 'Chưa có tin tuyển dụng'}
                            action={
                                activeChips.length > 0 && (
                                    <Button variant="secondary" onClick={clearAll}>
                                        Xóa bộ lọc
                                    </Button>
                                )
                            }
                            className="rounded-card border border-line bg-surface"
                        >
                            {activeChips.length ? 'Thử đổi từ khoá hoặc bỏ bớt bộ lọc để xem thêm kết quả.' : 'Việc làm mới sẽ xuất hiện ở đây.'}
                        </EmptyState>
                    ) : (
                        <>
                            <ul className="flex flex-col gap-3">
                                {results.slice(0, visible).map((job) => (
                                    <li key={job.id} onClickCapture={(event) => openBeside(event, job.id)}>
                                        <JobCard headingLevel={2} job={job} current={current?.id === job.id} saved={isSaved(job.id)} onToggleSave={(item) => toggle(item.id)} />
                                    </li>
                                ))}
                            </ul>
                            {results.length > visible && (
                                <div className="mt-6 text-center">
                                    <Button variant="secondary" size="lg" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
                                        Xem thêm ({results.length - visible})
                                    </Button>
                                </div>
                            )}
                        </>
                    )}
                </section>

                {current && !error && (
                    <section
                        aria-label="Công việc đang xem"
                        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls on its own, so the keyboard must be able to reach it
                        tabIndex={0}
                        className="sticky top-24 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-card border border-line bg-surface p-6 focus-ring xl:block"
                    >
                        <Suspense fallback={<Skeleton className="h-96" />}>
                            <JobPreview key={current.id} id={current.id} />
                        </Suspense>
                    </section>
                )}
            </div>

            {sheet && (
                <Dialog variant="sheet" size="md" title="Bộ lọc" onClose={() => setSheet(null)}>
                    <div className="flex flex-col gap-6">
                        <TextField label="Từ khoá" value={sheet.keyword} onChange={(event) => setSheet({ ...sheet, keyword: event.target.value })} />
                        <TextField label="Địa điểm" list="job-locations" placeholder="Toàn quốc" value={sheet.location} onChange={(event) => setSheet({ ...sheet, location: event.target.value })} />
                        <FilterGroups
                            options={options}
                            selected={sheet.selected}
                            onToggle={(param, value) => {
                                const list = sheet.selected[param];
                                setSheet({ ...sheet, selected: { ...sheet.selected, [param]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] } });
                            }}
                            salary={sheet.salary}
                            posted={sheet.posted}
                            onRange={(change) => setSheet({ ...sheet, ...change })}
                            idPrefix="sheet"
                        />
                        <div className="sticky -bottom-6 flex gap-3 border-t border-line bg-surface pb-6 pt-4">
                            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setSheet({ keyword: '', location: '', selected: NONE, salary: '', posted: '' })}>
                                Xóa tất cả
                            </Button>
                            <Button
                                size="lg"
                                className="flex-1"
                                onClick={() => {
                                    const keyword = cleanQuery(sheet.keyword),
                                        location = cleanQuery(sheet.location);
                                    setDraftKeyword(keyword);
                                    setDraftLocation(location);
                                    update({ ...sheet.selected, keyword, location, salary: sheet.salary, posted: sheet.posted });
                                    setSheet(null);
                                }}
                            >
                                Áp dụng
                            </Button>
                        </div>
                    </div>
                </Dialog>
            )}
        </div>
    );
};

export default Jobs;
