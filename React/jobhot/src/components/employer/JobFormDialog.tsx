import { Suspense, lazy, useState, type ChangeEvent, type FormEvent } from 'react';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import { TextField, SelectField } from '../ui/Field';
import { Notice } from '../ui/States';
import { rest } from '../../lib/api';
import { jobFormSchema, type JobFormValues } from '../../lib/formSchemas';
import { fieldErrors } from '../../lib/zod';
import { cleanQuery, nfc } from '../../lib/format';
import type { CategoryOption, EmployerJobBody, EmployerJobDetail } from '../../types/rest';
import Skeleton from '../ui/Skeleton';
import { EXPERIENCES, JOB_TYPES, LEVELS, LOCATIONS, withCurrent } from './constants';
import { WORK_MODES } from '../../lib/workModes';

// The editor library is only downloaded by an employer who opens this form.
const RichTextField = lazy(() => import('./RichTextField'));

type Errors = Partial<Record<keyof JobFormValues, string>>;
type ControlEvent = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

interface JobFormDialogProps {
    /** `null` = a new posting. */
    job: EmployerJobDetail | null;
    /** NEW-173: an earlier posting that pre-fills a new one. Only read when `job` is null; nothing of its deadline, status or history is carried over. */
    copyOf?: EmployerJobDetail | undefined;
    categories: CategoryOption[];
    onClose: () => void;
    onSaved: (created: boolean) => void;
}

/** Today as yyyy-MM-dd in Vietnam (UTC+7, no DST) — the same "today" the API uses for deadlines (ADR 0003 rule 4). */
export const todayInVietnam = (now: Date = new Date()): string => new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

const orNull = (value: string): string | null => (value.trim() === '' ? null : value);

export const validateJobForm = (values: JobFormValues, today: string): Errors => fieldErrors(jobFormSchema(today), values);

/**
 * Create / edit a posting. `PUT` replaces the whole job, so the form carries every editable field and passes the ones it
 * does not show (gender) through untouched — editing must never silently blank data.
 */
const JobFormDialog = ({ job, copyOf, categories, onClose, onSaved }: JobFormDialogProps) => {
    // where the fields come from: the posting being edited, the one being copied, or nothing
    const source = job ?? copyOf;
    const [form, setForm] = useState<JobFormValues>({
        title: source?.title ?? '',
        salary: source?.salary ?? '',
        location: source ? source.location : (LOCATIONS[0] ?? ''),
        categoryId: source?.categoryId ? String(source.categoryId) : '',
        workType: source ? source.workType : (JOB_TYPES[0] ?? ''),
        level: source ? source.level : (LEVELS[1] ?? ''),
        quantity: source?.quantity ? String(source.quantity) : '',
        experience: source?.experience ?? '',
        workMode: source?.workMode ?? '',
        // a copy needs its own closing date
        deadline: job?.deadline ?? '',
        description: source?.description ?? '',
        requirements: source?.requirements ?? '',
        responsibilities: source?.responsibilities ?? '',
        benefits: source?.benefits ?? '',
    });
    const [errors, setErrors] = useState<Errors>({});
    const [serverError, setServerError] = useState('');
    const [saving, setSaving] = useState(false);

    const today = todayInVietnam();
    const set = (key: keyof JobFormValues) => (event: ControlEvent) => setForm((current) => ({ ...current, [key]: event.target.value }));

    const setText = (key: keyof JobFormValues) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setServerError('');

        const found = validateJobForm(form, today);
        setErrors(found);
        if (Object.keys(found).length > 0) return;

        const body: EmployerJobBody = {
            title: cleanQuery(form.title),
            description: nfc(form.description).trim(),
            requirements: orNull(nfc(form.requirements).trim()),
            benefits: orNull(nfc(form.benefits).trim()),
            responsibilities: orNull(nfc(form.responsibilities).trim()),
            salary: orNull(cleanQuery(form.salary)),
            location: form.location,
            workType: form.workType,
            level: form.level,
            categoryId: form.categoryId ? Number(form.categoryId) : null,
            quantity: form.quantity ? Number(form.quantity) : null,
            gender: source?.gender ?? null,
            experience: orNull(form.experience),
            workMode: orNull(form.workMode),
            deadline: form.deadline,
        };

        setSaving(true);
        const result = job ? await rest(`/employer/jobs/${job.id}`, { method: 'PUT', body }) : await rest('/employer/jobs', { method: 'POST', body });
        setSaving(false);

        if (!result.ok) return setServerError(result.message || 'Có lỗi xảy ra. Vui lòng thử lại.');
        onSaved(!job);
    };

    return (
        <Dialog size="lg" title={job ? 'Chỉnh sửa tin tuyển dụng' : copyOf ? 'Sao chép tin tuyển dụng' : 'Tạo tin tuyển dụng mới'} onClose={onClose}>
            <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-5">
                {!job && <Notice tone="info">Tin mới sẽ ở trạng thái “Chờ duyệt” cho tới khi quản trị viên duyệt, sau đó mới hiển thị công khai.</Notice>}
                {!job && copyOf && <Notice tone="info">Nội dung được chép từ “{copyOf.title}”. Chưa có gì được lưu: hãy kiểm tra lại, chọn hạn nộp mới rồi bấm đăng.</Notice>}
                {serverError && <Notice>{serverError}</Notice>}

                <TextField label="Tiêu đề công việc" required value={form.title} error={errors.title} onChange={set('title')} maxLength={200} placeholder="VD: Lập trình viên Full Stack" />
                <div className="grid gap-5 sm:grid-cols-2">
                    <TextField label="Mức lương" optional value={form.salary} onChange={set('salary')} maxLength={100} placeholder="VD: 20-35 triệu" />
                    <SelectField label="Địa điểm" required value={form.location} error={errors.location} onChange={set('location')}>
                        {source && !source.location && <option value="">Chưa ghi, hãy chọn</option>}
                        {withCurrent(LOCATIONS, source?.location).map((item) => (
                            <option key={item}>{item}</option>
                        ))}
                    </SelectField>
                    <SelectField label="Danh mục" optional value={form.categoryId} onChange={set('categoryId')}>
                        <option value="">Không chọn</option>
                        {/* The posting's own category stays visible when the list has not loaded or no longer has it. */}
                        {source?.categoryId && !categories.some((item) => item.id === source.categoryId) && <option value={source.categoryId}>{source.categoryName ?? 'Danh mục hiện tại'}</option>}
                        {categories.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </SelectField>
                    <SelectField label="Loại công việc" required value={form.workType} error={errors.workType} onChange={set('workType')}>
                        {source && !source.workType && <option value="">Chưa ghi, hãy chọn</option>}
                        {withCurrent(JOB_TYPES, source?.workType).map((item) => (
                            <option key={item}>{item}</option>
                        ))}
                    </SelectField>
                    <SelectField label="Cấp bậc" required value={form.level} error={errors.level} onChange={set('level')}>
                        {source && !source.level && <option value="">Chưa ghi, hãy chọn</option>}
                        {withCurrent(LEVELS, source?.level).map((item) => (
                            <option key={item}>{item}</option>
                        ))}
                    </SelectField>
                    <SelectField label="Nơi làm việc" optional value={form.workMode} onChange={set('workMode')}>
                        <option value="">Không ghi</option>
                        {WORK_MODES.map((mode) => (
                            <option key={mode.key} value={mode.key}>
                                {mode.label}
                            </option>
                        ))}
                    </SelectField>
                    <SelectField label="Kinh nghiệm" optional value={form.experience} onChange={set('experience')}>
                        <option value="">Không chọn</option>
                        {withCurrent(EXPERIENCES, source?.experience).map((item) => (
                            <option key={item}>{item}</option>
                        ))}
                    </SelectField>
                    <TextField label="Số lượng tuyển" optional type="number" min={1} max={10000} value={form.quantity} error={errors.quantity} onChange={set('quantity')} />
                    <TextField label="Hạn nộp hồ sơ" required type="date" min={today} value={form.deadline} error={errors.deadline} onChange={set('deadline')} />
                </div>
                <Suspense fallback={<Skeleton className="h-96" />}>
                    <RichTextField
                        label="Mô tả công việc"
                        required
                        value={form.description}
                        error={errors.description}
                        onChange={setText('description')}
                        placeholder="Mô tả chi tiết về công việc, trách nhiệm…"
                    />
                    <RichTextField label="Yêu cầu kỹ năng" lines value={form.requirements} onChange={setText('requirements')} placeholder="Mỗi yêu cầu một dòng" />
                    <RichTextField label="Trách nhiệm" lines value={form.responsibilities} onChange={setText('responsibilities')} placeholder="Mỗi ý một dòng" />
                    <RichTextField label="Quyền lợi" lines value={form.benefits} onChange={setText('benefits')} placeholder="Mỗi quyền lợi một dòng" />
                </Suspense>
                <div className="flex justify-end gap-3">
                    <Button variant="secondary" onClick={onClose}>
                        Hủy
                    </Button>
                    <Button type="submit" loading={saving}>
                        {saving ? 'Đang lưu' : job ? 'Lưu thay đổi' : 'Đăng tuyển dụng'}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
};

export default JobFormDialog;
