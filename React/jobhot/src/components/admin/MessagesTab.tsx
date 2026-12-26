import SortSelect from './SortSelect';
import { useState } from 'react';
import { Mail, MessageSquare } from 'lucide-react';
import { FilterPills, PageHead } from '../dashboard/kit';
import Pagination from '../dashboard/Pagination';
import { DenseInput } from '../ui/Field';
import Button from '../ui/Button';
import Chip, { type ChipTone } from '../ui/Chip';
import { useToast } from '../ui/Toast';
import { rest } from '../../lib/api';
import type { ContactMessage } from '../../types/rest';
import { EmptyState, ErrorState } from '../ui/States';
import Skeleton from '../ui/Skeleton';
import { useRest } from '../../hooks/useRest';
import { useDebounced } from '../../hooks/useDebounced';
import { cleanQuery, formatDateTime } from '../../lib/format';
import { ADMIN_PAGE_SIZE } from './constants';
import * as schemas from '../../lib/apiSchemas';

type Status = 'unhandled' | 'in_progress' | 'resolved';

// The API declares a plain string; a value this build does not know reads as unhandled.
const statusOf = (message: ContactMessage): Status => (message.status in STATUS ? (message.status as Status) : 'unhandled');

const STATUS: Record<Status, { label: string; tone: ChipTone }> = {
    unhandled: { label: 'Chưa xử lý', tone: 'warn' },
    in_progress: { label: 'Đang xử lý', tone: 'info' },
    resolved: { label: 'Đã xử lý', tone: 'success' },
};

/** The buttons a message offers, by where it stands now. */
const MOVES: Record<Status, { to: Status; label: string }[]> = {
    unhandled: [
        { to: 'in_progress', label: 'Nhận xử lý' },
        { to: 'resolved', label: 'Đánh dấu đã xử lý' },
    ],
    in_progress: [
        { to: 'resolved', label: 'Đánh dấu đã xử lý' },
        { to: 'unhandled', label: 'Trả về chưa xử lý' },
    ],
    resolved: [{ to: 'unhandled', label: 'Mở lại' }],
};

/** What visitors sent through the contact form, and where each one stands (NEW-179). The sender's IP address is never sent to the browser. */
const MessagesTab = () => {
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [sort, setSort] = useState('-created');
    const sortBy = (value: string) => {
        setSort(value);
        setPage(1);
    };
    const term = useDebounced(cleanQuery(search));
    const [status, setStatus] = useState<Status | 'all'>('all');
    const [busy, setBusy] = useState<number | null>(null);
    const toast = useToast();

    const list = useRest('/admin/messages', schemas.paged(schemas.contactMessage), {
        search: term || undefined,
        status: status === 'all' ? undefined : status,
        sort,
        page,
        pageSize: ADMIN_PAGE_SIZE,
    });
    const messages = list.data?.items ?? [];

    const move = async (message: ContactMessage, to: Status) => {
        setBusy(message.id);
        const result = await rest(`/admin/messages/${message.id}/status`, { method: 'PUT', body: { status: to } });
        setBusy(null);

        if (!result.ok) return toast(result.message || 'Không lưu được trạng thái', 'error');
        toast(`Tin nhắn của ${message.name}: ${STATUS[to].label.toLowerCase()}`);
        // The last row of a later page leaves a filtered view: step back instead of showing an empty page.
        if (status !== 'all' && page > 1 && messages.length === 1) setPage(page - 1);
        else list.reload();
    };

    return (
        <>
            <PageHead title="Liên hệ từ khách truy cập" sub={list.data ? `${list.data.total} tin nhắn${term || status !== 'all' ? ' phù hợp' : ''}` : undefined} />
            <div className="mb-4 flex flex-wrap items-center gap-3">
                <FilterPills
                    label="Lọc theo trạng thái"
                    value={status}
                    onChange={(value) => {
                        setStatus(value as Status | 'all');
                        setPage(1);
                    }}
                    options={[{ value: 'all', label: 'Tất cả' }, ...Object.entries(STATUS).map(([value, { label }]) => ({ value, label }))]}
                />
                <DenseInput
                    aria-label="Tìm trong tin nhắn"
                    type="search"
                    value={search}
                    onChange={(event) => {
                        setSearch(event.target.value);
                        setPage(1);
                    }}
                    placeholder="Tìm theo tên, email, nội dung"
                    className="max-w-xs"
                />
                <SortSelect
                    value={sort}
                    onChange={sortBy}
                    options={[
                        ['-created', 'Mới nhất'],
                        ['created', 'Cũ nhất'],
                        ['name', 'Tên A → Z'],
                        ['email', 'Email A → Z'],
                    ]}
                />
            </div>

            {list.error && !list.data ? (
                <ErrorState message={list.error} onRetry={list.reload} className="rounded-card border border-line bg-surface" />
            ) : !list.data ? (
                <div className="space-y-3" role="status" aria-label="Đang tải">
                    <Skeleton className="h-24" />
                    <Skeleton className="h-24" />
                </div>
            ) : messages.length === 0 ? (
                <EmptyState icon={MessageSquare} title="Chưa có tin nhắn" className="rounded-card border border-line bg-surface">
                    {term ? 'Thử đổi từ khóa tìm kiếm.' : status === 'all' ? 'Tin nhắn từ biểu mẫu liên hệ sẽ xuất hiện ở đây.' : 'Không có tin nhắn nào ở trạng thái này.'}
                </EmptyState>
            ) : (
                <ul className={list.loading ? 'flex flex-col gap-3 opacity-60' : 'flex flex-col gap-3'} aria-busy={list.loading}>
                    {messages.map((message) => (
                        <li key={message.id} className="rounded-card border border-line bg-surface p-4">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <p className="text-[15px] font-bold">{message.name}</p>
                                    <a className="inline-flex min-h-11 items-center gap-1.5 text-[13px] text-muted underline-offset-4 hover:underline" href={`mailto:${message.email}`}>
                                        <Mail className="size-3.5" aria-hidden="true" />
                                        {message.email}
                                    </a>
                                </div>
                                <time className="tnum text-xs text-muted" dateTime={message.createdAt ?? undefined}>
                                    {formatDateTime(message.createdAt)}
                                </time>
                            </div>
                            {/* Plain text: React escapes it, and whitespace-pre-wrap keeps the sender's line breaks. `reading` sets the measure, line-height and wrapping (UI-03). */}
                            <p className="reading mt-3 whitespace-pre-wrap text-[15px]">{message.message}</p>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                <Chip tone={STATUS[statusOf(message)].tone}>{STATUS[statusOf(message)].label}</Chip>
                                {message.resolvedAt && (
                                    <span className="tnum text-xs text-muted">
                                        Xử lý lúc <time dateTime={message.resolvedAt}>{formatDateTime(message.resolvedAt)}</time>
                                    </span>
                                )}
                                <span className="flex flex-wrap gap-2 sm:ml-auto">
                                    {MOVES[statusOf(message)].map(({ to, label }) => (
                                        <Button
                                            key={to}
                                            variant="secondary"
                                            aria-label={`${label}: tin nhắn của ${message.name}`}
                                            disabled={busy !== null || list.loading}
                                            onClick={() => void move(message, to)}
                                        >
                                            {label}
                                        </Button>
                                    ))}
                                </span>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {list.data && <Pagination page={page} pageSize={ADMIN_PAGE_SIZE} total={list.data.total} onPage={setPage} disabled={list.loading} />}
        </>
    );
};

export default MessagesTab;
