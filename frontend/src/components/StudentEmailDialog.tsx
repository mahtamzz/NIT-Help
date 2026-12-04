import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Mail, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { api, getErrorMessage } from '@/lib/api';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface StudentEmailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const StudentEmailDialog: React.FC<StudentEmailDialogProps> = ({
  open,
  onOpenChange,
}) => {
  const { user, updateUser } = useAuth();
  const [email, setEmail] = useState(user?.email || '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (open) {
      setEmail(user?.email || '');
      setError(null);
      setSaved(false);
    }
  }, [open, user?.email]);

  const saveEmailMutation = useMutation({
    mutationFn: async (trimmedEmail: string) => {
      const res = await api.patch('/users/me/email', { email: trimmedEmail });
      return res.data;
    },
    onSuccess: (data) => {
      updateUser({ email: data.email });
      setSaved(true);
      setError(null);
      setTimeout(() => {
        onOpenChange(false);
      }, 900);
    },
    onError: (err: any) => {
      setError(getErrorMessage(err));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('لطفاً یک آدرس ایمیل معتبر وارد کنید.');
      return;
    }
    setError(null);
    saveEmailMutation.mutate(trimmed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-base">
          <Mail className="h-5 w-5 text-primary" />
          <span>{user?.email ? 'ویرایش ایمیل اطلاع‌رسانی' : 'ثبت ایمیل برای اطلاع‌رسانی تیکت‌ها'}</span>
        </DialogTitle>
        <DialogDescription className="text-xs leading-6">
          با ثبت ایمیل، هر زمان وضعیت تیکت‌های شما تغییر کند یا پاسخی دریافت شود، از طریق ایمیل مطلع خواهید شد.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}

        {saved && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>ایمیل شما با موفقیت ثبت شد.</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="student-email-dialog-input" className="text-xs font-bold text-foreground">
            آدرس ایمیل
          </label>
          <Input
            id="student-email-dialog-input"
            type="email"
            dir="ltr"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            انصراف
          </Button>
          <Button
            type="submit"
            isLoading={saveEmailMutation.isPending}
          >
            ذخیره ایمیل
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
