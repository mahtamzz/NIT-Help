import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Bell, ChevronLeft, ChevronRight, RefreshCw, Search, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatPersianDate } from '@/lib/utils';

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  ticketId?: string | null;
};
type NotificationFilter = 'ALL' | 'TICKET' | 'OTHER';

const PANEL = 'min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-[0_2px_8px_rgba(25,59,90,0.035),0_12px_30px_rgba(25,59,90,0.025)]';
const ACTION = 'inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#D5DFEA] bg-card px-3.5 text-[#40536D] transition-colors hover:border-[#A9BED4] hover:bg-[#F0F5FB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-45 dark:border-border dark:text-[#C3D0E0] dark:hover:bg-[#20344E]';
const BUTTON_TEXT: React.CSSProperties = { fontSize: 12, fontWeight: 600, fontFamily: 'inherit' };
const PAGE_SIZE = 12;
const numberFormat = new Intl.NumberFormat('fa-IR');
const dayFormat = new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });

function normalizeNotifications(payload: unknown): NotificationItem[] {
  let value = payload;
  for (let depth = 0; depth < 5; depth += 1) {
    if (Array.isArray(value)) {
      if (!value.every((item: unknown) => {
        if (!item || typeof item !== 'object') return false;
        const row = item as Record<string, unknown>;
        return typeof row.id === 'string' && typeof row.title === 'string' && typeof row.message === 'string' && typeof row.createdAt === 'string' && (row.ticketId == null || typeof row.ticketId === 'string');
      })) throw new Error('ساختار اطلاعات اعلان‌ها معتبر نیست.');
      return value as NotificationItem[];
    }
    if (!value || typeof value !== 'object') break;
    const envelope = value as Record<string, unknown>;
    value = envelope.data ?? envelope.items ?? envelope.notifications ?? envelope.results;
  }
  throw new Error('ساختار پاسخ اعلان‌ها معتبر نیست.');
}

function normalizeSearch(value: string) {
  return value.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[\s\u200c]+/g, ' ').trim();
}

function filterNotifications(items: NotificationItem[], search: string, filter: NotificationFilter) {
  const term = normalizeSearch(search);
  return items.filter((item) => {
    if (filter === 'TICKET' && !item.ticketId) return false;
    if (filter === 'OTHER' && item.ticketId) return false;
    return !term || normalizeSearch(`${item.title} ${item.message}`).includes(term);
  });
}

function dateKey(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'unknown';
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function dayLabel(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'تاریخ نامشخص';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const key = dateKey(value);
  const label = dayFormat.format(date);
  if (key === dateKey(today.toISOString())) return `امروز، ${label}`;
  if (key === dateKey(yesterday.toISOString())) return `دیروز، ${label}`;
  return label;
}

function groupByDay(items: NotificationItem[]) {
  const groups = new Map<string, { key: string; label: string; items: NotificationItem[] }>();
  for (const item of items) {
    const key = dateKey(item.createdAt);
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { key, label: dayLabel(item.createdAt), items: [item] });
  }
  return Array.from(groups.values());
}

function timestamp(value: string) {
  return Number.isFinite(new Date(value).getTime()) ? formatPersianDate(value) : 'زمان نامشخص';
}

const FILTERS: { value: NotificationFilter; label: string }[] = [
  { value: 'ALL', label: 'همه اعلان‌ها' },
  { value: 'TICKET', label: 'مرتبط با تیکت' },
  { value: 'OTHER', label: 'سایر اعلان‌ها' },
];

export const NotificationsPage: React.FC = () => {
  const reduceMotion = useReducedMotion();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<NotificationFilter>('ALL');
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['notifications-page'],
    queryFn: async () => {
      const res = await api.get('/notifications?limit=50');
      return normalizeNotifications(res.data);
    },
  });

  const notifications = useMemo(() => [...(data ?? [])].sort((a, b) => {
    const aTime = new Date(a.createdAt).getTime();
    const bTime = new Date(b.createdAt).getTime();
    return (Number.isFinite(bTime) ? bTime : -Infinity) - (Number.isFinite(aTime) ? aTime : -Infinity);
  }), [data]);
  const ticketCount = notifications.filter((item) => Boolean(item.ticketId)).length;
  const counts: Record<NotificationFilter, number> = { ALL: notifications.length, TICKET: ticketCount, OTHER: notifications.length - ticketCount };
  const filtered = useMemo(() => filterNotifications(notifications, search, filter), [notifications, search, filter]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const groups = groupByDay(filtered.slice(start, start + PAGE_SIZE));
  const hasFilters = Boolean(search.trim()) || filter !== 'ALL';
  const clearFilters = () => { setSearch(''); setFilter('ALL'); setPage(1); };
  const entrance = (delay = 0) => ({
    initial: reduceMotion ? false as const : { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduceMotion ? 0 : 0.3, delay: reduceMotion ? 0 : delay },
  });

  return (
    <div dir="rtl" className="mx-auto w-full max-w-5xl min-w-0 space-y-5 pb-6 sm:space-y-6">
      <motion.header {...entrance()} className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#173B63] text-white shadow-[0_5px_12px_rgba(23,59,99,0.16)] dark:bg-[#245488]">
            <Bell className="h-5 w-5" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold leading-8 text-[#142B49] dark:text-[#EDF4FC] sm:text-xl">مرکز اعلان‌ها</h1>
            <p className="mt-0.5 text-xs leading-6 text-muted-foreground">اطلاع‌رسانی وضعیت درخواست‌ها، پاسخ‌ها و رویدادهای مربوط به شما</p>
          </div>
        </div>
        <button type="button" className={ACTION} style={BUTTON_TEXT} disabled={isFetching} onClick={() => { void refetch(); }}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />
          به‌روزرسانی
        </button>
      </motion.header>

      <motion.section {...entrance(0.05)} className={PANEL} aria-label="جستجو و فیلتر اعلان‌ها">
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#142B49] dark:text-[#EDF4FC]">اعلان‌های دریافتی</h2>
            <span className="text-[11px] leading-5 text-muted-foreground">حداکثر ۵۰ اعلان دریافتی از سامانه</span>
          </div>
          <div className="relative w-full sm:max-w-md">
            <label htmlFor="notification-search" className="sr-only">جستجو در اعلان‌ها</label>
            <Search aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8493A5]" />
            <input id="notification-search" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="جستجو در عنوان یا متن اعلان..." style={{ fontFamily: 'inherit', fontSize: 13, fontWeight: 400 }} className="block h-[42px] w-full min-w-0 appearance-none rounded-lg border border-[#D5DFEA] bg-card pe-10 ps-10 text-right text-foreground outline-none transition-colors placeholder:text-[#8493A5] hover:border-[#A9BED4] focus:border-[#4388D6] focus:ring-[3px] focus:ring-[#4388D6]/10 dark:border-border [&::-webkit-search-cancel-button]:appearance-none" />
            {search && <button type="button" aria-label="پاک کردن جستجو" onClick={() => { setSearch(''); setPage(1); }} className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"><X className="h-3.5 w-3.5" /></button>}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="نوع اعلان">
            {FILTERS.map((item) => (
              <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => { setFilter(item.value); setPage(1); }} style={BUTTON_TEXT} className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] ${filter === item.value ? 'border-[#B8D0EA] bg-[#EAF2FC] text-[#24548A] dark:border-[#42658A] dark:bg-[#203B5B] dark:text-[#B2D3F8]' : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                {item.label}<span className="tabular-nums text-[11px] opacity-80">{data ? numberFormat.format(counts[item.value]) : '—'}</span>
              </button>
            ))}
            {hasFilters && <button type="button" onClick={clearFilters} style={BUTTON_TEXT} className="ms-auto cursor-pointer rounded-md px-2 py-2 text-[#24548A] hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary dark:text-[#B2D3F8]">پاک کردن فیلترها</button>}
          </div>
        </div>
      </motion.section>

      <motion.section {...entrance(0.1)} className={PANEL} aria-label="فهرست اعلان‌ها" aria-busy={isLoading || isFetching}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
          <h2 className="text-sm font-bold text-[#142B49] dark:text-[#EDF4FC]">تاریخچه اعلان‌ها</h2>
          {data && <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">{numberFormat.format(filtered.length)} اعلان</span>}
        </div>
        {isError && data && <div role="alert" className="border-b border-border bg-muted/40 px-5 py-3 text-xs leading-6 text-muted-foreground">به‌روزرسانی ناموفق بود. اطلاعات قبلی نمایش داده می‌شود.</div>}
        {isLoading ? (
          <div role="status" aria-label="در حال دریافت اعلان‌ها" className="divide-y divide-border">
            {[0, 1, 2, 3].map((item) => <div key={item} className="space-y-3 px-5 py-6 motion-safe:animate-pulse"><div className="h-3.5 w-2/5 rounded bg-muted"/><div className="h-3 w-3/4 rounded bg-muted"/><div className="h-2.5 w-1/5 rounded bg-muted"/></div>)}
          </div>
        ) : isError && !data ? (
          <div role="alert" className="flex min-h-[240px] flex-col items-center justify-center gap-3 px-5 py-10 text-center">
            <p className="text-sm font-bold text-foreground">دریافت اعلان‌ها ناموفق بود</p>
            <p className="text-xs leading-6 text-muted-foreground">لطفاً دوباره تلاش کنید.</p>
            <button type="button" className={ACTION} style={BUTTON_TEXT} onClick={() => { void refetch(); }} disabled={isFetching}><RefreshCw className="h-3.5 w-3.5"/>تلاش مجدد</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex min-h-[250px] flex-col items-center justify-center gap-3 px-5 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EDF3FA] text-[#52749A] dark:bg-[#20344E] dark:text-[#B1C9E2]"><Bell className="h-5 w-5" strokeWidth={1.6}/></div>
            <h3 className="text-sm font-bold text-foreground">{hasFilters ? 'اعلانی با این مشخصات یافت نشد' : 'هنوز اعلانی دریافت نکرده‌اید'}</h3>
            <p className="max-w-sm text-xs leading-6 text-muted-foreground">{hasFilters ? 'عبارت جستجو یا فیلترهای انتخابی را تغییر دهید.' : 'پاسخ‌ها و رویدادهای مربوط به درخواست‌های شما در این بخش نمایش داده می‌شوند.'}</p>
            {hasFilters && <button type="button" className={ACTION} style={BUTTON_TEXT} onClick={clearFilters}>نمایش همه اعلان‌ها</button>}
          </div>
        ) : (
          <div>
            {groups.map((group) => (
              <section key={group.key}>
                <h3 className="border-y border-border bg-[#F4F7FB] px-4 py-2.5 text-[11px] font-semibold leading-5 text-[#52657D] first:border-t-0 dark:bg-[#1A2B41] dark:text-[#B9C9DB] sm:px-5">{group.label}</h3>
                <ul className="divide-y divide-dashed divide-border">
                  {group.items.map((item) => (
                    <li key={item.id} className="flex flex-col gap-3 px-4 py-5 transition-colors hover:bg-[#F8FAFD] dark:hover:bg-[#18283D] sm:flex-row sm:items-center sm:justify-between sm:px-5">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#709BC8] dark:bg-[#85B5EA]" />
                        <div className="min-w-0 space-y-2">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h4 className="break-words text-sm font-bold leading-6 text-[#142B49] dark:text-[#EDF4FC]">{item.title}</h4>
                            <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{item.ticketId ? 'مرتبط با تیکت' : 'اعلان عمومی'}</span>
                          </div>
                          <p className="whitespace-pre-wrap break-words text-[13px] leading-7 text-[#52657D] dark:text-[#B9C9DB]">{item.message}</p>
                          <time dateTime={Number.isFinite(new Date(item.createdAt).getTime()) ? item.createdAt : undefined} className="block text-[11px] leading-5 text-muted-foreground">{timestamp(item.createdAt)}</time>
                        </div>
                      </div>
                      {item.ticketId && <Link to={`/tickets/${item.ticketId}`} className={`${ACTION} self-end whitespace-nowrap no-underline sm:self-center`} style={BUTTON_TEXT}>مشاهده تیکت<ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.8}/></Link>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {filtered.length > 0 && !isLoading && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-4 sm:px-5">
            <p className="text-xs leading-6 text-muted-foreground">نمایش {numberFormat.format(start + 1)} تا {numberFormat.format(Math.min(start + PAGE_SIZE, filtered.length))} از {numberFormat.format(filtered.length)} اعلان</p>
            {totalPages > 1 && <nav aria-label="صفحه‌بندی اعلان‌ها" className="flex items-center gap-2">
              <button type="button" className={ACTION} style={BUTTON_TEXT} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronRight className="h-4 w-4"/>قبلی</button>
              <span className="whitespace-nowrap px-1 text-xs tabular-nums text-muted-foreground">{numberFormat.format(currentPage)} از {numberFormat.format(totalPages)}</span>
              <button type="button" className={ACTION} style={BUTTON_TEXT} disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>بعدی<ChevronLeft className="h-4 w-4"/></button>
            </nav>}
          </div>
        )}
      </motion.section>
    </div>
  );
};
