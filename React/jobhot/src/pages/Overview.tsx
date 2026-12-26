import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Bookmark, CalendarClock, FileText, MessageSquare } from 'lucide-react';
import { statusOf } from '../components/applications/status';
import { progress, readLibrary } from '../components/cv/model';
import Button from '../components/ui/Button';
import Chip from '../components/ui/Chip';
import Skeleton from '../components/ui/Skeleton';
import { Notice } from '../components/ui/States';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { useRest } from '../hooks/useRest';
import { useRestAll } from '../hooks/useRestAll';
import * as schemas from '../lib/apiSchemas';
import { useSession } from '../lib/auth';
import { daysLeft, formatDate, isExpired } from '../lib/format';
import { jobPath } from '../lib/jobUrl';

const SHOWN = 5;
const SOON_DAYS = 3;
/** Statuses where the employer has moved the application forward, so the seeker may have something to do. */
const ADVANCED = ['shortlisted', 'interview', 'hired'];

const link = 'inline-flex min-h-11 items-center rounded-md font-semibold text-ember-deep underline-offset-4 hover:underline focus-ring';

const Panel = ({ title, className, children }: { title: string; className?: string; children: ReactNode }) => {
    const id = useId();
    return (
        <section aria-labelledby={id} className={`rounded-card border border-line bg-surface p-5 sm:p-6 ${className ?? ''}`}>
            <h2 id={id} className="mb-4 text-2xl">
                {title}
            </h2>
            {children}
        </section>
    );
};

const Loading = () => (
    <div role="status" aria-label="Đang tải">
        <Skeleton className="mb-3 h-5 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
    </div>
);

const Failed = ({ message }: { message: string }) => <Notice>{message}</Notice>;

/** UI-11: the seeker's own summary. Every panel loads and fails on its own; the full pages stay where they are. */
const OverviewBody = ({ onRetry }: { onRetry: () => void }) => {
    const session = useSession();
    const profile = useRest('/me/profile', schemas.profile);
    const applications = useRestAll('/me/applications', schemas.application);
    const saved = useRestAll('/me/saved-jobs', schemas.savedJob);
    // The newest page of conversations: enough for an unread count without reading a whole inbox.
    const threads = useRest('/messages', schemas.paged(schemas.thread), { page: 1, pageSize: 50 });

    const user = profile.data;
    const library = user ? readLibrary(user.email || session.email || '') : null;
    const drafts = library?.items.length ?? 0;
    const completeness = user
        ? progress(
              {
                  name: user.fullName,
                  position: user.position ?? '',
                  email: user.email,
                  phone: user.phone ?? '',
                  address: user.address ?? '',
                  skills: user.skills ?? '',
                  bio: user.bio ?? '',
              },
              Boolean(user.cvName) || drafts > 0,
          )
        : null;

    const recent = [...(applications.data ?? [])].sort((a, b) => (b.appliedAt ?? '').localeCompare(a.appliedAt ?? ''));
    const appliedTo = new Set(recent.map((item) => item.jobId));
    const closing = (saved.data ?? []).filter((item) => {
        const left = daysLeft(item.deadline);
        return left !== null && left <= SOON_DAYS && !isExpired(item.deadline) && !appliedTo.has(item.jobId);
    });
    const advanced = recent.filter((item) => ADVANCED.includes(item.status)).slice(0, SHOWN);
    const unread = (threads.data?.items ?? []).reduce((sum, thread) => sum + thread.unread, 0);

    const checking = (!applications.data && !applications.error) || (!saved.data && !saved.error) || threads.loading;
    const incomplete = Boolean(applications.error || saved.error || threads.error);
    const nothing = !checking && !incomplete && unread === 0 && closing.length === 0 && advanced.length === 0;

    return (
        <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Cần chú ý" className="lg:col-span-2">
                <ul className="flex flex-col">
                    {unread > 0 && (
                        <li>
                            <Link className={`${link} gap-2`} to="/messages">
                                <MessageSquare className="size-5" aria-hidden="true" />
                                {unread} tin nhắn chưa đọc
                            </Link>
                        </li>
                    )}
                    {advanced.map((item) => (
                        <li key={`a${item.id}`}>
                            <Link className={`${link} gap-2`} to="/applications">
                                <Bell className="size-5 shrink-0" aria-hidden="true" />
                                {item.title}: {statusOf(item.status).label}
                            </Link>
                        </li>
                    ))}
                    {closing.map((item) => (
                        <li key={`s${item.jobId}`}>
                            <Link className={`${link} gap-2`} to={jobPath({ id: item.jobId, title: item.title })}>
                                <CalendarClock className="size-5 shrink-0" aria-hidden="true" />
                                {item.title}: còn {daysLeft(item.deadline)} ngày để ứng tuyển
                            </Link>
                        </li>
                    ))}
                </ul>
                {checking && <Loading />}
                {incomplete && <p className="text-muted">Chưa kiểm tra được đầy đủ vì một phần dữ liệu không tải được.</p>}
                {nothing && <p className="text-muted">Không có gì cần chú ý.</p>}
            </Panel>

            <Panel title="Đơn ứng tuyển">
                {applications.error ? (
                    <Failed message={applications.error} />
                ) : !applications.data ? (
                    <Loading />
                ) : recent.length === 0 ? (
                    <>
                        <p className="text-muted">Bạn chưa ứng tuyển công việc nào.</p>
                        <Button as={Link} to="/jobs" className="mt-4">
                            Tìm việc làm
                        </Button>
                    </>
                ) : (
                    <>
                        <p className="tnum mb-3 text-muted">{recent.length} đơn, mới nhất trước</p>
                        <ol className="border-l-2 border-line">
                            {recent.slice(0, SHOWN).map((item) => {
                                const status = statusOf(item.status);
                                const Icon = status.icon;
                                return (
                                    <li key={item.id} className="py-2 pl-4">
                                        <p className="tnum text-sm text-muted">Ứng tuyển ngày {formatDate(item.appliedAt)}</p>
                                        <Link className="inline-flex min-h-11 items-center rounded-md font-bold hover:underline focus-ring" to={jobPath({ id: item.jobId, title: item.title })}>
                                            {item.title}
                                        </Link>
                                        <p className="text-sm text-muted">{item.company}</p>
                                        <Chip tone={status.tone}>
                                            <Icon className="size-3.5" aria-hidden="true" />
                                            {status.label}
                                        </Chip>
                                    </li>
                                );
                            })}
                        </ol>
                        <Link className={link} to="/applications">
                            Xem tất cả đơn
                        </Link>
                    </>
                )}
            </Panel>

            <Panel title="Việc làm đã lưu">
                {saved.error ? (
                    <Failed message={saved.error} />
                ) : !saved.data ? (
                    <Loading />
                ) : saved.data.length === 0 ? (
                    <p className="text-muted">Bạn chưa lưu việc làm nào.</p>
                ) : (
                    <ul className="flex flex-col gap-3">
                        {saved.data.slice(0, SHOWN).map((item) => (
                            <li key={item.jobId} className="flex gap-3">
                                <Bookmark className="mt-1 size-5 shrink-0" aria-hidden="true" />
                                <div className="min-w-0">
                                    <Link className="inline-flex min-h-11 items-center rounded-md font-bold hover:underline focus-ring" to={jobPath({ id: item.jobId, title: item.title })}>
                                        {item.title}
                                    </Link>
                                    <p className="text-sm text-muted">
                                        {item.company}
                                        {item.deadline && ` · ${isExpired(item.deadline) ? 'Hết hạn' : `Hạn ${formatDate(item.deadline)}`}`}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
                <Link className={link} to="/saved">
                    Xem việc đã lưu
                </Link>
            </Panel>

            <Panel title="Hồ sơ">
                {profile.error ? (
                    <Failed message={profile.error} />
                ) : !completeness ? (
                    <Loading />
                ) : (
                    <>
                        <p className="tnum text-lg font-bold">Hoàn thiện {completeness.score}%</p>
                        <progress
                            className="mt-2 h-3 w-full appearance-none overflow-hidden rounded-pill border-0 bg-sunken [&::-moz-progress-bar]:bg-ember [&::-webkit-progress-bar]:bg-sunken [&::-webkit-progress-value]:bg-ember"
                            max={100}
                            value={completeness.score}
                            aria-label="Mức độ hoàn thiện hồ sơ"
                        />
                        {completeness.missing.length > 0 && <p className="mt-2 text-muted">Còn thiếu: {completeness.missing.join(', ')}.</p>}
                    </>
                )}
                <Link className={link} to="/account">
                    Cập nhật hồ sơ
                </Link>
            </Panel>

            <Panel title="CV của bạn">
                {profile.error ? (
                    <Failed message={profile.error} />
                ) : !user ? (
                    <Loading />
                ) : (
                    <ul className="flex flex-col gap-2">
                        <li className="flex items-center gap-2">
                            <FileText className="size-5 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 break-words">{user.cvName ? `CV đã tải lên: ${user.cvName}` : 'Chưa tải CV lên. Nhà tuyển dụng chưa nhận được tệp CV của bạn.'}</span>
                        </li>
                        <li className="tnum text-muted">{library === null ? 'Không đọc được thư viện CV trên trình duyệt này.' : `${drafts} bản CV nháp trên trình duyệt này`}</li>
                    </ul>
                )}
                <Link className={link} to="/account">
                    Quản lý CV
                </Link>
            </Panel>

            {(profile.error || applications.error || saved.error || threads.error) && (
                <Button variant="secondary" onClick={onRetry} className="justify-self-start">
                    Tải lại
                </Button>
            )}
        </div>
    );
};

const Overview = () => {
    useDocumentTitle('Tổng quan');
    // A retry remounts the panels, so every request runs again.
    const [attempt, setAttempt] = useState(0);

    return (
        <div className="mx-auto max-w-page px-page pb-16 pt-6 md:pt-10">
            <h1 className="text-4xl md:text-5xl">Tổng quan</h1>
            <OverviewBody key={attempt} onRetry={() => setAttempt((value) => value + 1)} />
        </div>
    );
};

export default Overview;
