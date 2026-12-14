import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, getErrorMessage } from '@/lib/api';
import {
  TicketPriority,
  TicketPriorityLabelsPersian,
  TutorialVideoSummary,
} from '@nit-help/shared';
import { LoadingSpinner } from '@/components/ui/empty-state';
import { VideoPlayerModal } from '@/components/VideoPlayerModal';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown,
  Copy, FileText, Info, Paperclip, PlayCircle, Plus, RefreshCw, Send, Upload, Video, X,
} from 'lucide-react';

// Keep form surfaces stable while typing; do not inherit dashboard hover motion.
const PANEL = 'relative min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-[0_4px_20px_rgba(23,59,99,0.05)]';
const LABEL = 'block text-[13px] font-semibold leading-6 text-foreground';
const FIELD = 'block w-full min-w-0 rounded-[10px] border border-border bg-card px-3.5 py-2.5 text-foreground placeholder:text-muted-foreground transition-colors hover:border-[#9EB7D1] focus:border-[#4388D6] focus:outline-none focus:ring-2 focus:ring-[#4388D6]/20 disabled:cursor-not-allowed disabled:opacity-60';
const PRIMARY = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#173B63] bg-[#173B63] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#245488] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#527CAD] dark:bg-[#245488] dark:hover:bg-[#31679D]';
const SECONDARY = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-[#709BC8] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-60';
// globals.css uses an unlayered font: inherit reset on form controls.
const CONTROL_TEXT = { fontSize: '14px', fontWeight: 400 };
const BUTTON_TEXT = { fontSize: '13px', fontWeight: 600 };
const PRIORITY_DOT: Record<string, string> = {
  LOW: 'bg-[#91BCA7]',
  NORMAL: 'bg-[#8DAFE0]',
  HIGH: 'bg-[#E7BA79]',
  URGENT: 'bg-[#DFA0B2]',
};
const PASTEL_PRIORITY: Record<string, string> = {
  LOW: 'border-[#CFE5D9] bg-[#F0F8F3] text-[#426B57] hover:bg-[#E5F3EA] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8] dark:hover:bg-[#294638]',
  NORMAL: 'border-[#D0DFF3] bg-[#EFF5FD] text-[#416696] hover:bg-[#E3EDFB] dark:border-[#3B5272] dark:bg-[#21344D] dark:text-[#BBD3F3] dark:hover:bg-[#2B4260]',
  HIGH: 'border-[#F0DFC2] bg-[#FFF6E7] text-[#805923] hover:bg-[#FBECD4] dark:border-[#645137] dark:bg-[#3C3020] dark:text-[#F1D4A4] dark:hover:bg-[#4B3A25]',
  URGENT: 'border-[#F0D3DC] bg-[#FDF0F4] text-[#934D67] hover:bg-[#F9E3EB] dark:border-[#684355] dark:bg-[#412B36] dark:text-[#F2BDD0] dark:hover:bg-[#503442]',
};
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_FILE = /\.(jpg|jpeg|png|pdf|zip|doc|docx|txt)$/i;
const SELECTED_PRIORITY: Record<string, string> = {
  LOW: 'border-[#89B5A0] bg-[#DDEFE4] text-[#355C49] ring-1 ring-[#89B5A0] dark:border-[#79AC91] dark:bg-[#304B3D] dark:text-[#D1EBDD] dark:ring-[#79AC91]',
  NORMAL: 'border-[#8DAFE0] bg-[#DCE9FA] text-[#315B90] ring-1 ring-[#8DAFE0] dark:border-[#86A9D8] dark:bg-[#304B6C] dark:text-[#D4E5FC] dark:ring-[#86A9D8]',
  HIGH: 'border-[#DEB577] bg-[#FAE9CC] text-[#76501F] ring-1 ring-[#DEB577] dark:border-[#D4AD73] dark:bg-[#514027] dark:text-[#F7DFB8] dark:ring-[#D4AD73]',
  URGENT: 'border-[#D99BAF] bg-[#F8DFE8] text-[#85425B] ring-1 ring-[#D99BAF] dark:border-[#D89CB1] dark:bg-[#573747] dark:text-[#F8D1DE] dark:ring-[#D89CB1]',
};

interface ServiceOption {
  id: string;
  name: string;
  departmentName?: string;
  categoryId?: string;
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
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState(preSelectedServiceId || '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>(TicketPriority.NORMAL);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<CreatedTicket | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [activeVideo, setActiveVideo] = useState<TutorialVideoSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const { data: services, isLoading: isLoadingServices, isError: isServicesError, refetch: refetchServices } = useQuery({
    queryKey: ['available-services', 'create-ticket-v2'],
    queryFn: async (): Promise<ServiceOption[]> => {
      const res = await api.get('/services');
      return normalizeServices(res.data);
    },
  });

  const { data: relatedVideos = [] } = useQuery<TutorialVideoSummary[]>({
    queryKey: ['service-tutorial-videos', selectedServiceId],
    queryFn: async () => {
      const res = await api.get(
        `/videos?serviceId=${encodeURIComponent(selectedServiceId)}`,
      );
      return Array.isArray(res.data) ? res.data : [];
    },
    enabled: Boolean(selectedServiceId),
  });

  const categories = useMemo(() => {
    if (!Array.isArray(services)) return [];
    const seen = new Map<string, string>();
    for (const s of services) {
      const catId = s.categoryId || s.categoryName || '__other__';
      if (!seen.has(catId)) {
        seen.set(catId, s.categoryName || 'سایر خدمات');
      }
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [services]);

  const filteredServices = useMemo(() => {
    if (!Array.isArray(services) || !selectedCategoryId) return [];
    return services.filter(
      (s) => (s.categoryId || s.categoryName || '__other__') === selectedCategoryId,
    );
  }, [services, selectedCategoryId]);

  useEffect(() => {
    if (Array.isArray(services) && selectedServiceId) {
      const found = services.find((s) => s.id === selectedServiceId);
      if (found) {
        const catId = found.categoryId || found.categoryName || '__other__';
        if (selectedCategoryId !== catId) {
          setSelectedCategoryId(catId);
        }
        if (found.defaultPriority) setPriority(found.defaultPriority);
      }
    }
  }, [services, selectedServiceId]);

  const handleCategoryChange = (nextCategoryId: string) => {
    setSelectedCategoryId(nextCategoryId);
    if (selectedServiceId && Array.isArray(services)) {
      const current = services.find((s) => s.id === selectedServiceId);
      const currentCatId = current
        ? current.categoryId || current.categoryName || '__other__'
        : '';
      if (currentCatId !== nextCategoryId) {
        setSelectedServiceId('');
      }
    } else {
      setSelectedServiceId('');
    }
  };

  useEffect(() => {
    if (copyStatus === 'idle') return;
    const timeout = window.setTimeout(() => setCopyStatus('idle'), 2500);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);

  const selectedServiceObj = Array.isArray(services)
    ? services.find((s) => s.id === selectedServiceId)
    : undefined;

  const removeFile = () => {
    setFile(null);
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const chooseFile = (candidate?: File) => {
    if (!candidate || submittingRef.current) return;
    if (candidate.size > MAX_FILE_SIZE || !ACCEPTED_FILE.test(candidate.name)) {
      removeFile();
      setFileError(candidate.size > MAX_FILE_SIZE
        ? 'حجم فایل نباید بیشتر از ۱۰ مگابایت باشد.'
        : 'فرمت فایل مجاز نیست. لطفاً یکی از فرمت‌های زیر را انتخاب کنید.');
      return;
    }
    setFile(candidate);
    setFileError(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (submittingRef.current || isLoading) return;
    if (e.dataTransfer.files.length > 1) {
      removeFile();
      setFileError('لطفاً فقط یک فایل انتخاب کنید.');
      return;
    }
    chooseFile(e.dataTransfer.files[0]);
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
    if (fileError) {
      setError('لطفاً خطای فایل پیوست را برطرف کنید یا فایل را حذف کنید.');
      return;
    }
    if (!selectedServiceObj) {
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
    if (file && file.size > MAX_FILE_SIZE) {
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
          <h1 className="text-xl font-extrabold text-foreground">تیکت با موفقیت ثبت شد</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-7 text-muted-foreground">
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
    <div dir="rtl" className="mx-auto w-full max-w-[1080px] min-w-0 space-y-4 pb-6 sm:space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#173B63] text-white">
            <Plus className="h-6 w-6" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold leading-8 text-foreground sm:text-2xl">ثبت درخواست جدید</h1>
            <p className="mt-0.5 text-[13px] leading-6 text-muted-foreground">درخواست خود را برای واحد مربوطه ارسال کنید.</p>
          </div>
        </div>
        <Link to="/tickets" className={SECONDARY}><ArrowRight className="h-4 w-4" strokeWidth={1.7} /> بازگشت به کارتابل</Link>
      </header>

      <section className={PANEL} aria-labelledby="new-ticket-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5 sm:px-6">
          <h2 id="new-ticket-heading" className="text-base font-bold text-foreground">اطلاعات درخواست</h2>
          <p className="text-xs text-muted-foreground"><span className="text-rose-600 dark:text-rose-300">*</span> فیلدهای الزامی</p>
        </div>
        <form onSubmit={handleSubmit} aria-busy={isLoading}>
          <div className="px-4 py-4 sm:px-6 sm:py-5">
            {error && (
              <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-sm leading-6 text-destructive">
                <AlertCircle className="mt-1 h-4 w-4 shrink-0" /><span className="flex-1">{error}</span>
                <button type="button" aria-label="بستن پیام خطا" onClick={() => setError(null)} className="cursor-pointer rounded p-1 hover:bg-destructive/10"><X className="h-4 w-4" /></button>
              </div>
            )}
            <fieldset disabled={isLoading} className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] xl:gap-6">
              <div className="min-w-0 space-y-4">
                <div className="space-y-2.5">
                  {isLoadingServices ? (
                    <div className="flex min-h-12 items-center gap-2 rounded-xl border border-border px-4 text-sm text-muted-foreground"><LoadingSpinner size="sm" /> دریافت خدمات...</div>
                  ) : isServicesError && !services ? (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm text-muted-foreground">
                      <span>دریافت فهرست خدمات ناموفق بود.</span>
                      <button type="button" style={BUTTON_TEXT} onClick={() => void refetchServices()} className={SECONDARY}><RefreshCw className="h-4 w-4" /> تلاش مجدد</button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="ticket-category" required>دسته‌بندی خدمت</FieldLabel>
                        <div className="relative">
                          <select
                            id="ticket-category"
                            required
                            value={selectedCategoryId}
                            onChange={(e) => handleCategoryChange(e.target.value)}
                            style={CONTROL_TEXT}
                            className={`${FIELD} h-11 cursor-pointer appearance-none py-0 ps-3.5 pe-10 ${selectedCategoryId ? '' : 'text-muted-foreground'}`}
                          >
                            <option value="">انتخاب دسته‌بندی...</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </select>
                          <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="ticket-service" required>نوع خدمت</FieldLabel>
                        <div className="relative">
                          <select
                            id="ticket-service"
                            required
                            disabled={!selectedCategoryId || filteredServices.length === 0}
                            value={selectedServiceId}
                            onChange={(e) => setSelectedServiceId(e.target.value)}
                            style={CONTROL_TEXT}
                            className={`${FIELD} h-11 cursor-pointer appearance-none py-0 ps-3.5 pe-10 ${selectedServiceId ? '' : 'text-muted-foreground'}`}
                          >
                            <option value="">
                              {selectedCategoryId ? 'انتخاب خدمت...' : 'ابتدا دسته‌بندی را انتخاب کنید'}
                            </option>
                            {filteredServices.map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                          <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        </div>
                      </div>
                    </div>
                  )}
                  {services?.length === 0 && <p className="text-xs leading-6 text-muted-foreground">در حال حاضر خدمتی برای انتخاب وجود ندارد.</p>}
                  {selectedServiceObj && (selectedServiceObj.description || selectedServiceObj.departmentName) && (
                    <div className="flex items-start gap-2 rounded-lg bg-[#EAF2FC] px-3 py-2 text-xs leading-6 text-[#294D70] dark:bg-[#203B5B] dark:text-[#C3D0E0]">
                      <Info className="mt-1 h-4 w-4 shrink-0" />
                      <div className="min-w-0">
                        {selectedServiceObj.departmentName && (
                          <span className="font-semibold">واحد پاسخگو: {selectedServiceObj.departmentName}</span>
                        )}
                        {selectedServiceObj.departmentName && selectedServiceObj.description && ' — '}
                        {selectedServiceObj.description && <span>{selectedServiceObj.description}</span>}
                      </div>
                    </div>
                  )}
                  {relatedVideos.length > 0 && (
                    <div
                      role="status"
                      className="rounded-xl border border-[#D4B475]/55 bg-[#FFF9EB] p-3.5 text-xs leading-6 text-[#694916] dark:border-[#7B6235] dark:bg-[#352B1B] dark:text-[#F4DCAC]"
                    >
                      <div className="flex items-start gap-2.5">
                        <Video className="mt-0.5 h-4 w-4 shrink-0 text-[#B47818] dark:text-[#ECC476]" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div>
                            <p className="font-bold">
                              ویدیوی آموزشی مرتبط با این خدمت موجود است
                            </p>
                            <p className="mt-0.5 opacity-90">
                              ممکن است پاسخ مشکل شما در ویدیوی آموزشی زیر وجود داشته باشد. پیش از ثبت تیکت، می‌توانید آن را مشاهده کنید:
                            </p>
                          </div>
                          <div className="flex flex-col gap-2">
                            {relatedVideos.map((video) => (
                              <div
                                key={video.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6CF9E] bg-white/80 px-3 py-2 dark:border-[#5D4B2B] dark:bg-[#261F14]"
                              >
                                <span className="font-semibold text-foreground">
                                  {video.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveVideo(video)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#173B63] px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#245488] dark:bg-[#245488] dark:hover:bg-[#31679D]"
                                >
                                  <PlayCircle className="h-3.5 w-3.5" />
                                  مشاهده ویدیو
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <FieldLabel htmlFor="ticket-subject" required>عنوان درخواست</FieldLabel>
                  <input id="ticket-subject" type="text" placeholder="مثال: قطعی اینترنت در دانشکده کامپیوتر" value={subject} onChange={(e) => setSubject(e.target.value)} style={CONTROL_TEXT} className={`${FIELD} h-12 py-0`} required minLength={3} />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel htmlFor="ticket-description" required>شرح درخواست</FieldLabel>
                  <textarea id="ticket-description" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="مشکل، زمان وقوع و جزئیات لازم برای رسیدگی را بنویسید..." style={CONTROL_TEXT} className={`${FIELD} min-h-[130px] resize-y leading-7`} required minLength={10} aria-describedby="ticket-description-hint" />
                  <p id="ticket-description-hint" className="text-xs leading-6 text-muted-foreground">شرح دقیق‌تر به رسیدگی بهتر کمک می‌کند.</p>
                </div>
              </div>

              <div className="min-w-0 space-y-4 border-t border-border pt-4 xl:border-t-0 xl:border-s xl:ps-6 xl:pt-0">
                <fieldset className="min-w-0">
                  <legend className={`${LABEL} mb-2`}>اولویت درخواست</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.values(TicketPriority).map((p) => (
                      <button key={p} type="button" style={BUTTON_TEXT} aria-pressed={priority === p} onClick={() => setPriority(p)} className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-[10px] border px-2.5 py-2 text-start leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed ${priority === p ? (SELECTED_PRIORITY[p] || 'border-primary bg-primary/10 text-primary') : (PASTEL_PRIORITY[p] || 'border-border bg-card text-foreground hover:bg-muted/50')}`}>
                        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[p] || 'bg-[#91BCA7]'}`} />
                        <span className="min-w-0 flex-1">{TicketPriorityLabelsPersian[p]}</span>
                        {priority === p && <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs leading-6 text-muted-foreground">اولویت را متناسب با میزان فوریت مشکل انتخاب کنید.</p>
                </fieldset>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldLabel htmlFor="ticket-attachment">فایل پیوست</FieldLabel>
                    <span className="text-xs text-muted-foreground">اختیاری</span>
                  </div>
                  <div onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); if (!isLoading && !submittingRef.current) { e.dataTransfer.dropEffect = 'copy'; setIsDragging(true); } }} onDragLeave={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setIsDragging(false); }} onDrop={handleDrop} className={`rounded-xl border border-dashed p-3.5 text-center transition-colors ${isDragging ? 'border-[#4388D6] bg-blue-500/10' : 'border-[#B8CDE2] bg-muted/25 dark:border-[#52749A]'}`}>
                    <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]"><Paperclip className="h-5 w-5" strokeWidth={1.7} /></div>
                    <p className="text-sm font-semibold text-foreground">فایل را اینجا رها کنید</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">حداکثر ۱۰ مگابایت، یک فایل</p>
                    <input ref={fileInputRef} id="ticket-attachment" type="file" className="sr-only" tabIndex={-1} accept=".jpg,.jpeg,.png,.pdf,.zip,.doc,.docx,.txt" aria-describedby="ticket-file-formats" onChange={(e) => chooseFile(e.target.files?.[0])} />
                    <button type="button" style={BUTTON_TEXT} onClick={() => fileInputRef.current?.click()} className={`${SECONDARY} mt-3`}><Upload className="h-4 w-4" strokeWidth={1.7} />{file ? 'تغییر فایل' : 'انتخاب فایل'}</button>
                    <p id="ticket-file-formats" className="mt-2 text-[11px] leading-5 text-muted-foreground"><bdi dir="ltr">PDF, PNG, JPG, JPEG, ZIP, DOC, DOCX, TXT</bdi></p>
                  </div>
                  {file && (
                    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-card p-2.5">
                      <FileText className="h-5 w-5 shrink-0 text-[#245EA8] dark:text-[#B2D3F8]" />
                      <div className="min-w-0 flex-1"><p dir="auto" title={file.name} className="truncate text-xs font-medium text-foreground">{file.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{Math.max(1, Math.ceil(file.size / 1024)).toLocaleString('fa-IR')} کیلوبایت</p></div>
                      <button type="button" onClick={removeFile} aria-label="حذف فایل پیوست" title="حذف فایل" className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-primary"><X className="h-4 w-4" /></button>
                    </div>
                  )}
                  {fileError && (
                    <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 p-2.5 text-xs leading-5 text-destructive">
                      <span className="flex-1">{fileError}</span><button type="button" onClick={removeFile} aria-label="پاک کردن خطای فایل و ادامه بدون پیوست" className="shrink-0 cursor-pointer p-1"><X className="h-4 w-4" /></button>
                    </div>
                  )}
                </div>
              </div>
            </fieldset>
          </div>
          <footer className="flex flex-col gap-3 border-t border-border bg-muted/20 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="flex items-center gap-2 text-xs leading-6 text-muted-foreground"><Info className="h-4 w-4 shrink-0" /> پس از ثبت، شماره پیگیری دریافت می‌کنید.</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" style={BUTTON_TEXT} onClick={() => navigate('/tickets')} disabled={isLoading} className={SECONDARY}>انصراف</button>
              <button type="submit" style={BUTTON_TEXT} disabled={isLoading || isLoadingServices || (isServicesError && !services) || !selectedServiceObj || Boolean(fileError)} className={PRIMARY}>
                {isLoading ? <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Send className="h-4 w-4" strokeWidth={1.8} />}
                {isLoading ? 'در حال ثبت درخواست...' : 'ثبت و ارسال تیکت'}
              </button>
            </div>
          </footer>
        </form>
      </section>
      <VideoPlayerModal
        video={activeVideo}
        onClose={() => setActiveVideo(null)}
      />
    </div>
  );
};
