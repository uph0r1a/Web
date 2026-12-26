import { CheckCircle2, Clock3, Eye, HelpCircle, XCircle, type LucideIcon } from 'lucide-react';
import type { ChipTone } from '../ui/Chip';

interface Status {
    label: string;
    tone: ChipTone;
    icon: LucideIcon;
}

// Each status has a label AND an icon — colour is never the only signal.
const STATUS: Record<string, { label: string; tone: ChipTone; icon: LucideIcon }> = {
    new: { label: 'Đang chờ', tone: 'warn', icon: Clock3 },
    reviewing: { label: 'Đang xét', tone: 'info', icon: Eye },
    shortlisted: { label: 'Phù hợp', tone: 'success', icon: CheckCircle2 },
    interview: { label: 'Phỏng vấn', tone: 'info', icon: Eye },
    hired: { label: 'Đã tuyển', tone: 'success', icon: CheckCircle2 },
    rejected: { label: 'Từ chối', tone: 'danger', icon: XCircle },
    withdrawn: { label: 'Đã rút đơn', tone: 'neutral', icon: HelpCircle },
};
const UNKNOWN: { label: string; tone: ChipTone; icon: LucideIcon } = { label: 'Không rõ', tone: 'neutral', icon: HelpCircle };

export const statusOf = (status: string): Status => STATUS[status] ?? UNKNOWN;
