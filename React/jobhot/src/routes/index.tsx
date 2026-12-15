import type { ReactElement } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import PublicRoute from './PublicRoute';
import PrivateRoute from './PrivateRoute';
import AppProviders from '../providers/AppProviders';
import PublicLayout from '../components/layout/PublicLayout';
import AuthLayout from '../components/layout/AuthLayout';
import LandingPage from '../pages/Landing';
import JobsPage from '../pages/Jobs';
import JobDetailPage from '../pages/JobDetail';
import CompaniesPage from '../pages/Companies';
import LoginPage from '../pages/Login';
import RegisterPage from '../pages/Register';
import ForgotPasswordPage from '../pages/ForgotPassword';
import SavedPage from '../pages/Saved';
import ApplicationsPage from '../pages/Applications';
import AccountPage from '../pages/Account';
import EmployerPage from '../pages/Employer';
import AdminDashboard from '../pages/Dashboard';
import ContactPage from '../pages/Contact';
import AboutPage from '../pages/About';

const seeker = (element: ReactElement) => <PrivateRoute allowedRoles={['user']}>{element}</PrivateRoute>;

const AppRoutes = () => (
    <BrowserRouter>
        <AppProviders>
            <Routes>
                <Route element={<PublicLayout />}>
                    <Route path="/" element={<PublicRoute landingMode><LandingPage /></PublicRoute>} />
                    <Route path="/jobs" element={<JobsPage />} />
                    <Route path="/jobs/:id" element={<JobDetailPage />} />
                    <Route path="/companies" element={<CompaniesPage />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/saved" element={seeker(<SavedPage />)} />
                    <Route path="/applications" element={seeker(<ApplicationsPage />)} />
                    <Route path="/account" element={seeker(<AccountPage />)} />
                </Route>

                <Route element={<AuthLayout />}>
                    <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
                    <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
                    <Route path="/forgot-password" element={<PublicRoute><ForgotPasswordPage /></PublicRoute>} />
                </Route>

                <Route path="/employer" element={<PrivateRoute allowedRoles={['employer']}><EmployerPage /></PrivateRoute>} />
                <Route path="/admin" element={<PrivateRoute allowedRoles={['admin']}><AdminDashboard /></PrivateRoute>} />

                <Route path="/dashboard" element={<Navigate to="/admin" replace />} />
                <Route path="/home" element={<Navigate to="/jobs" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </AppProviders>
    </BrowserRouter>
);

export default AppRoutes;
