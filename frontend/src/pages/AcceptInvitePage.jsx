import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, NavLink } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ShieldCheck,
  AlertTriangle,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';

const acceptSchema = z
  .object({
    name: z.string().min(2, 'Name must be at least 2 characters').trim(),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

function getRoleDashboardPath(role) {
  if (role === 'ADMIN') return '/dashboard/admin';
  if (role === 'REVIEWER') return '/dashboard/reviewer';
  return '/dashboard/creator';
}

export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const navigate = useNavigate();

  const { setSession } = useAuth();
  const [invitation, setInvitation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [previewError, setPreviewError] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(acceptSchema),
    defaultValues: {
      name: '',
      password: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    if (!token) {
      setPreviewError('Missing invitation token. Please check your invitation email or link.');
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchPreview() {
      try {
        setLoading(true);
        setPreviewError(null);
        const res = await api.get(`/invitations/preview?token=${encodeURIComponent(token)}`);
        const data = res.data?.data || res.data;
        if (!cancelled) {
          if (!data || !data.workspaceName || !data.role || !data.email) {
            setPreviewError('Invitation details could not be loaded.');
          } else {
            setInvitation(data);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err.response?.data?.error?.message ||
            err.response?.data?.message ||
            'This invitation link is invalid, expired, or has already been used.';
          setPreviewError(message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchPreview();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const onSubmit = async (data) => {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const res = await api.post('/invitations/accept', {
        token,
        name: data.name,
        password: data.password,
      });

      const resData = res.data?.data || res.data;
      const { user: acceptedUser, workspace: joinedWorkspace, accessToken } = resData;

      setSession({
        user: acceptedUser,
        workspace: joinedWorkspace,
        accessToken,
      });

      toast.success(
        `Joined ${joinedWorkspace.name} as ${joinedWorkspace.role}!`
      );
      navigate(getRoleDashboardPath(joinedWorkspace.role), { replace: true });
    } catch (err) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to accept invitation';
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#0f140f]" />
        <p className="text-sm font-medium text-slate-500">Verifying invitation...</p>
      </div>
    );
  }

  if (previewError || !invitation) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-[#f07153]/30 bg-white p-7 text-center shadow-xs sm:p-9">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#fef2ee] text-[#f07153]">
          <AlertTriangle size={24} />
        </div>
        <h1 className="text-xl font-bold text-[#0f140f]">Invalid or Expired Invitation</h1>
        <p className="mt-2 text-sm text-slate-600">
          {previewError || 'This invitation link is invalid, expired, or has already been used.'}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <NavLink
            to="/?login=true"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0f140f] px-5 py-2.5 text-xs font-bold text-[#d4ff32] transition hover:bg-[#1a231b]"
          >
            Go to Login
          </NavLink>
          <NavLink
            to="/"
            className="inline-flex items-center gap-2 rounded-xl border border-[#e4e8dc] bg-white px-4 py-2.5 text-xs font-semibold text-[#0f140f] hover:bg-[#fbfcf8]"
          >
            Back to Home
          </NavLink>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-3xl border border-[#e4e8dc] bg-white p-7 shadow-xs sm:p-9">
      <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-[#0f140f] text-[#d4ff32] shadow-xs">
        <ShieldCheck size={24} />
      </div>

      <span className="rounded-md border border-[#d8e6db] bg-[#eef5ee] px-2.5 py-1 text-xs font-bold text-[#1c3822]">
        Workspace Invitation
      </span>

      <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#0f140f]">
        Join {invitation.workspaceName} as {invitation.role}
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Create your account details below to accept your invitation and join{' '}
        <strong className="font-semibold text-[#0f140f]">{invitation.workspaceName}</strong>.
      </p>

      <div className="mt-4 rounded-xl border border-[#e4e8dc] bg-[#fbfcf8] p-3.5 text-xs text-slate-600">
        Invitation for:{' '}
        <strong className="font-semibold text-[#0f140f]">{invitation.email}</strong>
      </div>

      {submitError && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[#f07153]/40 bg-[#fef2ee] p-3.5 text-xs text-[#9a3412]"
        >
          <p className="font-semibold">{submitError}</p>
          <NavLink
            to={`/?login=true&email=${encodeURIComponent(invitation.email)}`}
            className="mt-2 inline-block font-bold text-[#0f140f] underline"
          >
            Go to Login
          </NavLink>
        </div>
      )}

      <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div>
          <label className="block text-sm font-semibold text-[#0f140f]">
            Full Name
            <input
              className="mt-1 w-full rounded-xl border border-[#e4e8dc] bg-white px-3.5 py-2.5 text-sm text-[#0f140f] placeholder-slate-400 outline-none transition focus:border-[#0f140f] focus:ring-2 focus:ring-[#d4ff32]/30"
              type="text"
              autoComplete="name"
              placeholder="e.g. Jane Doe"
              {...register('name')}
            />
          </label>
          {errors.name && (
            <p className="mt-1 text-xs font-medium text-[#f07153]">{errors.name.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#0f140f]">
            Password
            <input
              className="mt-1 w-full rounded-xl border border-[#e4e8dc] bg-white px-3.5 py-2.5 text-sm text-[#0f140f] placeholder-slate-400 outline-none transition focus:border-[#0f140f] focus:ring-2 focus:ring-[#d4ff32]/30"
              type="password"
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              {...register('password')}
            />
          </label>
          {errors.password && (
            <p className="mt-1 text-xs font-medium text-[#f07153]">{errors.password.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#0f140f]">
            Confirm Password
            <input
              className="mt-1 w-full rounded-xl border border-[#e4e8dc] bg-white px-3.5 py-2.5 text-sm text-[#0f140f] placeholder-slate-400 outline-none transition focus:border-[#0f140f] focus:ring-2 focus:ring-[#d4ff32]/30"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              {...register('confirmPassword')}
            />
          </label>
          {errors.confirmPassword && (
            <p className="mt-1 text-xs font-medium text-[#f07153]">
              {errors.confirmPassword.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#d4ff32] px-4 py-3 text-sm font-bold text-[#0f140f] shadow-xs transition hover:bg-[#bfe818] active:scale-[0.98] disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-[#0f140f]" />
              <span>Joining Workspace...</span>
            </>
          ) : (
            <>
              <span>Join {invitation.workspaceName} as {invitation.role}</span>
              <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
