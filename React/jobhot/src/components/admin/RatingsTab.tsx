import Button from '../ui/Button';
import { useToast } from '../ui/Toast';
import { rest } from '../../lib/api';
import SortSelect from './SortSelect';
import { useState } from 'react';
import { Star } from 'lucide-react';
import { PageHead, Panel, FilterPills, BarRow } from '../dashboard/kit';
import Pagination from '../dashboard/Pagination';
import { EmptyState, ErrorState } from '../ui/States';
import Skeleton from '../ui/Skeleton';
import { useRest } from '../../hooks/useRest';
import { formatDateTime } from '../../lib/format';
import { ADMIN_PAGE_SIZE } from './constants';
import * as schemas from '../../lib/apiSchemas';

const Stars = ({ value }: { value: number }) => (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${value} trên 5 sao`}>
        {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} className={n <= value ? 'size-4 fill-current text-ember' : 'size-4 text-line'} aria-hidden="true" />
        ))}
    </span>
);

/** The ratings visitors left for the site: summary, distribution, the comments, and which of them the landing page shows (FEAT-22). */
const RatingsTab = () => {
    const [stars, setStars] = useState('all');
    const [page, setPage] = useState(1);
    const [sort, setSort] = useState('-created');
    const sortBy = (value: string) => {
        setSort(value);
        setPage(1);
    };

    const summary = useRest('/admin/ratings/summary', schemas.ratingSummary);
    const list = useRest('/admin/ratings', schemas.paged(schemas.rating), { rating: stars === 'all' ? undefined : stars, sort, page, pageSize: ADMIN_PAGE_SIZE });
    const ratings = list.data?.items ?? [];
    const toast = useToast();
    const [busy, setBusy] = useState<number | null>(null);

    const publish = async (id: number, published: boolean) => {
        setBusy(id);
        const result = await rest(`/admin/ratings/${id}/publication`, { method: 'PUT', body: { published } });
        setBusy(null);
        if (!result.ok) return toast(result.message || 'Không lưu được.', 'error');
        toast(published ? 'Đã đưa nhận xét lên trang chủ.' : 'Đã gỡ nhận xét khỏi trang chủ.');
        list.reload();
    };
    const max = Math.max(...(summary.data?.distribution ?? [0]), 1);

    return (
        <>
            <PageHead title="Đánh giá của khách truy cập" sub={summary.data ? `${summary.data.count} đánh giá` : undefined} />

            {summary.error && !summary.data ? (
                <ErrorState message={summary.error} onRetry={summary.reload} className="mb-6 rounded-card border border-line bg-surface" />
            ) : summary.data ? (
                <div className="mb-6 grid gap-4 md:grid-cols-[220px_1fr]">
                    <Panel title="Điểm trung bình">
                        <p className="tnum font-display text-5xl font-bold" aria-label={`Điểm trung bình ${summary.data.average.toFixed(1)} trên 5`}>
                            {summary.data.count === 0 ? '—' : summary.data.average.toFixed(1)}
                        </p>
                        <p className="mt-1 text-sm text-muted">trên 5 sao</p>
                    </Panel>
                    <Panel title="Phân bố theo số sao">
                        {[5, 4, 3, 2, 1].map((n) => (
                            <BarRow key={n} label={`${n} sao`} value={summary.data?.distribution[n - 1] ?? 0} max={max} />
                        ))}
                    </Panel>
                </div>
            ) : (
                <Skeleton className="mb-6 h-40" />
            )}

            <div className="mb-4 flex flex-wrap items-center gap-3">
                <FilterPills
                    label="Lọc theo số sao"
                    value={stars}
                    onChange={(value) => {
                        setStars(value);
                        setPage(1);
                    }}
                    options={[{ value: 'all', label: 'Tất cả' }, ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} sao` }))]}
                />
                <SortSelect
                    value={sort}
                    onChange={sortBy}
                    options={[
                        ['-created', 'Mới nhất'],
                        ['created', 'Cũ nhất'],
                        ['-rating', 'Nhiều sao nhất'],
                        ['rating', 'Ít sao nhất'],
                    ]}
                />
            </div>

            {list.error && !list.data ? (
                <ErrorState message={list.error} onRetry={list.reload} className="rounded-card border border-line bg-surface" />
            ) : !list.data ? (
                <div className="space-y-3" role="status" aria-label="Đang tải">
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                </div>
            ) : ratings.length === 0 ? (
                <EmptyState icon={Star} title="Chưa có đánh giá" className="rounded-card border border-line bg-surface">
                    {stars === 'all' ? 'Đánh giá của khách truy cập sẽ xuất hiện ở đây.' : 'Không có đánh giá nào ở mức sao này.'}
                </EmptyState>
            ) : (
                <ul className={list.loading ? 'flex flex-col gap-3 opacity-60' : 'flex flex-col gap-3'} aria-busy={list.loading}>
                    {ratings.map((rating) => (
                        <li key={rating.id} className="rounded-card border border-line bg-surface p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Stars value={rating.rating} />
                                <time className="tnum text-xs text-muted" dateTime={rating.createdAt ?? undefined}>
                                    {formatDateTime(rating.createdAt)}
                                </time>
                            </div>
                            <p className={rating.comment ? 'reading mt-3 whitespace-pre-wrap text-[15px]' : 'mt-3 text-sm text-muted'}>{rating.comment || 'Không có nhận xét.'}</p>
                            {rating.comment?.trim() && rating.rating >= 4 && (
                                <Button
                                    variant={rating.published ? 'soft' : 'secondary'}
                                    size="sm"
                                    className="mt-3 h-11 lg:h-9"
                                    loading={busy === rating.id}
                                    onClick={() => void publish(rating.id, !rating.published)}
                                >
                                    {rating.published ? 'Gỡ khỏi trang chủ' : 'Đưa lên trang chủ'}
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {list.data && <Pagination page={page} pageSize={ADMIN_PAGE_SIZE} total={list.data.total} onPage={setPage} disabled={list.loading} />}
        </>
    );
};

export default RatingsTab;
