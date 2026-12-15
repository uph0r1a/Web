import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ForgotPassword from './ForgotPassword';
import { mockFetch } from '../test/fetchMock';
import { renderApp } from '../test/render';

const OTP_ROUTE = 'POST action:verify-otp';

describe('ForgotPassword — the three password-reset actions', () => {
    it('walks e-mail → code → new password and sends exactly what the API expects', async () => {
        const calls = mockFetch({
            'POST action:forgot-password': { body: { success: true, message: 'Nếu email tồn tại, mã OTP đã được gửi.' } },
            [OTP_ROUTE]: { body: { success: true, data: { verificationToken: 'tok-123' } } },
            'POST action:reset-password': { body: { success: true, message: 'Đặt lại mật khẩu thành công.' } },
        });
        renderApp(<ForgotPassword />);

        await userEvent.type(screen.getByLabelText(/Địa chỉ email/), 'an@example.com');
        await userEvent.click(screen.getByRole('button', { name: 'Gửi mã xác nhận' }));

        for (const [index, digit] of ['1', '2', '3', '4', '5', '6'].entries()) {
            await userEvent.type(await screen.findByLabelText(`Chữ số ${index + 1}`), digit);
        }
        await userEvent.click(screen.getByRole('button', { name: 'Xác minh mã OTP' }));

        await userEvent.type(await screen.findByLabelText(/^Mật khẩu mới/), 'mat-khau-moi-1');
        await userEvent.type(screen.getByLabelText(/Xác nhận mật khẩu mới/), 'mat-khau-moi-1');
        await userEvent.click(screen.getByRole('button', { name: 'Đặt mật khẩu mới' }));

        expect(await screen.findByText('Đặt lại thành công')).toBeInTheDocument();
        expect(calls.map((call) => call.body)).toEqual([
            { email: 'an@example.com' },
            { email: 'an@example.com', otp: '123456' },
            { email: 'an@example.com', password: 'mat-khau-moi-1', verificationToken: 'tok-123' },
        ]);
    });

    it('shows the server message for a wrong code and stays on the code step', async () => {
        mockFetch({
            'POST action:forgot-password': { body: { success: true } },
            [OTP_ROUTE]: { status: 400, body: { success: false, message: 'Mã OTP không đúng hoặc đã hết hạn.' } },
        });
        renderApp(<ForgotPassword />);

        await userEvent.type(screen.getByLabelText(/Địa chỉ email/), 'an@example.com');
        await userEvent.click(screen.getByRole('button', { name: 'Gửi mã xác nhận' }));
        for (const [index, digit] of ['9', '9', '9', '9', '9', '9'].entries()) {
            await userEvent.type(await screen.findByLabelText(`Chữ số ${index + 1}`), digit);
        }
        await userEvent.click(screen.getByRole('button', { name: 'Xác minh mã OTP' }));

        expect(await screen.findByText('Mã OTP không đúng hoặc đã hết hạn.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Xác minh mã OTP' })).toBeInTheDocument();
    });

    it('does not call the API for a mismatching confirmation', async () => {
        const calls = mockFetch({
            'POST action:forgot-password': { body: { success: true } },
            [OTP_ROUTE]: { body: { success: true, data: { verificationToken: 't' } } },
        });
        renderApp(<ForgotPassword />);

        await userEvent.type(screen.getByLabelText(/Địa chỉ email/), 'an@example.com');
        await userEvent.click(screen.getByRole('button', { name: 'Gửi mã xác nhận' }));
        for (const [index, digit] of ['1', '2', '3', '4', '5', '6'].entries()) {
            await userEvent.type(await screen.findByLabelText(`Chữ số ${index + 1}`), digit);
        }
        await userEvent.click(screen.getByRole('button', { name: 'Xác minh mã OTP' }));
        await userEvent.type(await screen.findByLabelText(/^Mật khẩu mới/), 'mat-khau-moi-1');
        await userEvent.type(screen.getByLabelText(/Xác nhận mật khẩu mới/), 'khac-hoan-toan');
        await userEvent.click(screen.getByRole('button', { name: 'Đặt mật khẩu mới' }));

        expect(await screen.findByText('Mật khẩu không khớp.')).toBeInTheDocument();
        await waitFor(() => expect(calls.filter((call) => call.path.includes('index.php') && call.query.get('action') === 'reset-password')).toHaveLength(0));
    });
});
