import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, getErrorMessage } from '@/lib/api';
import { TicketPriority, TicketPriorityLabelsPersian } from '@nit-help/shared';
import { LoadingSpinner } from '@/components/ui/empty-state';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown,
  Copy, FileText, Info, Paperclip, Plus, RefreshCw, Send, Ticket, Upload, X,
} from 'lucide-react';

// Design tokens shared visually with the dashboard and tickets workspace.
const PANEL = 'dashboard-card dashboard-enter relative min-w-0 overflow-hidden rounded-[12px] border border-border bg-card';
const LABEL = 'block text-[11px] font-medium leading-5 text-[#52657D] dark:text-[#B9C9DB]';
const FIELD = 'block w-full min-w-0 rounded-[8px] border border-border bg-card px-4 py-3 text-[13px] font-normal text-foreground placeholder:text-muted-foreground transition-colors duration-200 hover:border-[#9EB7D1] focus:border-[#4388D6] focus:outline-none focus:ring-2 focus:ring-[#4388D6]/15 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:border-[#52749A]';
const PRIMARY = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-[9px] border border-[#32649B] bg-gradient-to-b from-[#467FBC] to-[#245488] px-5 py-2 text-xs font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.30),0_3px_8px_rgba(23,59,99,0.15)] transition-all duration-200 hover:from-[#3975B5] hover:to-[#1D4675] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-60';
const SECONDARY = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-[9px] border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors duration-200 hover:border-[#709BC8] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-60';
const SELECTED_PRIORITY: Record<string, string> = {
  LOW: 'border-[#B8C6D8] bg-[#F0F3F7] text-[#475569] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200',
  NORMAL: 'border-[#91B7E3] bg-[#E8F2FF] text-[#20548E] dark:border-blue-700 dark:bg-blue-950 dark:text-blue-200',
  HIGH: 'border-[#DDBB82] bg-[#FFF1D8] text-[#946019] dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200',
  URGENT: 'border-[#D6A0B4] bg-[#FCE9F0] text-[#963D5C] dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200',
};

interface ServiceOption {
  id: string;
  name: string;
  departmentName?: string;
  categoryName?: string;
  description?: string;
  defaultPriority?: TicketPriority;
}

// Support plain arrays and common API list envelopes without assuming
// that a TypeScript assertion changes the runtime response shape.
function normalizeServices(payload: unknown): ServiceOption[] {
  let value = payload;
  for (let depth = 0; depth < 4; depth += 1) {
    if (Array.isArray(value)) {
      if (!value.every((item: unknown) => {
        if (!item || typeof item !== 'object') return false;
        const service = item as Record<string, unknown>;
        return typeof service.id === 'string' && typeof service.name === 'string';
      })) {
        throw new Error('ساختار اطلاعات خدمات معتبر نیست.');
      }
      return value as ServiceOption[];
    }
    if (!value || typeof value !== 'object') break;
    const envelope = value as Record<string, unknown>;
    value = envelope.data ?? envelope.items ?? envelope.services ?? envelope.results;
  }
  throw new Error('ساختار پاسخ فهرست خدمات معتبر نیست.');
}

interface CreatedTicket {
  id: string;
  ticketNumber: string;
}

function FieldLabel({ htmlFor, required, children }: {
  htmlFor: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className={LABEL}>
      {children}
      {required && <span aria-hidden="true" className="ms-1 text-[#963D5C] dark:text-[#F1B5CB]">*</span>}
    </label>
  );
}

export const CreateTicketPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preSelectedServiceId = searchParams.get('serviceId');
  const [selectedServiceId, setSelectedServiceId] = useState(preSelectedServiceId || '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>(TicketPriority.NORMAL);
  const [file, setFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<CreatedTicket | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const { data: services, isLoading: isLoadingServices, isError: isServicesError, refetch: refetchServices } = useQuery({
    queryKey: ['available-services', 'create-ticket-v2'],
    queryFn: async (): Promise<ServiceOption[]> => {
      const res = await api.get('/services');
      return normalizeServices(res.data);
    },
  });

  useEffect(() => {
    if (Array.isArray(services) && selectedServiceId) {
      const found = services.find((s) => s.id === selectedServiceId);
      if (found?.defaultPriority) setPriority(found.defaultPriority);
    }
  }, [services, selectedServiceId]);

  useEffect(() => {
    if (copyStatus === 'idle') return;
    const timeout = window.setTimeout(() => setCopyStatus('idle'), 2500);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);

  const selectedServiceObj = services?.find((s) => s.id === selectedServiceId);

  const removeFile = () => {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCopyTicketNumber = async (ticketNumber: string) => {
    try {
      await navigator.clipboard.writeText(ticketNumber);
      setCopyStatus('success');
    } catch {
      setCopyStatus('error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!selectedServiceId) {
      setError('لطفاً خدمت مورد نظر را انتخاب فرمایید');
      return;
    }
    if (subject.trim().length < 3) {
      setError('عنوان تیکت باید حداقل ۳ نویسه باشد');
      return;
    }
    if (description.trim().length < 10) {
      setError('شرح درخواست باید حداقل ۱۰ نویسه باشد');
      return;
    }
    if (file && file.size > 10 * 1024 * 1024) {
      setError('حجم فایل پیوست نباید بیشتر از ۱۰ مگابایت باشد.');
      return;
    }

    setError(null);
    setAttachmentError(null);
    submittingRef.current = true;
    setIsLoading(true);
    try {
      const { data: ticket } = await api.post('/tickets', {
        serviceId: selectedServiceId,
        subject: subject.trim(),
        description: description.trim(),
        priority,
      });

      // A failed attachment must not cause the already-created ticket to be submitted again.
      if (file && ticket.id) {
        try {
          const formData = new FormData();
          formData.append('file', file);
          formData.append('ticketId', ticket.id);
          await api.post('/attachments/upload', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
        } catch (err: any) {
          setAttachmentError(getErrorMessage(err));
        }
      }
      setCreatedTicket(ticket);
    } catch (err: any) {
      setError(getErrorMessage(err));
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  if (createdTicket) {
    return (
      <div dir="rtl" className="mx-auto max-w-xl space-y-5 py-5 sm:py-8">
        <section className={`${PANEL} p-6 text-center sm:p-8`}>
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-l from-[#963D5C]/75 via-[#D6A0B4]/40 to-transparent" />
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-[12px] bg-[#E5F5EC] text-[#196448] dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="h-7 w-7" strokeWidth={1.7} />
          </div>
          <h1 className="text-lg font-extrabold text-foreground">تیکت با موفقیت ثبت شد</h1>
          <p className="mx-auto mt-2 max-w-sm text-xs leading-7 text-muted-foreground">
            درخواست شما در گردش کار قرار گرفت. برای مشاهده وضعیت و پاسخ کارشناس از شماره پیگیری استفاده کنید.
          </p>
          <div className="my-6 border-y border-dashed border-border py-5">
            <p className={LABEL}>شماره پیگیری یکتا</p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2" dir="ltr">
              <span className="select-all break-all font-mono text-lg font-bold text-[#245488] dark:text-[#A9CDF5]">{createdTicket.ticketNumber}</span>
              <button type="button" title="کپی شماره پیگیری" aria-label="کپی شماره پیگیری" onClick={() => void handleCopyTicketNumber(createdTicket.ticketNumber)} className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                {copyStatus === 'success' ? <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-300" /> : <Copy className="h-4 w-4" strokeWidth={1.7} />}
              </button>
            </div>
            <p aria-live="polite" className="mt-1 min-h-5 text-[11px] text-muted-foreground">
              {copyStatus === 'success' ? 'شماره پیگیری کپی شد' : copyStatus === 'error' ? 'شماره پیگیری را به‌صورت دستی کپی کنید.' : 'این شماره را برای پیگیری درخواست نگه دارید.'}
            </p>
          </div>
          {attachmentError && (
            <div role="alert" className="mb-5 flex items-start gap-2 rounded-[8px] border border-amber-500/30 bg-amber-500/10 p-3 text-right text-xs leading-6 text-foreground">
              <AlertCircle className="mt-1 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
              <div><p className="font-semibold">تیکت ثبت شد، اما ارسال فایل پیوست ناموفق بود.</p><p className="text-muted-foreground">{attachmentError}</p></div>
            </div>
          )}
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Link to={`/tickets/${createdTicket.id}`} className={PRIMARY}>مشاهده و پیگیری تیکت <ArrowLeft className="h-4 w-4" /></Link>
            <Link to="/tickets" className={SECONDARY}>بازگشت به فهرست تیکت‌ها</Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div dir="rtl" className="relative isolate mx-auto w-full max-w-[960px] min-w-0 space-y-5 pb-6 sm:space-y-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-12 -top-12 h-48 w-48 rounded-full bg-[#963D5C]/[0.06] blur-[70px]" />
        <div className="absolute -right-16 top-1/3 h-56 w-56 rounded-full bg-[#4388D6]/[0.06] blur-[80px]" />
      </div>
      <header className="dashboard-enter flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#173B63] text-white shadow-[0_4px_12px_rgba(23,59,99,0.15)]">
            <Plus className="h-5 w-5" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-foreground">ثبت درخواست جدید</h1>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">ثبت و ارسال درخواست به واحد مربوطه</p>
          </div>
        </div>
        <Link to="/tickets" className={SECONDARY}><ArrowRight className="h-4 w-4" strokeWidth={1.7} /> بازگشت به کارتابل</Link>
      </header>

      <section className={`${PANEL} dashboard-delay-1`} aria-labelledby="new-ticket-heading">
        <div aria-hidden="true" className="absolute right-6 top-0 h-[3px] w-14 rounded-b-[2px] bg-gradient-to-l from-[#963D5C]/80 to-[#D6A0B4]/40" />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-border px-5 py-5 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[9px] bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">
              <Ticket className="h-[19px] w-[19px]" strokeWidth={1.8} />
            </div>
            <div>
              <h2 id="new-ticket-heading" className="text-sm font-extrabold text-foreground">اطلاعات درخواست</h2>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">اطلاعات لازم برای رسیدگی به درخواست را تکمیل کنید.</p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} aria-busy={isLoading}>
          <div className="space-y-6 px-5 py-6 sm:px-7">
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-[8px] border border-destructive/20 bg-destructive/10 p-3 text-xs leading-6 text-destructive">
                <AlertCircle className="mt-1 h-4 w-4 shrink-0" /><span className="flex-1">{error}</span>
                <button type="button" aria-label="بستن پیام خطا" onClick={() => setError(null)} className="cursor-pointer rounded-[5px] p-1 hover:bg-destructive/10"><X className="h-4 w-4" /></button>
              </div>
            )}

            <fieldset disabled={isLoading} className="min-w-0 space-y-6">
              <div className="space-y-2">
                <FieldLabel htmlFor="ticket-service" required>انتخاب خدمت مورد نظر</FieldLabel>
                {isLoadingServices ? (
                  <div className="flex min-h-11 items-center gap-2 rounded-[8px] border border-border px-4 py-2 text-xs text-muted-foreground"><LoadingSpinner size="sm" /> دریافت خدمات...</div>
                ) : isServicesError && !services ? (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-border p-3 text-xs text-muted-foreground">
                    <span>دریافت فهرست خدمات ناموفق بود.</span>
                    <button type="button" onClick={() => void refetchServices()} className={SECONDARY}><RefreshCw className="h-3.5 w-3.5" /> تلاش مجدد</button>
                  </div>
                ) : (
                  <div className="relative">
                    <select id="ticket-service" required value={selectedServiceId} onChange={(e) => setSelectedServiceId(e.target.value)} className={`${FIELD} h-11 appearance-none py-0 ps-4 pe-10 ${selectedServiceId ? '' : 'text-muted-foreground'}`}>
                      <option value="">خدمت مرتبط با درخواست را انتخاب کنید</option>
                      {(services || []).map((s) => <option key={s.id} value={s.id}>{s.categoryName ? `[${s.categoryName}] ` : ''}{s.name}{s.departmentName ? ` (${s.departmentName})` : ''}</option>)}
                    </select>
                    <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.7} />
                  </div>
                )}
                {selectedServiceObj && (
                  <div className="flex items-start gap-2.5 rounded-[8px] border border-[#CBDDF1] bg-[#F3F7FD] px-3.5 py-3 text-[11px] leading-6 text-[#40536D] dark:border-[#345675] dark:bg-[#1D3551] dark:text-[#C3D0E0]">
                    <Info className="mt-1 h-4 w-4 shrink-0 text-[#245EA8] dark:text-[#B2D3F8]" />
                    <div><span className="font-semibold">توضیح خدمت: </span>{selectedServiceObj.description || 'بدون توضیحات اضافی'}</div>
                  </div>
                )}
              </div>

              <fieldset className="min-w-0">
                <legend className={`${LABEL} mb-2`}>درجه اهمیت و اولویت</legend>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {Object.values(TicketPriority).map((p) => (
                    <button key={p} type="button" aria-pressed={priority === p} onClick={() => setPriority(p)} className={`relative flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-center text-xs font-medium leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed ${priority === p ? SELECTED_PRIORITY[p] || 'border-primary bg-primary/10 text-primary' : 'border-border bg-card text-muted-foreground hover:border-[#9EB7D1] hover:bg-muted/40 hover:text-foreground'}`}>
                      <span>{TicketPriorityLabelsPersian[p]}</span>
                      {priority === p && <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-2">
                <FieldLabel htmlFor="ticket-subject" required>عنوان مختصر درخواست</FieldLabel>
                <input id="ticket-subject" type="text" placeholder="مثال: قطعی اینترنت در دانشکده کامپیوتر" value={subject} onChange={(e) => setSubject(e.target.value)} className={`${FIELD} h-11 py-0`} required />
              </div>

              <div className="space-y-2">
                <FieldLabel htmlFor="ticket-description" required>شرح کامل مشکل یا درخواست</FieldLabel>
                <textarea id="ticket-description" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="جزئیات درخواست، مکان، زمان وقوع خطا یا اطلاعات مورد نیاز کارشناس را وارد کنید..." className={`${FIELD} min-h-[140px] resize-y leading-7`} required />
                <p className="text-[11px] leading-5 text-muted-foreground">شرح دقیق‌تر درخواست به رسیدگی بهتر کمک می‌کند.</p>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2"><FieldLabel htmlFor="ticket-attachment">فایل پیوست یا تصویر خطا</FieldLabel><span className="text-[10px] text-muted-foreground">اختیاری</span></div>
                <div className="rounded-[9px] border border-dashed border-[#C5D6E8] bg-[#F7FAFD] p-4 dark:border-[#385574] dark:bg-muted/30">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-border bg-card text-[#245EA8] dark:text-[#B2D3F8]"><Paperclip className="h-[18px] w-[18px]" strokeWidth={1.7} /></div>
                      <div className="min-w-0"><p className="text-xs font-semibold text-foreground">افزودن فایل پیوست</p><p className="mt-1 text-[10px] leading-5 text-muted-foreground">حداکثر حجم فایل: ۱۰ مگابایت</p></div>
                    </div>
                    <input ref={fileInputRef} id="ticket-attachment" type="file" className="sr-only" accept=".jpg,.jpeg,.png,.pdf,.zip,.doc,.docx,.txt" aria-describedby="ticket-file-formats" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                    <button type="button" onClick={() => fileInputRef.current?.click()} className={`${SECONDARY} min-h-9`}><Upload className="h-4 w-4" strokeWidth={1.7} />{file ? 'تغییر فایل' : 'انتخاب فایل'}</button>
                  </div>
                  {file && (
                    <div className="mt-3 flex min-w-0 items-center gap-2 rounded-[7px] border border-border bg-card px-3 py-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-[#245EA8] dark:text-[#B2D3F8]" />
                      <span dir="auto" title={file.name} className="min-w-0 flex-1 truncate text-xs text-foreground">{file.name}</span>
                      <button type="button" onClick={removeFile} aria-label="حذف فایل پیوست" title="حذف فایل" className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[5px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-primary"><X className="h-4 w-4" /></button>
                    </div>
                  )}
                  <p id="ticket-file-formats" className="mt-3 text-[10px] leading-5 text-muted-foreground">فرمت‌های مجاز: <bdi dir="ltr">PDF, PNG, JPG, JPEG, ZIP, DOC, DOCX, TXT</bdi></p>
                </div>
              </div>
            </fieldset>
          </div>

          <footer className="flex flex-col gap-3 border-t border-dashed border-border bg-muted/20 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <p className="flex items-center gap-2 text-[11px] leading-5 text-muted-foreground"><Info className="h-3.5 w-3.5 shrink-0" /> پس از ثبت، شماره پیگیری درخواست نمایش داده می‌شود.</p>
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
              <button type="button" onClick={() => navigate('/tickets')} disabled={isLoading} className={SECONDARY}>انصراف</button>
              <button type="submit" disabled={isLoading || isLoadingServices || (isServicesError && !services)} className={PRIMARY}>
                {isLoading ? <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Send className="h-4 w-4" strokeWidth={1.8} />}
                {isLoading ? 'در حال ثبت درخواست...' : 'ثبت و ارسال تیکت'}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
};
