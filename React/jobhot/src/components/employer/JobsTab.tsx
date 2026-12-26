import { useState } from 'react';
import { ClipboardList, Copy, Plus, Pencil, Trash2 } from 'lucide-react';
import { PageHead, FilterPills, ConfirmDialog, TableWrap, Th, Td } from '../dashboard/kit';
import Pagination from '../dashboard/Pagination';
import Button from '../ui/Button';
import { EmptyState, ErrorState } from '../ui/States';
import Skeleton from '../ui/Skeleton';
import { useToast } from '../ui/Toast';
import { useRest } from '../../hooks/useRest';
import { useRestAll } from '../../hooks/useRestAll';
import { rest } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { EmployerJobDetail, EmployerJobSummary } from '../../types/rest';
import { JobStatusChip, PAGE_SIZE } from './constants';
import JobFormDialog from './JobFormDialog';
import * as schemas from '../../lib/apiSchemas';

const FILTERS = [
    { value: 'all', label: 'Tất cả' },
    { value: 'active', label: 'Đang tuyển' },
    { value: 'pending', label: 'Chờ duyệt' },
    { value: 'closed', label: 'Đã đóng' },
    { value: 'rejected', label: 'Bị từ chối' },
];

interface JobsTabProps {
    /** Called after anything changed so the parent can refresh its counters. */
    onChanged: () => void;
    version: number;
}

const JobsTab = ({ onChanged, version }: JobsTabProps) => {
    const toast = useToast();
    const [filter, setFilter] = useState('all');
    const [page, setPage] = useState(1);
    const list = useRest('/employer/jobs', schemas.paged(schemas.employerJobSummary), { status: filter === 'all' ? undefined : filter, page, pageSize: PAGE_SIZE, v: version });
    const categories = useRestAll('/categories', schemas.category);

    const [form, setForm] = useState<{ job: EmployerJobDetail | null; copyOf?: EmployerJobDetail } | null>(null);
    const [copyingId, setCopyingId] = useState<number | null>(null);
    const [removing, setRemoving] = useState<EmployerJobSummary | null>(null);
    const [busyId, setBusyId] = useState<number | null>(null);

    const jobs = list.data?.items ?? [];

    // `version` is part of the list query, so bumping it (onChanged) refetches the list. When the change took the last
    // row off a later page (deleted, or moved out of the active status filter), step back one page first.
    const changed = (removesRow: boolean) => {
        if (removesRow && page > 1 && jobs.length === 1) setPage(page - 1);
        onChanged();
    };

    // Editing and copying both need the whole posting, which the list does not carry.
    const loadJob = async (id: number) => {
        setBusyId(id);
        const result = await rest(`/employer/jobs/${id}`, { schema: schemas.employerJobDetail });
        setBusyId(null);

        if (!result.ok || !result.data) {
            toast(result.message || 'Không tải được tin tuyển dụng.', 'error');
            return null;
        }
        return result.data;
    };

    const openEdit = async (job: EmployerJobSummary) => {
        const detail = await loadJob(job.id);
        if (detail) setForm({ job: detail });
    };

    // NEW-173: nothing is written here; the copy exists only once the employer submits the form, as a new posting.
    const openCopy = async (job: EmployerJobSummary) => {
        setCopyingId(job.id);
        const detail = await loadJob(job.id);
        setCopyingId(null);
        if (detail) setForm({ job: null, copyOf: detail });
    };

    const changeStatus = async (job: EmployerJobSummary, action: 'close' | 'reopen') => {
        setBusyId(job.id);
        const result = await rest(`/employer/jobs/${job.id}/${action}`, { method: 'POST' });
        setBusyId(null);

        if (!result.ok) return toast(result.message || 'Có lỗi xảy ra. Vui lòng thử lại.', 'error');
        toast(action === 'close' ? 'Đã đóng tin tuyển dụng' : 'Đã mở lại tin, đang chờ quản trị viên duyệt');
        changed(filter !== 'all');
    };

    const remove = async () => {
        if (!removing) return;
        setBusyId(removing.id);
        const result = await rest(`/employer/jobs/${removing.id}`, { method: 'DELETE' });
        setBusyId(null);
        setRemoving(null);

        if (!result.ok) return toast(result.message || 'Không thể xóa tin. Vui lòng thử lại.', 'error');
        toast('Đã xóa tin tuyển dụng');
        changed(true);
    };

    return (
        <>
            <PageHead
                title="Quản lý tin đăng"
                sub={list.data ? `${list.data.total} tin tuyển dụng` : undefined}
                action={
                    <Button onClick={() => setForm({ job: null })}>
                        <Plus className="size-4" aria-hidden="true" />
                        Tạo tin mới
                    </Button>
                }
            />

            <div className="mb-5">
                <FilterPills
                    label="Lọc theo trạng thái"
                    value={filter}
                    onChange={(value) => {
                        setFilter(value);
                        setPage(1);
                    }}
                    options={FILTERS}
                />
            </div>

            {list.error && !list.data ? (
                <ErrorState message={list.error} onRetry={list.reload} className="rounded-card border border-line bg-surface" />
            ) : !list.data ? (
                <div className="space-y-3" role="status" aria-label="Đang tải">
                    <Skeleton className="h-24" />
                    <Skeleton className="h-24" />
                    <Skeleton className="h-24" />
                </div>
            ) : jobs.length === 0 ? (
                <EmptyState icon={ClipboardList} title="Chưa có tin tuyển dụng" className="rounded-card border border-line bg-surface">
                    {filter === 'all' ? 'Nhấn “Tạo tin mới” để bắt đầu tuyển dụng.' : 'Không có tin nào ở trạng thái này.'}
                </EmptyState>
            ) : (
                <div className={list.loading ? 'opacity-60' : undefined} aria-busy={list.loading}>
                    <TableWrap stack>
                        <thead>
                            <tr>
                                <Th>Tin tuyển dụng</Th>
                                <Th>Trạng thái</Th>
                                <Th>Ứng viên</Th>
                                <Th>Hạn nộp</Th>
                                <Th>Thao tác</Th>
                            </tr>
                        </thead>
                        <tbody>
                            {jobs.map((job) => (
                                <tr key={job.id}>
                                    <Td>
                                        <p className="text-[15px] font-bold break-words">{job.title}</p>
                                        <p className="tnum mt-1 text-[13px] text-muted">{[job.salary, job.location, job.workType, job.level].filter(Boolean).join(' · ')}</p>
                                        <p className="tnum text-[13px] text-muted">{[job.categoryName, job.createdAt && `Đăng ngày ${formatDate(job.createdAt)}`].filter(Boolean).join(' · ')}</p>
                                        {job.status === 'rejected' && <p className="mt-1 max-w-72 text-[13px] text-danger">Lý do từ chối: {job.rejectReason}. Hãy sửa tin rồi gửi duyệt lại.</p>}
                                        {job.status === 'pending' && <p className="mt-1 text-[13px] text-warn-ink">Tin này chưa hiển thị công khai — đang chờ quản trị viên duyệt.</p>}
                                    </Td>
                                    <Td>
                                        <JobStatusChip status={job.status} />
                                    </Td>
                                    <Td className="tnum whitespace-nowrap">
                                        {job.applicationCount} <span className="@3xl:sr-only">ứng viên</span>
                                    </Td>
                                    <Td className="tnum whitespace-nowrap">
                                        <span className="text-muted @3xl:hidden">Hạn nộp: </span>
                                        {job.deadline ? formatDate(job.deadline) : '—'}
                                    </Td>
                                    <Td>
                                        <div className="flex flex-wrap gap-2 @3xl:flex-nowrap">
                                            {job.status === 'closed' || job.status === 'rejected' ? (
                                                <Button variant="secondary" size="sm" className="h-11 lg:h-9" disabled={busyId === job.id} onClick={() => void changeStatus(job, 'reopen')}>
                                                    {job.status === 'rejected' ? 'Gửi duyệt lại' : 'Mở lại'}
                                                </Button>
                                            ) : (
                                                <Button variant="secondary" size="sm" className="h-11 lg:h-9" disabled={busyId === job.id} onClick={() => void changeStatus(job, 'close')}>
                                                    Đóng tin
                                                </Button>
                                            )}
                                            <Button
                                                variant="soft"
                                                size="sm"
                                                className="h-11 lg:h-9"
                                                loading={busyId === job.id && copyingId === null && form === null && removing === null}
                                                onClick={() => void openEdit(job)}
                                            >
                                                <Pencil className="size-4" aria-hidden="true" />
                                                Sửa
                                            </Button>
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                className="h-11 lg:h-9"
                                                aria-label={`Sao chép tin ${job.title}`}
                                                loading={copyingId === job.id}
                                                disabled={busyId === job.id}
                                                onClick={() => void openCopy(job)}
                                            >
                                                <Copy className="size-4" aria-hidden="true" />
                                                Sao chép
                                            </Button>
                                            <Button
                                                variant="dangerSoft"
                                                size="sm"
                                                className="h-11 min-w-11 lg:h-9"
                                                aria-label={`Xóa tin ${job.title}`}
                                                disabled={busyId === job.id}
                                                onClick={() => setRemoving(job)}
                                            >
                                                <Trash2 className="size-4" aria-hidden="true" />
                                            </Button>
                                        </div>
                                    </Td>
                                </tr>
                            ))}
                        </tbody>
                    </TableWrap>
                </div>
            )}

            {list.data && <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} disabled={list.loading} />}

            {form && (
                <JobFormDialog
                    job={form.job}
                    copyOf={form.copyOf}
                    categories={categories.data ?? []}
                    onClose={() => setForm(null)}
                    onSaved={(created) => {
                        setForm(null);
                        toast(created ? 'Đã đăng tin — đang chờ quản trị viên duyệt' : 'Đã lưu thay đổi');
                        if (created) setFilter('all');
                        if (created) setPage(1);
                        changed(false);
                    }}
                />
            )}

            {removing && (
                <ConfirmDialog title="Xóa tin tuyển dụng?" confirmLabel="Xóa" loading={busyId === removing.id} onClose={() => setRemoving(null)} onConfirm={() => void remove()}>
                    Bạn sắp xóa <strong className="text-ink">“{removing.title}”</strong>. Hành động này không thể hoàn tác.
                    {removing.applicationCount > 0 && ' Tin đã có ứng viên không thể xóa — hãy đóng tin thay vì xóa.'}
                </ConfirmDialog>
            )}
        </>
    );
};

export default JobsTab;
