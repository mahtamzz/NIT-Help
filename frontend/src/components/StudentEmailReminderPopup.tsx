import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Mail, CheckCircle2, X } from 'lucide-react';
import { UserRole } from '@nit-help/shared';
import { useAuth } from '@/features/auth/AuthContext';
import { api, getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function getEmailPromptSnoozeKey(userId: string) {
  return `nit_email_prompt_snoozed_${userId}`;
}

export const StudentEmailReminderPopup: React.FC = () => {
  const { user, updateUser } = useAuth();
  const [isVisible, setIsVisible] = useState(false);
  const [mode, setMode] = useState<'prompt' | 'form' | 'saved'>('prompt');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      !user ||
      user.role !== UserRole.STUDENT ||
      user.email ||
      user.emailPromptDismissed
    ) {
      if (mode !== 'saved') {
        setIsVisible(false);
      }
      return;
    }

    const snoozed = sessionStorage.getItem(getEmailPromptSnoozeKey(user.id)) === '1';
    setIsVisible(!snoozed);
  }, [user, mode]);

  const saveEmailMutation = useMutation({
    mutationFn: async (trimmedEmail: string) => {
      const res = await api.patch('/users/me/email', { email: trimmedEmail });
      return res.data;
    },
    onSuccess: (data) => {
      updateUser({ email: data.email });
      setError(null);
      setMode('saved');
      setTimeout(() => {
        setIsVisible(false);
        setMode('prompt');
      }, 1500);
    },
    onError: (err: any) => {
      setError(getErrorMessage(err));
    },
  });

  const dismissForeverMutation = useMutation({
    mutationFn: async () => {
      const res = await api.patch('/users/me/email-prompt');
      return res.data;
    },
    onSuccess: () => {
      updateUser({ emailPromptDismissed: true });
      setIsVisible(false);
    },
  });

  const handleRemindLater = () => {
    if (user?.id) {
      sessionStorage.setItem(getEmailPromptSnoozeKey(user.id), '1');
    }
    setIsVisible(false);
  };

  const handleSubmitEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('لطفاً یک آدرس ایمیل معتبر وارد کنید.');
      return;
    }
    setError(null);
    saveEmailMutation.mutate(trimmed);
  };

  if (!isVisible) {
    return null;
  }

  return (
    <aside
      role="dialog"
      aria-label="یادآوری ثبت ایمیل"
      dir="rtl"
      className="fixed bottom-5 left-5 z-40 w-[calc(100%-2.5rem)] max-w-[380px] overflow-hidden rounded-2xl border border-[#CBDDF1] bg-card shadow-[0_20px_50px_rgba(20,43,73,0.18)] animate-in fade-in zoom-in-95 dark:border-[#345675]"
    >
      <div
        aria-hidden="true"
        className="h-1 w-full bg-gradient-to-l from-[#173B63] via-[#245EA8] to-[#4388D6]"
      />

      <div className="p-4 sm:p-5">
        {mode === 'saved' ? (
          <div className="flex items-center gap-3 py-2 text-emerald-700 dark:text-emerald-300">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold">ایمیل شما با موفقیت ثبت شد</p>
              <p className="text-[11px] opacity-85">
                از این پس وضعیت تیکت‌ها به ایمیل شما نیز ارسال می‌شود.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">
                  <Mail className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-xs font-extrabold text-[#142B49] dark:text-[#EDF4FC] sm:text-sm">
                    ایمیلی برای حساب شما ثبت نشده است
                  </h3>
                  <p className="text-[11px] leading-5 text-muted-foreground">
                    برای دریافت اطلاع‌رسانی تغییرات وضعیت و پاسخ تیکت‌ها از طریق ایمیل، می‌توانید آدرس ایمیل خود را اضافه کنید.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRemindLater}
                aria-label="بستن یادآور"
                className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {mode === 'prompt' ? (
              <div className="mt-4 flex flex-col gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setError(null);
                    setMode('form');
                  }}
                  className="w-full bg-[#173B63] text-xs font-bold text-white hover:bg-[#245EA8]"
                >
                  الان انجام می‌دهم
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRemindLater}
                    className="text-[11px] font-semibold"
                  >
                    بعداً یادآوری کن
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => dismissForeverMutation.mutate()}
                    isLoading={dismissForeverMutation.isPending}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                  >
                    دیگر نشان نده
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitEmail} className="mt-4 space-y-3">
                {error && (
                  <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive">
                    {error}
                  </p>
                )}

                <Input
                  type="email"
                  dir="ltr"
                  placeholder="student@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-9 text-xs"
                  autoFocus
                  required
                />

                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    isLoading={saveEmailMutation.isPending}
                    className="flex-1 bg-[#173B63] text-xs font-bold text-white hover:bg-[#245EA8]"
                  >
                    ثبت ایمیل
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setError(null);
                      setMode('prompt');
                    }}
                    className="text-xs"
                  >
                    بازگشت
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
