import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Button from './Button';
import Dialog from './Dialog';
import { Checkbox, TextField } from './Field';
import { ToastProvider, useToast } from './Toast';

describe('shared primitives (DES-04)', () => {
    it('keeps a loading button disabled even when the caller passes disabled={false}', () => {
        render(
            <Button loading disabled={false}>
                Lưu
            </Button>,
        );
        expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    });

    it('describes a field only by text that is on the page', () => {
        render(<TextField label="Email" hint="Dùng email công ty." error="Email không hợp lệ." />);
        const input = screen.getByLabelText('Email');
        const ids = (input.getAttribute('aria-describedby') ?? '').split(' ');
        expect(ids.map((id) => document.getElementById(id)?.textContent)).toEqual(['Email không hợp lệ.']);
        expect(input).toHaveAttribute('aria-invalid', 'true');
    });

    it('wires a checkbox error to the box', () => {
        render(<Checkbox label="Đồng ý" error="Vui lòng đồng ý." />);
        const box = screen.getByRole('checkbox', { name: 'Đồng ý' });
        expect(box).toHaveAttribute('aria-invalid', 'true');
        expect(box).toHaveAccessibleDescription('Vui lòng đồng ý.');
        expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng đồng ý.');
    });

    it('keeps the page scroll locked until the last dialog closes (NEW-170)', () => {
        const Two = ({ first, second }: { first: boolean; second: boolean }) => (
            <>
                {first && <Dialog title="Một">a</Dialog>}
                {second && <Dialog title="Hai">b</Dialog>}
            </>
        );
        const view = render(<Two first second />);
        view.rerender(<Two first={false} second />);
        expect(document.body).toHaveClass('overflow-hidden');
        view.rerender(<Two first={false} second={false} />);
        expect(document.body).not.toHaveClass('overflow-hidden');
    });

    it('announces a toast and removes it after 3.5 seconds', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const Trigger = () => {
            const toast = useToast();
            return <Button onClick={() => toast('Đã lưu.')}>Lưu</Button>;
        };
        render(
            <ToastProvider>
                <Trigger />
            </ToastProvider>,
        );
        await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button'));
        expect(screen.getByRole('status')).toHaveTextContent('Đã lưu.');
        await vi.advanceTimersByTimeAsync(3600);
        expect(screen.queryByText('Đã lưu.')).not.toBeInTheDocument();
        vi.useRealTimers();
    });
});
