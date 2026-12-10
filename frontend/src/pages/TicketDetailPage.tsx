import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import {
  UserRole,
  TicketStatus,
  ObjectionStatus,
  TicketStatusLabelsPersian,
  TicketPriorityLabelsPersian,
  RoleLabelsPersian,
  ObjectionStatusLabelsPersian,
  TicketHistoryActionLabelsPersian,
} from '@nit-help/shared';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getErrorMessage } from '@/lib/api';
import {
  toPersianDigits,
  formatPersianDate,
  getStatusBadgeVariant,
  getPriorityBadgeVariant,
  getObjectionBadgeVariant,
} from '@/lib/utils';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { LoadingSpinner, EmptyState } from '@/components/ui/empty-state';
import {
  ArrowRight,
  Send,
  UserCheck,
  Clock,
  Lock,
  Paperclip,
  Download,
  Star,
  AlertTriangle,
  History,
  CheckCircle2,
  RefreshCw,
  MessageSquare,
  FileText,
  ChevronDown,
  X,
} from 'lucide-react';

const PANEL = 'min-w-0 rounded-[14px] border border-border bg-card shadow-[0_3px_15px_rgba(23,59,99,0.04)]';
const BADGE = 'inline-flex items-center rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold leading-5';
const LABEL = 'block text-[12px] font-semibold leading-6 text-[#40536D] dark:text-[#C3D0E0]';
const FIELD = 'block w-full min-w-0 rounded-[8px] border border-[#D5DFEA] bg-card px-3 text-foreground outline-none transition-colors placeholder:text-[#8493A5] hover:border-[#A9BED4] focus:border-[#4388D6] focus:ring-[3px] focus:ring-[#4388D6]/10 disabled:opacity-60 dark:border-[#35465C] dark:hover:border-[#587697] dark:focus:border-[#79A9DD]';
const FIELD_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 400, lineHeight: '23px' };
const BUTTON_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: 12, fontWeight: 600, lineHeight: '20px' };

function asList(value: unknown): any[] {
  for (let depth = 0; depth < 4; depth++) {
    if (Array.isArray(value)) return value.filter(item => item && typeof item === 'object');
    if (!value || typeof value !== 'object') break;
    const envelope = value as Record<string, unknown>;
    value = envelope.data ?? envelope.items ?? envelope.services ?? envelope.results;
  }
  return [];
}

function FieldInput({ className = '', style, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${FIELD} h-[42px] ${className}`} style={{ ...FIELD_TEXT, ...style }} />;
}
function FieldTextarea({ className = '', style, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${FIELD} min-h-[96px] resize-y py-2.5 ${className}`} style={{ ...FIELD_TEXT, ...style }} />;
}
function FieldSelect({ className = '', style, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <div className="relative min-w-0"><select {...props} className={`${FIELD} h-[42px] cursor-pointer appearance-none pe-9 ${className}`} style={{ ...FIELD_TEXT, paddingInlineEnd: 36, ...style }}>{children}</select><ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></div>;
}
function ActionButton({ variant = 'outline', isLoading = false, className = '', children, disabled, type = 'button', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'outline'; isLoading?: boolean }) {
  return <button {...props} type={type} disabled={disabled || isLoading} aria-busy={isLoading} style={BUTTON_TEXT} className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-lg border px-3.5 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-50 ${variant === 'primary' ? 'border-[#173B63] bg-[#173B63] text-white hover:bg-[#245488] dark:border-[#527CAD] dark:bg-[#245488]' : 'border-border bg-card text-[#40536D] hover:border-[#A9BED4] hover:bg-muted dark:text-[#C3D0E0]'} ${className}`}>
    {isLoading && <RefreshCw className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" />}{children}
  </button>;
}
function PanelHeading({ icon: Icon, title, meta }: { icon: React.ElementType; title: string; meta?: string }) {
  return <header className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-border px-5 py-4"><div className="flex min-w-0 items-center gap-2.5"><Icon className="h-[18px] w-[18px] shrink-0 text-[#245EA8] dark:text-[#B2D3F8]" strokeWidth={1.8} /><h2 className="text-sm font-extrabold leading-6 text-[#142B49] dark:text-[#EDF4FC]">{title}</h2></div>{meta !== undefined && <span className="rounded-md bg-muted px-2 py-1 text-[11px] font-semibold text-muted-foreground">{meta}</span>}</header>;
}
function MetaRow({ label, value }: { label: string; value?: string | null }) {
  return <div className="py-3.5"><dt className="text-[11px] leading-5 text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-[13px] font-semibold leading-6 text-foreground">{value || '—'}</dd></div>;
}
function ErrorBanner({ message, onClose }: { message: string; onClose: () => void }) {
  return <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-[12px] leading-6 text-destructive"><AlertTriangle className="mt-1 h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 break-words">{message}</span><button type="button" aria-label="بستن پیام خطا" onClick={onClose} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-destructive/10"><X className="h-4 w-4" /></button></div>;
}

export const TicketDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, hasRole } = useAuth();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const entrance = (delay: number) => ({ initial: reduceMotion ? false as const : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: reduceMotion ? 0 : 0.32, delay: reduceMotion ? 0 : delay } });

  const isStaff = hasRole(UserRole.SPECIALIST, UserRole.MANAGER, UserRole.ADMIN);
  const isManagerOrAdmin = hasRole(UserRole.MANAGER, UserRole.ADMIN);

  // States
  const [replyContent, setReplyContent] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);

  // Modals
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<TicketStatus>(TicketStatus.IN_PROGRESS);
  const [statusNote, setStatusNote] = useState('');

  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [reassignMode, setReassignMode] = useState<'service' | 'specialist'>('service');
  const [targetServiceId, setTargetServiceId] = useState<string>('');
  const [assignedSpecialistId, setAssignedSpecialistId] = useState<string>('');
  const [assignNote, setAssignNote] = useState('');

  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');

  const [objectionModalOpen, setObjectionModalOpen] = useState(false);
  const [objectionDesc, setObjectionDesc] = useState('');

  const [reviewObjectionModalOpen, setReviewObjectionModalOpen] = useState(false);
  const [objectionReviewStatus, setObjectionReviewStatus] = useState<ObjectionStatus>(ObjectionStatus.RESOLVED);
  const [objectionReviewNote, setObjectionReviewNote] = useState('');

  const [actionError, setActionError] = useState<string | null>(null);

  // Fetch ticket details
  const { data: ticket, isLoading, error: fetchError } = useQuery({
    queryKey: ['ticket-detail', id],
    queryFn: async () => {
      const res = await api.get(`/tickets/${id}`);
      return res.data;
    },
    enabled: !!id,
  });

  // Fetch available specialists for assignment
  const { data: specialists, isLoading: specialistsLoading, isError: specialistsError, refetch: refetchSpecialists } = useQuery({
    queryKey: ['specialists-list', ticket?.departmentId],
    queryFn: async () => {
      const res = await api.get(`/users/specialists?departmentId=${ticket.departmentId}`);
      return res.data;
    },
    enabled: isManagerOrAdmin && !!ticket?.departmentId,
  });

  // Fetch active services for service-based reassignment
  const { data: availableServices, isLoading: servicesLoading, isError: servicesError, refetch: refetchServices } = useQuery({
    queryKey: ['reassign-services-list'],
    queryFn: async () => {
      const res = await api.get('/services');
      return res.data;
    },
    enabled: isStaff,
  });

  // Mutation: Claim unassigned ticket
  const claimMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/tickets/${id}/claim`, {});
      return res.data;
    },
    onMutate: () => { setActionError(null); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ticket-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['tickets-list'] });
    },
    onError: (err: any) => {
      setActionError(getErrorMessage(err));
    },
  });

  // Mutation: Send message
  const sendMessageMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/tickets/${id}/messages`, {
        content: replyContent.trim(),
        isInternal: isStaff && isInternalNote,
      });
      return res.data;
    },
    onMutate: () => { setActionError(null); },
    onSuccess: () => {
      setReplyContent('');
      queryClient.invalidateQueries({ queryKey: ['ticket-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['tickets-list'] });
    },
    onError: (err: any) => {
      setActionError(getErrorMessage(err));
    },
  });

  // Mutation: Update status
  const updateStatusMutation = useMutation({
    mutationFn: async () => {
      const res = await api.patch(`/tickets/${id}/status`, {
        status: newStatus,
        note: statusNote.trim() || undefined,
      });
      return res.data;
    },
    onMutate: () => { setActionError(null); },
    onSuccess: () => {
      setStatusModalOpen(false);
      setStatusNote('');
      queryClient.invalidateQueries({ queryKey: ['ticket-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['tickets-list'] });
    },
    onError: (err: any) => {
      setActionError(getErrorMessage(err));
    },
  });

  // Mutation: Reassign ticket (to another service or specialist)
  const assignMutation = useMutation({
    mutationFn: async () => {
      const payload =
        reassignMode === 'service' || !isManagerOrAdmin
          ? {
              serviceId: targetServiceId,
              note: assignNote.trim() || undefined,
            }
          : {
              assignedToId:
                assignedSpecialistId === 'unassigned' ? null : assignedSpecialistId,
              note: assignNote.trim() || undefined,
            };

      const res = await api.patch(`/tickets/${id}/assignment`, payload);
      return res.data;
    },
    onMutate: () => { setActionError(null); },
    onSuccess: () => {
      setAssignModalOpen(false);
      setAssignNote('');
      queryClient.invalidateQueries({ queryKey: ['ticket-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['tickets-list'] });
    },
    onError: (err: any) => {
      setActionError(getErrorMessage(err));
    },
  });

  // Mutation: Submit feedback
  const feedbackMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/tickets/${id}/feedback`, {
        rating,
        comment: feedbackComment.trim() || undefined,
      });
      return res.data;
    },
    onMutate: () => { setActionError(null); },
    onSuccess: () => {
      setFeedbackModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['ticket-detail', id] });
    },
    onError: (err: any) => {
      setActionError(getErrorMessage(err));
    },
  });

  // Mutation: Submit objection
  const objectionMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/tickets/${id}/objections`, {
        description: objectionDesc.trim(),
      });
      return res.data;
    },
    onMutate: () => { setActionError(null); },
    onSuccess: () => {
      setObjectionModalOpen(false);
      setObjectionDesc('');
      queryClient.invalidateQueries({ queryKey: ['ticket-detail', id] });
    },
    onError: (err: any) => {
      setActionError(getErrorMessage(err));
    },
  });

  // Mutation: Review objection
  const reviewObjectionMutation = useMutation({
    mutationFn: async () => {
      const res = await api.patch(`/tickets/${id}/objections/review`, {
        status: objectionReviewStatus,
        resolutionNote: objectionReviewNote.trim(),
      });
      return res.data;
    },
    onMutate: () => { setActionError(null); },
    onSuccess: () => {
      setReviewObjectionModalOpen(false);
      setObjectionReviewNote('');
      queryClient.invalidateQueries({ queryKey: ['ticket-detail', id] });
    },
    onError: (err: any) => {
      setActionError(getErrorMessage(err));
    },
  });

  if (isLoading) return <LoadingSpinner size="lg" />;

  if (fetchError || !ticket) {
    return (
      <EmptyState
        title="تیکت یافت نشد"
        description="شما دسترسی به این تیکت ندارید یا تیکت حذف شده است."
        actionLabel="بازگشت به فهرست تیکت‌ها"
        onAction={() => window.location.href = '/tickets'}
      />
    );
  }

  const isRequester = user?.id === ticket.requesterId;
  const isResolvedOrClosed =
    ticket.status === TicketStatus.RESOLVED || ticket.status === TicketStatus.CLOSED;

  const messages = asList(ticket.messages);
  const attachments = asList(ticket.attachments);
  const history = asList(ticket.history);
  const busy = claimMutation.isPending || updateStatusMutation.isPending || assignMutation.isPending || feedbackMutation.isPending || objectionMutation.isPending || reviewObjectionMutation.isPending;
  const modalOpen = statusModalOpen || assignModalOpen || feedbackModalOpen || objectionModalOpen || reviewObjectionModalOpen;

  return (
    <div dir="rtl" className="mx-auto min-w-0 max-w-[1500px] space-y-5 pb-8 sm:space-y-6">
      <motion.div {...entrance(0)} className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/tickets" className="inline-flex items-center gap-2 rounded-lg text-[12px] font-semibold text-[#52657D] transition-colors hover:text-[#245EA8] focus-visible:outline-2 focus-visible:outline-primary dark:text-[#B9C9DB]">
          <ArrowRight className="h-4 w-4" strokeWidth={1.8} /> بازگشت به فهرست تیکت‌ها
        </Link>
        <span className="text-[11px] font-medium text-muted-foreground">کارتابل / جزئیات درخواست</span>
      </motion.div>

      {actionError && !modalOpen && <ErrorBanner message={actionError} onClose={() => setActionError(null)} />}

      <motion.section {...entrance(0.04)} className={`${PANEL} overflow-hidden`}>
        <div className="h-[3px] bg-gradient-to-l from-[#173B63] via-[#4388D6]/60 to-transparent" />
        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="rounded-md border border-[#CBDDF1] bg-[#EDF4FD] px-2.5 py-1 text-[12px] font-semibold tabular-nums text-[#24548A] dark:border-[#345675] dark:bg-[#1D3551] dark:text-[#B2D3F8]">{ticket.ticketNumber}</span>
            <span className={`${BADGE} ${getStatusBadgeVariant(ticket.status)}`}>{TicketStatusLabelsPersian[ticket.status as keyof typeof TicketStatusLabelsPersian] || ticket.status}</span>
            <span className={`${BADGE} ${getPriorityBadgeVariant(ticket.priority)}`}>اولویت {TicketPriorityLabelsPersian[ticket.priority as keyof typeof TicketPriorityLabelsPersian] || ticket.priority}</span>
          </div>
          <div>
            <h1 className="break-words text-xl font-extrabold leading-9 text-[#142B49] dark:text-[#EDF4FC] sm:text-[24px]">{ticket.subject}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] leading-6 text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 shrink-0" /> ثبت: {formatPersianDate(ticket.createdAt)}</span>
              <span>آخرین به‌روزرسانی: {formatPersianDate(ticket.updatedAt)}</span>
            </div>
          </div>
          {(isStaff || (isRequester && ((ticket.status === TicketStatus.RESOLVED && !ticket.feedback) || (isResolvedOrClosed && !ticket.objection)))) && (
            <div className="flex flex-wrap items-center gap-2.5 border-t border-dashed border-border pt-4">
              {isStaff && !ticket.assignedToId && ticket.status !== TicketStatus.CLOSED && (
                <ActionButton variant="primary" disabled={busy} isLoading={claimMutation.isPending} onClick={() => claimMutation.mutate()}><CheckCircle2 className="h-4 w-4" />پذیرش تیکت</ActionButton>
              )}
              {isStaff && <>
                <ActionButton disabled={busy} onClick={() => { setActionError(null); setNewStatus(ticket.status); setStatusModalOpen(true); }}><RefreshCw className="h-4 w-4" />تغییر وضعیت</ActionButton>
                <ActionButton disabled={busy} onClick={() => { setActionError(null); setReassignMode('service'); setTargetServiceId(ticket.serviceId || ''); setAssignedSpecialistId(ticket.assignedToId || 'unassigned'); setAssignModalOpen(true); }}><UserCheck className="h-4 w-4" />ارجاع تیکت</ActionButton>
              </>}
              {isRequester && ticket.status === TicketStatus.RESOLVED && !ticket.feedback && <ActionButton variant="primary" disabled={busy} onClick={() => { setActionError(null); setFeedbackModalOpen(true); }}><Star className="h-4 w-4" />ثبت نظر و امتیاز</ActionButton>}
              {isRequester && isResolvedOrClosed && !ticket.objection && <ActionButton disabled={busy} onClick={() => { setActionError(null); setObjectionModalOpen(true); }}><AlertTriangle className="h-4 w-4" />ثبت اعتراض</ActionButton>}
            </div>
          )}
        </div>
      </motion.section>

      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <motion.section {...entrance(0.1)} className={PANEL}>
            <PanelHeading icon={MessageSquare} title="گفتگو و تاریخچه پیام‌ها" meta={`${toPersianDigits(messages.length)} پیام`} />
            <div className="space-y-5 p-4 sm:p-5">
              {messages.length === 0 && <p className="rounded-lg border border-dashed border-border p-6 text-center text-[12px] text-muted-foreground">هنوز پیامی در این گفتگو ثبت نشده است.</p>}
              {messages.map((m: any) => {
                const staffAuthor = [UserRole.SPECIALIST, UserRole.MANAGER, UserRole.ADMIN].includes(m.authorRole);
                return (
                  <article key={m.id} className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <div aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold ${staffAuthor ? 'bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]' : 'bg-muted text-muted-foreground'}`}>{String(m.authorName || '؟').trim().slice(0, 1)}</div>
                      <span className="text-[13px] font-bold text-foreground">{m.authorName || 'کاربر'}</span>
                      <span className="text-[11px] text-muted-foreground">{RoleLabelsPersian[m.authorRole as keyof typeof RoleLabelsPersian] || m.authorRole}</span>
                      <time className="ms-auto text-[11px] text-muted-foreground">{formatPersianDate(m.createdAt)}</time>
                    </div>
                    <div className={`rounded-[10px] border px-4 py-3.5 sm:ms-10 ${m.isInternal ? 'border-[#EAD6A9] bg-[#FFFAEF] dark:border-[#645137] dark:bg-[#30291E]' : staffAuthor ? 'border-[#D5E4F4] bg-[#F3F7FC] dark:border-[#345675] dark:bg-[#192D45]' : 'border-border bg-card'}`}>
                      {m.isInternal && <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-[#885B15] dark:text-[#F1D4A4]"><Lock className="h-3.5 w-3.5" />یادداشت داخلی محرمانه همکاران</div>}
                      <p className="whitespace-pre-wrap break-words text-[13px] leading-7 text-foreground [overflow-wrap:anywhere]">{m.content}</p>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="rounded-b-[14px] border-t border-border bg-[#F8FAFD] p-4 dark:bg-[#162438] sm:p-5">
              {!ticket.closedAt ? (
                <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (replyContent.trim() && !sendMessageMutation.isPending) sendMessageMutation.mutate(); }}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label htmlFor="ticket-reply" className={LABEL}>ارسال پاسخ جدید</label>
                    {isStaff && <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-muted-foreground">
                      <input type="checkbox" checked={isInternalNote} onChange={e => setIsInternalNote(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#A47430]" /> <span>یادداشت داخلی (فقط همکاران)</span>
                    </label>}
                  </div>
                  {isStaff && isInternalNote && <div className="flex items-center gap-2 rounded-lg border border-[#EAD6A9] bg-[#FFFAEF] p-2.5 text-[11px] leading-6 text-[#885B15] dark:border-[#645137] dark:bg-[#30291E] dark:text-[#F1D4A4]"><Lock className="h-4 w-4 shrink-0" />این یادداشت برای درخواست‌کننده قابل مشاهده نیست.</div>}
                  <FieldTextarea id="ticket-reply" rows={4} value={replyContent} onChange={e => setReplyContent(e.target.value)} placeholder={isInternalNote ? 'متن یادداشت داخلی را بنویسید...' : 'پاسخ خود را بنویسید...'} disabled={sendMessageMutation.isPending} />
                  <div className="flex justify-end"><ActionButton type="submit" variant="primary" disabled={!replyContent.trim()} isLoading={sendMessageMutation.isPending}><Send className="h-4 w-4" />{isInternalNote ? 'ثبت یادداشت داخلی' : 'ارسال پاسخ'}</ActionButton></div>
                </form>
              ) : <p className="flex items-center justify-center gap-2 py-2 text-center text-[12px] leading-6 text-muted-foreground"><Lock className="h-4 w-4 shrink-0" />این تیکت بسته شده است و امکان ارسال پیام جدید وجود ندارد.</p>}
            </div>
          </motion.section>

          {ticket.objection && <motion.section {...entrance(0.16)} className={PANEL}>
            <PanelHeading icon={AlertTriangle} title="اعتراض ثبت‌شده" />
            <div className="space-y-4 p-5">
              <span className={`${BADGE} ${getObjectionBadgeVariant(ticket.objection.status)}`}>{ObjectionStatusLabelsPersian[ticket.objection.status as keyof typeof ObjectionStatusLabelsPersian] || ticket.objection.status}</span>
              <div><h3 className={LABEL}>متن اعتراض کاربر</h3><p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/25 p-3 text-[13px] leading-7 text-foreground">{ticket.objection.description}</p></div>
              {ticket.objection.resolutionNote && <div><h3 className={LABEL}>نتیجه بررسی و پاسخ واحد</h3><p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-border p-3 text-[13px] leading-7 text-foreground">{ticket.objection.resolutionNote}</p></div>}
              {isStaff && ticket.objection.status === ObjectionStatus.PENDING && <ActionButton variant="primary" disabled={busy} onClick={() => { setActionError(null); setReviewObjectionModalOpen(true); }}>بررسی و پاسخ به اعتراض</ActionButton>}
            </div>
          </motion.section>}
          {ticket.feedback && <motion.section {...entrance(0.18)} className={PANEL}>
            <PanelHeading icon={Star} title="رضایت‌سنجی کاربر" />
            <div className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2"><div className="flex gap-1" dir="ltr" aria-label={`${ticket.feedback.rating} از ۵`}>
                {Array.from({ length: 5 }, (_, i) => <Star key={i} className={`h-5 w-5 ${i < ticket.feedback.rating ? 'fill-[#E4B66F] text-[#BD8941]' : 'text-muted-foreground/30'}`} />)}
              </div><span className="text-sm font-bold text-foreground">{toPersianDigits(ticket.feedback.rating)} از ۵</span></div>
              {ticket.feedback.comment && <p className="whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/25 p-3 text-[13px] leading-7 text-muted-foreground">{ticket.feedback.comment}</p>}
            </div>
          </motion.section>}
        </div>

        <aside className="min-w-0 space-y-5">
          <motion.section {...entrance(0.14)} className={PANEL}>
            <PanelHeading icon={FileText} title="مشخصات درخواست" />
            <dl className="divide-y divide-dashed divide-border px-5">
              <MetaRow label="خدمت درخواستی" value={ticket.serviceName} />
              <MetaRow label="واحد مسئول" value={ticket.departmentName} />
              <MetaRow label="کارشناس تخصیص‌یافته" value={ticket.assignedToName || 'هنوز تخصیص نیافته'} />
              <div className="py-4"><dt className="text-[11px] text-muted-foreground">درخواست‌کننده</dt><dd className="mt-1 break-words text-[13px] font-semibold leading-6 text-foreground">{ticket.requesterName || '—'}</dd><dd dir="ltr" className="mt-1 break-all text-right text-[11px] text-muted-foreground">{ticket.requesterEmail || 'ایمیل ثبت نشده'}</dd></div>
            </dl>
          </motion.section>
          <motion.section {...entrance(0.18)} className={PANEL}>
            <PanelHeading icon={Paperclip} title="فایل‌های پیوست" meta={toPersianDigits(attachments.length)} />
            <div className="space-y-2 p-4 sm:p-5">
              {attachments.length === 0 ? <p className="py-3 text-center text-[12px] text-muted-foreground">فایل پیوستی وجود ندارد.</p> : attachments.map((a: any) => <div key={a.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-border p-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><FileText className="h-4 w-4" /></div>
                <span title={a.originalName} className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">{a.originalName}</span>
                <a href={`${import.meta.env.VITE_API_URL || 'http://localhost:4000/api'}/attachments/${a.id}/download`} download title="دانلود فایل" aria-label={`دانلود ${a.originalName}`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#245EA8] transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary dark:text-[#B2D3F8]"><Download className="h-4 w-4" /></a>
              </div>)}
            </div>
          </motion.section>
          <motion.section {...entrance(0.22)} className={PANEL}>
            <PanelHeading icon={History} title="سوابق رویدادها" meta={toPersianDigits(history.length)} />
            <div className="p-5">
              {history.length === 0 ? <p className="py-3 text-center text-[12px] text-muted-foreground">سابقه‌ای ثبت نشده است.</p> : <ol className="space-y-5 border-s border-[#D5E4F4] ps-4 dark:border-[#345675]">
                {history.map((h: any) => <li key={h.id} className="relative min-w-0">
                  <span aria-hidden="true" className="absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-[#4388D6] ring-1 ring-[#B1D0F2]" />
                  <p className="break-words text-[12px] font-semibold leading-6 text-foreground">{h.actorName || '—'}</p>
                  <p className="text-[11px] leading-5 text-muted-foreground">{formatPersianDate(h.createdAt)}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-6 text-muted-foreground">{h.note || TicketHistoryActionLabelsPersian[h.action as keyof typeof TicketHistoryActionLabelsPersian] || h.action}</p>
                </li>)}
              </ol>}
            </div>
          </motion.section>
        </aside>
      </div>

      {/* MODAL: Change Status */}
      <Dialog open={statusModalOpen} onOpenChange={open => { if (!updateStatusMutation.isPending) setStatusModalOpen(open); }}>
        <DialogHeader>
          <DialogTitle>تغییر وضعیت تیکت</DialogTitle>
          <DialogDescription>
            وضعیت جدید گردش کار تیکت را انتخاب نمایید.
          </DialogDescription>
        </DialogHeader>
        <div dir="rtl" className="space-y-4 py-2">
          {actionError && <ErrorBanner message={actionError} onClose={() => setActionError(null)} />}
          <div className="space-y-1.5">
            <label htmlFor="status-new" className={LABEL}>وضعیت جدید</label>
            <FieldSelect id="status-new"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as TicketStatus)}
              
            >
              {Object.values(TicketStatus).map((s) => (
                <option key={s} value={s}>
                  {TicketStatusLabelsPersian[s]}
                </option>
              ))}
            </FieldSelect>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="status-note" className={LABEL}>توضیحات یا علت تغییر وضعیت (اختیاری)</label>
            <FieldTextarea id="status-note"
              placeholder="توضیحات تکمیلی..."
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <ActionButton variant="outline" disabled={updateStatusMutation.isPending} onClick={() => setStatusModalOpen(false)}>
            انصراف
          </ActionButton>
          <ActionButton
            variant="primary"
            onClick={() => updateStatusMutation.mutate()}
            isLoading={updateStatusMutation.isPending}
          >
            ثبت تغییر وضعیت
          </ActionButton>
        </DialogFooter>
      </Dialog>

      {/* MODAL: Reassign Service or Specialist */}
      <Dialog open={assignModalOpen} onOpenChange={open => { if (!assignMutation.isPending) setAssignModalOpen(open); }}>
        <DialogHeader>
          <DialogTitle>ارجاع تیکت</DialogTitle>
          <DialogDescription>
            با ارجاع تیکت به خدمت دیگر، دپارتمان به‌صورت خودکار به‌روزرسانی شده و کارشناسان مسئول خدمت جدید تیکت را دریافت می‌کنند.
          </DialogDescription>
        </DialogHeader>
        <div dir="rtl" className="space-y-4 py-2">
          {actionError && <ErrorBanner message={actionError} onClose={() => setActionError(null)} />}
          {isManagerOrAdmin && (
            <div className="grid grid-cols-2 gap-2">
              <ActionButton
                type="button"
                variant={reassignMode === 'service' ? 'primary' : 'outline'}
                onClick={() => setReassignMode('service')}
                className="text-xs"
              >
                ارجاع به خدمت دیگر
              </ActionButton>
              <ActionButton
                type="button"
                variant={reassignMode === 'specialist' ? 'primary' : 'outline'}
                onClick={() => setReassignMode('specialist')}
                className="text-xs"
              >
                تخصیص مستقیم کارشناس
              </ActionButton>
            </div>
          )}

          {reassignMode === 'service' || !isManagerOrAdmin ? (
            <div className="space-y-1.5">
              <label htmlFor="assign-service" className={LABEL}>انتخاب خدمت مقصد</label>
              <FieldSelect id="assign-service"
                value={targetServiceId}
                onChange={(e) => setTargetServiceId(e.target.value)}
                
              >
                <option value="">انتخاب خدمت مقصد</option>
                {asList(availableServices).map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.departmentName})
                  </option>
                ))}
              </FieldSelect>
              {servicesLoading && <p className="text-xs text-muted-foreground">در حال دریافت خدمات...</p>}
              {servicesError && <ActionButton onClick={() => void refetchServices()}>دریافت مجدد خدمات</ActionButton>}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="assign-specialist" className={LABEL}>انتخاب کارشناس</label>
              <FieldSelect id="assign-specialist"
                value={assignedSpecialistId}
                onChange={(e) => setAssignedSpecialistId(e.target.value)}
                
              >
                <option value="unassigned">-- بدون تخصیص (در صندوق ورودی خدمت) --</option>
                {asList(specialists).map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({RoleLabelsPersian[s.role as keyof typeof RoleLabelsPersian]})
                  </option>
                ))}
              </FieldSelect>
              {specialistsLoading && <p className="text-xs text-muted-foreground">در حال دریافت کارشناسان...</p>}
              {specialistsError && <ActionButton onClick={() => void refetchSpecialists()}>دریافت مجدد کارشناسان</ActionButton>}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="assign-note" className={LABEL}>یادداشت ارجاع (اختیاری)</label>
            <FieldInput id="assign-note"
              placeholder="علت ارجاع..."
              value={assignNote}
              onChange={(e) => setAssignNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <ActionButton variant="outline" disabled={assignMutation.isPending} onClick={() => setAssignModalOpen(false)}>
            انصراف
          </ActionButton>
          <ActionButton
            variant="primary"
            onClick={() => assignMutation.mutate()}
            isLoading={assignMutation.isPending}
            disabled={
              (reassignMode === 'service' || !isManagerOrAdmin)
                ? servicesLoading || servicesError || !targetServiceId || targetServiceId === ticket.serviceId
                : specialistsLoading || specialistsError || !assignedSpecialistId
            }
          >
            ثبت ارجاع
          </ActionButton>
        </DialogFooter>
      </Dialog>

      {/* MODAL: Submit Feedback Rating */}
      <Dialog open={feedbackModalOpen} onOpenChange={open => { if (!feedbackMutation.isPending) setFeedbackModalOpen(open); }}>
        <DialogHeader>
          <DialogTitle>نظرسنجی و امتیاز به کیفیت پاسخ‌گویی</DialogTitle>
          <DialogDescription>
            لطفاً رضایت خود را از نحوه رسیدگی به درخواست ثبت فرمایید.
          </DialogDescription>
        </DialogHeader>
        <div dir="rtl" className="space-y-4 py-2">
          {actionError && <ErrorBanner message={actionError} onClose={() => setActionError(null)} />}
          <div className="flex items-center justify-center gap-2 py-3">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`${toPersianDigits(star)} از ۵`}
                aria-pressed={star === rating}
                className="p-1 cursor-pointer transition-transform hover:scale-110"
              >
                <Star
                  className={`h-8 w-8 ${
                    star <= rating ? 'fill-[#E4B66F] text-[#BD8941]' : 'text-muted-foreground/30'
                  }`}
                />
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="feedback-comment" className={LABEL}>دیدگاه تکمیلی شما (اختیاری)</label>
            <FieldTextarea id="feedback-comment"
              placeholder="نظرات، پیشنهادات یا انتقادات خود را بنویسید..."
              value={feedbackComment}
              onChange={(e) => setFeedbackComment(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <ActionButton variant="outline" disabled={feedbackMutation.isPending} onClick={() => setFeedbackModalOpen(false)}>
            انصراف
          </ActionButton>
          <ActionButton
            variant="primary"
            onClick={() => feedbackMutation.mutate()}
            isLoading={feedbackMutation.isPending}
          >
            ثبت امتیاز
          </ActionButton>
        </DialogFooter>
      </Dialog>

      {/* MODAL: Submit Objection */}
      <Dialog open={objectionModalOpen} onOpenChange={open => { if (!objectionMutation.isPending) setObjectionModalOpen(open); }}>
        <DialogHeader>
          <DialogTitle>ثبت اعتراض نسبت به پاسخ تیکت</DialogTitle>
          <DialogDescription>
            در صورت عدم حل مشکل یا نارضایتی از پاسخ دریافتی، دلایل اعتراض خود را شرح دهید تا توسط مدیر واحد بازبینی گردد.
          </DialogDescription>
        </DialogHeader>
        <div dir="rtl" className="space-y-4 py-2">
          {actionError && <ErrorBanner message={actionError} onClose={() => setActionError(null)} />}
          <div className="space-y-1.5">
            <label htmlFor="objection-description" className={LABEL}>شرح اعتراض <span className="text-destructive">*</span></label>
            <FieldTextarea id="objection-description"
              placeholder="شرح دقیق علت اعتراض و عدم پذیرش پاسخ کارشناس..."
              rows={5}
              value={objectionDesc}
              onChange={(e) => setObjectionDesc(e.target.value)}
              required
            />
          </div>
        </div>
        <DialogFooter>
          <ActionButton variant="outline" disabled={objectionMutation.isPending} onClick={() => setObjectionModalOpen(false)}>
            انصراف
          </ActionButton>
          <ActionButton
            variant="primary"
            onClick={() => objectionMutation.mutate()}
            isLoading={objectionMutation.isPending}
            disabled={!objectionDesc.trim()}
          >
            ارسال اعتراض
          </ActionButton>
        </DialogFooter>
      </Dialog>

      {/* MODAL: Review Objection */}
      <Dialog open={reviewObjectionModalOpen} onOpenChange={open => { if (!reviewObjectionMutation.isPending) setReviewObjectionModalOpen(open); }}>
        <DialogHeader>
          <DialogTitle>بررسی و رسیدگی به اعتراض کاربر</DialogTitle>
          <DialogDescription>
            نتیجه بررسی اعتراض درخواست‌کننده را ثبت فرمایید.
          </DialogDescription>
        </DialogHeader>
        <div dir="rtl" className="space-y-4 py-2">
          {actionError && <ErrorBanner message={actionError} onClose={() => setActionError(null)} />}
          <div className="space-y-1.5">
            <label htmlFor="objection-review-status" className={LABEL}>نتیجه بازبینی</label>
            <FieldSelect id="objection-review-status"
              value={objectionReviewStatus}
              onChange={(e) => setObjectionReviewStatus(e.target.value as ObjectionStatus)}
              
            >
              <option value={ObjectionStatus.RESOLVED}>پذیرش اعتراض و بازگشایی تیکت (RESOLVED)</option>
              <option value={ObjectionStatus.REJECTED}>رد اعتراض (REJECTED)</option>
              <option value={ObjectionStatus.REVIEWING}>در حال بررسی کارشناسی (REVIEWING)</option>
            </FieldSelect>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="objection-review-note" className={LABEL}>توضیحات پاسخ به اعتراض <span className="text-destructive">*</span></label>
            <FieldTextarea id="objection-review-note"
              placeholder="توضیح دلایل پذیرش یا رد اعتراض جهت مشاهده کاربر..."
              rows={4}
              value={objectionReviewNote}
              onChange={(e) => setObjectionReviewNote(e.target.value)}
              required
            />
          </div>
        </div>
        <DialogFooter>
          <ActionButton variant="outline" disabled={reviewObjectionMutation.isPending} onClick={() => setReviewObjectionModalOpen(false)}>
            انصراف
          </ActionButton>
          <ActionButton
            variant="primary"
            onClick={() => reviewObjectionMutation.mutate()}
            isLoading={reviewObjectionMutation.isPending}
            disabled={!objectionReviewNote.trim()}
          >
            ثبت نتیجه بررسی
          </ActionButton>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
