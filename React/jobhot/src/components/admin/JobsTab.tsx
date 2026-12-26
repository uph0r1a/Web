import { useState, type FormEvent } from 'react';
import { ClipboardList, Check, Ban } from 'lucide-react';
import { PageHead, FilterPills, TableWrap, Th, SortTh, Td, ConfirmDialog } from '../dashboard/kit';
import Pagination from '../dashboard/Pagination';
import Button from '../ui/Button';
import { DenseInput, TextArea } from '../ui/Field';
import Dialog from '../ui/Dialog';
import { EmptyState, ErrorState } from '../ui/States';
import Skeleton from '../ui/Skeleton';
import { useToast } from '../ui/Toast';
import { useRest } from '../../hooks/useRest';
import { useDebounced } from '../../hooks/useDebounced';
import { rest } from '../../lib/api';
import { cleanQuery, formatDate } from '../../lib/format';
import type { AdminJobRow, AdminStatsDto } from '../../types/rest';
import { ADMIN_PAGE_SIZE, JobStatusChip } from './constants';
import * as schemas from '../../lib/apiSchemas';
import type { AdminJobBody } from '../../lib/api.generated';

interface JobsTabProps {
    stats: AdminStatsDto | undefined;
    onChanged: () => void;
    version: number;
}

const JobsTab = ({ stats, onChanged, version }: JobsTabProps) => {
    const toast = useToast();
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('all');
    const [page, setPage] = useState(1);
    const [sort, setSort] = useState('-created');
    const term = useDebounced(cleanQuery(search));
    const sortBy = (value: string) => {
        setSort(value);
        setPage(1);
    };

    const list = useRest('/admin/jobs', schemas.paged(schemas.adminJob), {
        search: term || undefined,
        status: status === 'all' ? undefined : status,
        sort,
        page,
        pageSize: ADMIN_PAGE_SIZE,
        v: version,
    });
    const [removing, setRemoving] = useState<AdminJobRow | null>(null);
    const [rejecting, setRejecting] = useState<AdminJobRow | null>(null);
    const [busyId, setBusyId] = useState<number | null>(null);

    const rows = list.data?.items ?? [];

    // `version` is part of the list query, so bumping it (onChanged) refetches the list. When the change took the last
    // row off a later page (deleted, or moved out of the status filter), step back one page first.
    const changed = (removesRow: boolean) => {
        if (removesRow && page > 1 && rows.length === 1) setPage(page - 1);
        onChanged();
    };

    const approve = async (job: AdminJobRow) => {
        setBusyId(job.id);
        const result = await rest(`/admin/jobs/${job.id}/approve`, { method: 'POST' });
        setBusyId(null);

        // 409 = somebody else approved it meanwhile: the list is stale, not the action wrong.
        if (!result.ok) {
            toast(result.message || 'Không thể duyệt bài đăng', 'error');
            if (result.status === 409) changed(status !== 'all');
            return;
        }
        toast('Đã duyệt bài đăng');
        changed(status !== 'all');
    };

    const close = async (job: AdminJobRow) => {
        setBusyId(job.id);
        const result = await rest(`/admin/jobs/${job.id}`, { method: 'PATCH', body: { status: 'closed' } satisfies AdminJobBody });
        setBusyId(null);

        if (!result.ok) return toast(result.message || 'Không thể đóng bài đăng', 'error');
        toast('Đã đóng bài đăng');
        changed(status !== 'all');
    };

    const reopen = async (job: AdminJobRow) => {
        setBusyId(job.id);
        const result = await rest(`/admin/jobs/${job.id}/reopen`, { method: 'POST' });
        setBusyId(null);

        if (!result.ok) return toast(result.message || 'Không thể mở lại bài đăng', 'error');
        toast(job.status === 'rejected' ? 'Đã đưa bài đăng về hàng chờ duyệt' : 'Đã mở lại bài đăng');
        changed(status !== 'all');
    };

    const reject = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!rejecting) return;
        const reason = String(new FormData(event.currentTarget).get('reason')).trim();
        setBusyId(rejecting.id);
        const result = await rest(`/admin/jobs/${rejecting.id}/reject`, { method: 'POST', body: { reason } });
        setBusyId(null);

        if (!result.ok) return toast(result.message || 'Không thể từ chối bài đăng', 'error');
        setRejecting(null);
        toast('Đã từ chối bài đăng và gửi lý do cho nhà tuyển dụng');
        changed(status !== 'all');
    };

    const remove = async () => {
        if (!removing) return;
        setBusyId(removing.id);
        const result = await rest(`/admin/jobs/${removing.id}`, { method: 'DELETE' });
        setBusyId(null);
        setRemoving(null);

        if (!result.ok) return toast(result.message || 'Không thể xóa bài đăng', 'error');
        toast('Đã xóa bài đăng');
        changed(true);
    };

    const counts: Record<string, number | undefined> = stats ? { all: stats.totalJobs, active: stats.activeJobs, pending: stats.pendingJobs } : {};
    const pill = (value: string, label: string) => {
        const count = counts[value];
        return count === undefined ? { value, label } : { value, label, count };
    };

    const jobs = rows;

    return (
        <>
            <PageHead title="Quản lý bài đăng" sub={list.data ? `${list.data.total} bài đăng` : undefined} />
            <div className="mb-4 flex flex-wrap items-center gap-3">
                <FilterPills
                    label="Lọc theo trạng thái"
                    value={status}
                    onChange={(value) => {
                        setStatus(value);
                        // The moderation queue is worked from the oldest posting; every other view starts with the newest.
                        setSort(value === 'pending' ? 'created' : '-created');
                        setPage(1);
                    }}
                    options={[pill('all', 'Tất cả'), pill('pending', 'Chờ duyệt'), pill('active', 'Đang tuyển'), pill('closed', 'Đã đóng'), pill('rejected', 'Bị từ chối')]}
                />
                <DenseInput
                    aria-label="Tìm tiêu đề hoặc công ty"
                    type="search"
                    value={search}
                    onChange={(event) => {
                        setSearch(event.target.value);
                        setPage(1);
                    }}
                    placeholder="Tìm tiêu đề, công ty"
                    className="ml-auto max-w-60"
                />
            </div>

            {list.error && !list.data ? (
                <ErrorState message={list.error} onRetry={list.reload} className="rounded-card border border-line bg-surface" />
            ) : !list.data ? (
                <div className="space-y-3" role="status" aria-label="Đang tải">
                    <Skeleton className="h-12" />
                    <Skeleton className="h-64" />
                </div>
            ) : jobs.length === 0 ? (
                <EmptyState icon={ClipboardList} title="Không tìm thấy bài đăng" className="rounded-card border border-line bg-surface">
                    Thử đổi bộ lọc tìm kiếm.
                </EmptyState>
            ) : (
                <div className={list.loading ? 'opacity-60' : undefined} aria-busy={list.loading}>
                    <TableWrap>
                        <thead>
                            <tr>
                                <SortTh column="title" sort={sort} onSort={sortBy}>
                                    Tiêu đề
                                </SortTh>
                                <SortTh column="company" sort={sort} onSort={sortBy}>
                                    Công ty
                                </SortTh>
                                <Th>Danh mục</Th>
                                <Th>Địa điểm</Th>
                                <SortTh column="applications" sort={sort} onSort={sortBy}>
                                    Ứng viên
                                </SortTh>
                                <Th>Trạng thái</Th>
                                <SortTh column="created" sort={sort} onSort={sortBy}>
                                    Ngày đăng
                                </SortTh>
                                <Th>Hành động</Th>
                            </tr>
                        </thead>
                        <tbody>
                            {jobs.map((j) => (
                                <tr key={j.id} className="hover:bg-cream">
                                    <Td className="max-w-56">
                                        <p className="truncate font-bold">{j.title}</p>
                                    </Td>
                                    <Td className="whitespace-nowrap text-muted">{j.company}</Td>
                                    <Td className="whitespace-nowrap text-muted">{j.categoryName || '—'}</Td>
                                    <Td className="whitespace-nowrap text-muted">{j.location}</Td>
                                    <Td className="tnum text-muted">{j.applicationCount}</Td>
                                    <Td>
                                        <JobStatusChip status={j.status} />
                                        {j.rejectReason && <p className="mt-1 max-w-56 text-[13px] text-muted">{j.rejectReason}</p>}
                                    </Td>
                                    <Td className="tnum whitespace-nowrap text-muted">{formatDate(j.createdAt)}</Td>
                                    <Td>
                                        <div className="flex gap-2">
                                            {j.status === 'pending' && (
                                                <>
                                                    <Button variant="soft" size="sm" className="h-11 lg:h-9" disabled={busyId === j.id} onClick={() => void approve(j)}>
                                                        <Check className="size-4" aria-hidden="true" />
                                                        Duyệt
                                                    </Button>
                                                    <Button variant="secondary" size="sm" className="h-11 lg:h-9" disabled={busyId === j.id} onClick={() => setRejecting(j)}>
                                                        Từ chối
                                                    </Button>
                                                </>
                                            )}
                                            {(j.status === 'closed' || j.status === 'rejected') && (
                                                <Button variant="soft" size="sm" className="h-11 lg:h-9" disabled={busyId === j.id} onClick={() => void reopen(j)}>
                                                    Mở lại
                                                </Button>
                                            )}
                                            {j.status === 'active' && (
                                                <Button variant="secondary" size="sm" className="h-11 lg:h-9" disabled={busyId === j.id} onClick={() => void close(j)}>
                                                    <Ban className="size-4" aria-hidden="true" />
                                                    Đóng
                                                </Button>
                                            )}
                                            <Button variant="dangerSoft" size="sm" className="h-11 lg:h-9" disabled={busyId === j.id} onClick={() => setRemoving(j)}>
                                                Xóa
                                            </Button>
                                        </div>
                                    </Td>
                                </tr>
                            ))}
                        </tbody>
                    </TableWrap>
                </div>
            )}

            {list.data && <Pagination page={page} pageSize={ADMIN_PAGE_SIZE} total={list.data.total} onPage={setPage} disabled={list.loading} />}

            {rejecting && (
                <Dialog title="Từ chối bài đăng" onClose={() => setRejecting(null)}>
                    <form onSubmit={(event) => void reject(event)} className="flex flex-col gap-4">
                        <p>
                            “{rejecting.title}” của {rejecting.company}. Nhà tuyển dụng sẽ nhận được lý do qua email.
                        </p>
                        <TextArea label="Lý do từ chối" name="reason" rows={4} maxLength={500} required />
                        <Button type="submit" loading={busyId === rejecting.id}>
                            Từ chối bài đăng
                        </Button>
                    </form>
                </Dialog>
            )}

            {removing && (
                <ConfirmDialog title="Xóa bài đăng?" confirmLabel="Xóa bài đăng" loading={busyId === removing.id} onClose={() => setRemoving(null)} onConfirm={() => void remove()}>
                    Xóa bài đăng <strong className="text-ink">“{removing.title}”</strong> của <strong className="text-ink">{removing.company}</strong>? Hành động này không thể hoàn tác.
                    {removing.applicationCount > 0 && (
                        <>
                            {' '}
                            <strong className="text-ink">{removing.applicationCount} hồ sơ ứng tuyển</strong> của bài đăng này vẫn được giữ lại cho ứng viên và nhà tuyển dụng.
                        </>
                    )}
                </ConfirmDialog>
            )}
        </>
    );
};

export default JobsTab;
