import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { api } from '@/lib/api';
import { formatPersianDate } from '@/lib/utils';
import { RoleLabelsPersian } from '@nit-help/shared';
import { LoadingSpinner, EmptyState } from '@/components/ui/empty-state';
import { ShieldAlert, Search, ChevronDown, ChevronRight, ChevronLeft, RefreshCw, X, Copy, Check, AlertCircle } from 'lucide-react';

// Same design tokens as the management pages. No separate CSS needed.
const PANEL = 'min-w-0 rounded-[14px] border border-border bg-card shadow-[0_3px_15px_rgba(23,59,99,0.035)]';
const HEADING = 'font-extrabold text-[#142B49] dark:text-[#EDF4FC]';
const LABEL = 'block text-[12px] font-semibold leading-6 text-[#40536D] dark:text-[#C3D0E0]';
const FIELD = 'block h-[42px] w-full min-w-0 rounded-[8px] border border-[#D5DFEA] bg-card px-3 text-foreground placeholder:text-[#8493A5] outline-none transition-colors hover:border-[#A9BED4] focus:border-[#4388D6] focus:ring-[3px] focus:ring-[#4388D6]/10 dark:border-[#35465C] dark:hover:border-[#587697] dark:focus:border-[#79A9DD] dark:placeholder:text-[#9AAABE]';
const FIELD_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '13px', fontWeight: 400, lineHeight: '20px' };
const BUTTON_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '12px', fontWeight: 600, lineHeight: '20px' };
const BUTTON = 'inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[8px] border border-border bg-card px-3 text-[#40536D] transition-colors hover:border-[#A9BED4] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#C3D0E0]';
const TH = 'whitespace-nowrap px-4 py-3.5 text-right text-[11px] font-bold text-[#52657D] dark:text-[#B9C9DB]';
const TD = 'border-b border-dashed border-border px-4 py-4 align-middle';
const PAGE_SIZE = 15;
const numbers = new Intl.NumberFormat('fa-IR');
const formatCount = (n: number) => numbers.format(n);

type AuditLog = {
  id: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
};
type Option = { value: string; label: string };
const asText = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';

function parseLogs(payload: unknown): AuditLog[] {
  let value = payload;
  for (let depth = 0; depth < 5; depth += 1) {
    if (Array.isArray(value)) {
      return value.map((item: unknown) => {
        if (!item || typeof item !== 'object') throw new Error('ساختار اطلاعات رویدادها معتبر نیست.');
        const row = item as Record<string, unknown>;
        const id = asText(row.id);
        if (!id) throw new Error('شناسه رویداد در پاسخ سرور وجود ندارد.');
        return {
          id, actorName: asText(row.actorName), actorEmail: asText(row.actorEmail),
          actorRole: asText(row.actorRole), action: asText(row.action),
          entityType: asText(row.entityType), entityId: asText(row.entityId), createdAt: asText(row.createdAt),
        };
      });
    }
    if (!value || typeof value !== 'object') break;
    const envelope = value as Record<string, unknown>;
    value = envelope.data ?? envelope.items ?? envelope.logs ?? envelope.results;
  }
  throw new Error('ساختار فهرست رویدادها معتبر نیست.');
}
function roleLabel(role: string) {
  return RoleLabelsPersian[role as keyof typeof RoleLabelsPersian] || role || '—';
}
function normalizeSearch(value: string) {
  return value.toLocaleLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632))).replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim();
}
function uniqueValues(logs: AuditLog[], key: 'actorRole' | 'action' | 'entityType') {
  return [...new Set(logs.map(log => log[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fa'));
}
function displayDate(value: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return formatPersianDate(value);
}
function SelectField({ options, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: Option[] }) {
  return <div className="relative min-w-0">
    <select {...props} className={`${FIELD} appearance-none cursor-pointer pe-9`} style={{ ...FIELD_TEXT, paddingInlineEnd: 36 }}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.7} />
  </div>;
}

export const AuditLogsPage: React.FC = () => {
  const reduced = useReducedMotion();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [action, setAction] = useState('');
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);
  const [copyState, setCopyState] = useState<{ id: string; ok: boolean } | null>(null);

  const query = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: async () => {
      const res = await api.get('/audit?limit=100');
      return parseLogs(res.data);
    },
  });
  const logs = useMemo(() => query.data ?? [], [query.data]);
  const roles = useMemo(() => uniqueValues(logs, 'actorRole'), [logs]);
  const actions = useMemo(() => uniqueValues(logs, 'action'), [logs]);
  const entities = useMemo(() => uniqueValues(logs, 'entityType'), [logs]);
  // Counts describe the fetched batch, not the entire audit history.
  const filtered = useMemo(() => {
    const term = normalizeSearch(search);
    return logs.filter(log => (!role || log.actorRole === role) && (!action || log.action === action) && (!entity || log.entityType === entity) && (!term || [log.actorName, log.actorEmail, log.actorRole, roleLabel(log.actorRole), log.action, log.entityType, log.entityId, log.id].some(value => normalizeSearch(value).includes(term))));
  }, [logs, search, role, action, entity]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);
  const hasFilters = Boolean(search || role || action || entity);
  const reset = () => { setSearch(''); setRole(''); setAction(''); setEntity(''); setPage(1); };
  const copyId = async (log: AuditLog) => {
    try { await navigator.clipboard.writeText(log.entityId); setCopyState({ id: log.id, ok: true }); }
    catch { setCopyState({ id: log.id, ok: false }); }
  };
  const enter = (delay = 0) => ({ initial: reduced ? false as const : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: reduced ? 0 : 0.28, delay: reduced ? 0 : delay } });

  return (
    <div dir="rtl" className="min-w-0 space-y-5 pb-5 sm:space-y-6">
      <motion.header {...enter()} className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#173B63] text-white dark:bg-[#245488]"><ShieldAlert className="h-5 w-5" strokeWidth={1.8} /></div>
          <div className="min-w-0"><h1 className={`${HEADING} text-lg leading-8 sm:text-xl`}>لاگ‌های نظارتی و رویدادهای امنیتی</h1><p className="mt-0.5 text-xs leading-6 text-muted-foreground">بررسی عملیات مدیریتی، تغییرات سامانه و سوابق حسابرسی</p></div>
        </div>
        <button type="button" className={`${BUTTON} h-[42px]`} style={BUTTON_TEXT} disabled={query.isFetching} onClick={() => { void query.refetch(); }}><RefreshCw className={`h-4 w-4 ${query.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />به‌روزرسانی</button>
      </motion.header>

      <motion.section {...enter(0.04)} aria-label="خلاصه رویدادهای دریافتی" className={`${PANEL} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className={`${HEADING} text-sm`}>خلاصه رویدادهای دریافتی</h2><span className="text-[11px] text-muted-foreground">حداکثر {formatCount(100)} رویداد از API</span></div>
        <div className="mt-4 grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-x-reverse sm:divide-y-0">
          {[{ label: 'رویدادها', count: logs.length }, { label: 'انواع عملیات', count: actions.length }, { label: 'انواع موجودیت', count: entities.length }].map(metric => <div key={metric.label} className="px-2 py-3 sm:px-5 sm:py-1"><p className="text-xs font-medium text-muted-foreground">{metric.label}</p><p className={`${HEADING} mt-2 text-[28px] leading-none tabular-nums`}>{query.data === undefined ? '—' : formatCount(metric.count)}</p></div>)}
        </div>
      </motion.section>

      <motion.section {...enter(0.08)} className={`${PANEL} p-4 sm:p-5`} aria-label="فیلتر رویدادها">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className={`${HEADING} text-sm`}>جستجو و فیلتر رویدادها</h2>{hasFilters && <button type="button" onClick={reset} className="inline-flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-[#245EA8] hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary dark:text-[#B2D3F8]" style={BUTTON_TEXT}><X className="h-3.5 w-3.5" />پاک کردن فیلترها</button>}</div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]">
          <div className="min-w-0 space-y-1.5"><label htmlFor="audit-search" className={LABEL}>جستجو</label><div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8493A5]" /><input id="audit-search" type="search" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="نام، ایمیل، عملیات یا شناسه..." className={FIELD} style={{ ...FIELD_TEXT, paddingInlineStart: 36 }} /></div></div>
          <div className="min-w-0 space-y-1.5"><label htmlFor="audit-role" className={LABEL}>نقش سازمانی</label><SelectField id="audit-role" value={role} onChange={e => { setRole(e.target.value); setPage(1); }} options={[{ value: '', label: 'همه نقش‌ها' }, ...roles.map(value => ({ value, label: roleLabel(value) }))]} /></div>
          <div className="min-w-0 space-y-1.5"><label htmlFor="audit-action" className={LABEL}>عملیات</label><SelectField id="audit-action" value={action} onChange={e => { setAction(e.target.value); setPage(1); }} options={[{ value: '', label: 'همه عملیات‌ها' }, ...actions.map(value => ({ value, label: value }))]} /></div>
          <div className="min-w-0 space-y-1.5"><label htmlFor="audit-entity" className={LABEL}>نوع موجودیت</label><SelectField id="audit-entity" value={entity} onChange={e => { setEntity(e.target.value); setPage(1); }} options={[{ value: '', label: 'همه موجودیت‌ها' }, ...entities.map(value => ({ value, label: value }))]} /></div>
        </div>
      </motion.section>

      <motion.section {...enter(0.12)} className={`${PANEL} overflow-hidden`} aria-label="فهرست لاگ‌های نظارتی">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><h2 className={`${HEADING} text-sm`}>تاریخچه رویدادها</h2><p className="mt-1 text-[11px] leading-5 text-muted-foreground">عملیات ثبت‌شده، به همراه اطلاعات کاربر و موجودیت مرتبط</p></div>{query.data !== undefined && <span aria-live="polite" className="rounded-[6px] border border-[#D5E2F0] bg-[#EDF4FD] px-2.5 py-1 text-[11px] font-semibold text-[#24548A] dark:border-[#345675] dark:bg-[#1D3551] dark:text-[#B2D3F8]">{formatCount(filtered.length)} از {formatCount(logs.length)} رویداد</span>}</div>
        {query.isError && <div role="alert" className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-destructive/20 bg-destructive/5 p-3 text-xs leading-6 text-destructive"><span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{query.data ? 'به‌روزرسانی ناموفق بود؛ اطلاعات قبلی نمایش داده می‌شود.' : 'دریافت رویدادهای نظارتی ناموفق بود.'}</span><button type="button" className={BUTTON} style={BUTTON_TEXT} onClick={() => { void query.refetch(); }} disabled={query.isFetching}>تلاش مجدد</button></div>}
        {query.isLoading ? <div className="flex min-h-[220px] items-center justify-center border-t border-border"><LoadingSpinner /></div> : query.isError && !query.data ? null : filtered.length === 0 ? <div className="border-t border-border p-8"><EmptyState icon={ShieldAlert} title={hasFilters ? 'رویداد منطبق یافت نشد' : 'هیچ رویدادی ثبت نشده است'} description={hasFilters ? 'عبارت جستجو یا فیلترها را تغییر دهید.' : 'در پاسخ فعلی سرور رویدادی برای نمایش وجود ندارد.'} />{hasFilters && <div className="mt-3 flex justify-center"><button type="button" className={BUTTON} style={BUTTON_TEXT} onClick={reset}>نمایش همه رویدادها</button></div>}</div> : <>
          <div className="overflow-x-auto border-y border-border">
            <table className="w-full min-w-[980px] border-collapse text-right text-xs">
              <thead className="bg-[#EEF3F9] dark:bg-[#1A2B41]"><tr>{['کاربر اقدام‌کننده', 'نقش سازمانی', 'عملیات', 'نوع موجودیت', 'شناسه موجودیت', 'زمان رویداد'].map(label => <th key={label} scope="col" className={TH}>{label}</th>)}</tr></thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {visible.map(log => <tr key={log.id} className="transition-colors hover:bg-[#F3F7FD] dark:hover:bg-[#1A2C44]">
                  <td className={TD}><div className="min-w-[155px]"><div className={`${HEADING} break-words text-[13px] leading-6`}>{log.actorName || '—'}</div>{log.actorEmail && <div dir="ltr" className="mt-0.5 max-w-[230px] break-all text-right text-[11px] leading-5 text-muted-foreground">{log.actorEmail}</div>}</div></td>
                  <td className={TD}><span className="inline-flex rounded-[6px] border border-[#D5E2F0] bg-[#EDF4FD] px-2.5 py-1 text-[11px] font-semibold text-[#24548A] dark:border-[#345675] dark:bg-[#1D3551] dark:text-[#B2D3F8]">{roleLabel(log.actorRole)}</span></td>
                  <td className={TD}><bdi className="inline-block max-w-[210px] break-all rounded-[5px] bg-muted px-2 py-1 text-[11px] font-semibold leading-5 text-foreground">{log.action || '—'}</bdi></td>
                  <td className={`${TD} text-muted-foreground`}><bdi className="break-all">{log.entityType || '—'}</bdi></td>
                  <td className={TD}>{log.entityId ? <div className="flex min-w-[150px] items-center gap-1.5"><bdi title={log.entityId} className="max-w-[155px] select-all break-all text-[11px] leading-5 text-muted-foreground">{log.entityId}</bdi><button type="button" onClick={() => { void copyId(log); }} title="کپی شناسه موجودیت" aria-label={`کپی شناسه ${log.entityId}`} className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[#52749A] hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary dark:text-[#B2D3F8]">{copyState?.id === log.id && copyState.ok ? <Check className="h-4 w-4" /> : <Copy className="h-3.5 w-3.5" />}</button><span aria-live="polite" className="sr-only">{copyState?.id === log.id ? copyState.ok ? 'شناسه کپی شد' : 'کپی ناموفق؛ شناسه را دستی انتخاب کنید' : ''}</span>{copyState?.id === log.id && !copyState.ok && <span className="text-[10px] text-muted-foreground">کپی دستی</span>}</div> : '—'}</td>
                  <td className={`${TD} whitespace-nowrap text-[12px] text-muted-foreground`}><time dateTime={log.createdAt || undefined}>{displayDate(log.createdAt)}</time></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><p className="text-[11px] leading-6 text-muted-foreground">نمایش {formatCount(start + 1)} تا {formatCount(start + visible.length)} از {formatCount(filtered.length)} رویداد دریافتی</p><div className="flex items-center gap-2"><button type="button" className={BUTTON} style={BUTTON_TEXT} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronRight className="h-4 w-4" />قبلی</button><span className="px-1 text-xs tabular-nums text-muted-foreground">{formatCount(currentPage)} / {formatCount(pageCount)}</span><button type="button" className={BUTTON} style={BUTTON_TEXT} disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>بعدی<ChevronLeft className="h-4 w-4" /></button></div></div>
        </>}
      </motion.section>
    </div>
  );
};
