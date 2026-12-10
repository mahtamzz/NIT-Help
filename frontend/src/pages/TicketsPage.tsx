import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext';
import { api } from '@/lib/api';
import { toPersianDigits, formatPersianDate } from '@/lib/utils';
import {
  UserRole, TicketStatus, TicketPriority,
  TicketStatusLabelsPersian, TicketPriorityLabelsPersian,
} from '@nit-help/shared';
import { LoadingSpinner } from '@/components/ui/empty-state';
import {
  Search, Filter, Plus, RotateCcw, ChevronRight, ChevronLeft, ChevronDown,
  ArrowUpDown, ArrowUp, ArrowDown, ArrowLeft, Ticket, Copy, Check,
  X, AlertCircle, RefreshCw,
} from 'lucide-react';

// Same design tokens as DashboardPage.
const STATUS_STYLES: Record<string, string> = {
  NEW:
    'border-[#BBD5F1] bg-[#EAF3FF] text-[#194D8A] dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200',

  ASSIGNED:
    'border-[#BBDDF2] bg-[#E9F6FF] text-[#175781] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200',

  IN_PROGRESS:
    'border-[#C6D4EE] bg-[#EDF2FC] text-[#294B8B] dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-200',

  WAITING_FOR_REQUESTER:
    'border-[#EAD6A9] bg-[#FFF6DF] text-[#885B15] dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',

  RESOLVED:
    'border-[#B7DDCD] bg-[#E5F5EC] text-[#196448] dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',

  CLOSED:
    'border-[#D4DDE8] bg-[#EEF2F6] text-[#46566B] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
};

const PRIORITY_STYLES: Record<string, string> = {
  LOW:
    'border-[#D7DFE8] bg-[#F0F3F7] text-[#475569] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',

  NORMAL:
    'border-[#BDD7F3] bg-[#E8F2FF] text-[#20548E] dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200',

  HIGH:
    'border-[#EBD2A7] bg-[#FFF1D8] text-[#946019] dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',

  URGENT:
    'border-[#E8C0D0] bg-[#FCE9F0] text-[#963D5C] dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200',
};

const PANEL =
  'dashboard-card dashboard-enter relative min-w-0 overflow-hidden rounded-[12px] border border-border bg-card';
const BUTTON_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '12px', fontWeight: 600, lineHeight: '20px' };
const PRIMARY =
  'inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[8px] bg-[#173B63] px-4 text-white transition-colors hover:bg-[#245488] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] dark:bg-[#245488] dark:hover:bg-[#31679D] motion-reduce:transition-none';
const REFRESH =
  'inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[8px] border border-border bg-card px-4 text-[#40536D] transition-colors hover:border-[#A9BED4] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#C3D0E0] motion-reduce:transition-none';
const SECONDARY =
  'inline-flex min-h-9 items-center justify-center gap-2 whitespace-nowrap rounded-[8px] border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';
const FIELD =
  'h-11 w-full min-w-0 rounded-[8px] border border-input bg-card text-[13px]! font-normal! text-foreground outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:border-primary/30 focus:border-primary focus:ring-2 focus:ring-primary/10 motion-reduce:transition-none';
const FILTER_LABEL = 'flex min-w-0 flex-col gap-2';
const FILTER_CAPTION = 'block ps-1 text-[11px] font-medium leading-5 text-muted-foreground';
const TH =
  'border-e border-dashed border-border px-3 py-3 text-right text-xs font-bold text-foreground last:border-e-0';
const TD =
  'border-e border-dashed border-border px-3 py-3 align-middle last:border-e-0';
const BADGE =
  'inline-flex max-w-full items-center justify-center rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold leading-5 text-center';

// Copy feedback is local to each row, so it cannot change column order.
function TrackingNumber({ number, id }: { number: string; id: string }) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    setCopyStatus('idle');
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [number]);

  const handleCopy = async () => {
    if (timer.current !== null) clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(number);
      setCopyStatus('success');
    } catch {
      setCopyStatus('error');
    }
    timer.current = setTimeout(() => setCopyStatus('idle'), 2500);
  };

  return (
    <div className="min-w-0">
      <div dir="ltr" className="flex items-center justify-end gap-1.5">
        <Link
          to={`/tickets/${id}`}
          className="select-all whitespace-nowrap font-mono text-[11px] font-semibold text-[#245488] hover:underline dark:text-[#A9CDF5]"
        >
          {number}
        </Link>
        <button
          type="button"
          onClick={() => void handleCopy()}
          title={copyStatus === 'success' ? 'کپی شد' : 'کپی شماره پیگیری'}
          aria-label={`کپی شماره پیگیری ${number}`}
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground hover:bg-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
        >
          {copyStatus === 'success' ? (
            <Check className="h-3.5 w-3.5 text-success" />
          ) : copyStatus === 'error' ? (
            <X className="h-3.5 w-3.5 text-destructive" />
          ) : (
            <Copy className="h-3.5 w-3.5" strokeWidth={1.7} />
          )}
        </button>
      </div>
      <span role="status" className="sr-only">
        {copyStatus === 'success' ? 'شماره پیگیری کپی شد' : copyStatus === 'error' ? 'کپی ناموفق بود. شماره را دستی کپی کنید.' : ''}
      </span>
      {copyStatus === 'error' && <p className="text-[10px] text-destructive">شماره را دستی کپی کنید</p>}
    </div>
  );
}

export const TicketsPage: React.FC = () => {
  const { user, hasRole } = useAuth();
  const isStaff = hasRole(UserRole.SPECIALIST, UserRole.MANAGER, UserRole.ADMIN);
  const isSpecialist = user?.role === UserRole.SPECIALIST;

  // Filter and pagination state
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string>('');
  const [priority, setPriority] = useState<string>('');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [inboxMode, setInboxMode] = useState<'all' | 'unassigned' | 'mine'>('all');
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Fetch departments for filter dropdown
  const { data: departments } = useQuery({
    queryKey: ['filter-departments'],
    queryFn: async () => {
      const res = await api.get('/departments');
      return res.data;
    },
  });

  // Fetch tickets query
  const { data: ticketsData, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['tickets-list', page, search, status, priority, departmentId, inboxMode, sortBy, sortOrder],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('limit', '15');
      if (search) params.append('search', search);
      if (status) params.append('status', status);
      if (priority) params.append('priority', priority);
      if (departmentId) params.append('departmentId', departmentId);
      if (isSpecialist && inboxMode !== 'all') params.append('inboxMode', inboxMode);
      params.append('sortBy', sortBy);
      params.append('sortOrder', sortOrder);

      const res = await api.get(`/tickets?${params.toString()}`);
      return res.data;
    },
  });

  const tickets = Array.isArray(ticketsData?.data) ? ticketsData.data : [];
  const total = ticketsData?.total || 0;
  const totalPages = ticketsData?.totalPages || 1;

  const handleResetFilters = () => {
    setSearch('');
    setStatus('');
    setPriority('');
    setDepartmentId('');
    setPage(1);
    setSortBy('createdAt');
    setSortOrder('desc');
  };

  const handleSort = (field: string) => {
    setPage(1);
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  };

  const hasFilters = Boolean(search || status || priority || departmentId);
  const activeFilters = [search, status, priority, departmentId].filter(Boolean).length;

  const sortIcon = (field: string) => {
    if (sortBy !== field) return <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />;
    return sortOrder === 'asc'
      ? <ArrowUp className="h-3.5 w-3.5 text-primary" />
      : <ArrowDown className="h-3.5 w-3.5 text-primary" />;
  };

  return (
    <div dir="rtl" className="dashboard-page relative isolate space-y-6 pb-5">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-16 -top-16 h-56 w-56 rounded-full bg-[#963D5C]/[0.07] blur-[70px]" />
      </div>

      {/* Page header */}
      <header className="dashboard-enter flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#173B63] text-white shadow-[0_6px_15px_rgba(23,59,99,0.18)]">
            <Ticket className="h-5 w-5" strokeWidth={1.9} />
            <span aria-hidden="true" className="absolute -bottom-1 -left-1 h-3 w-3 rounded-full border-2 border-card bg-[#963D5C]" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-foreground">
              {isStaff ? 'کارتابل تیکت‌ها' : 'تیکت‌های من'}
            </h1>
            <p className="mt-1 text-[11px] font-medium text-muted-foreground">
              {isStaff ? 'مدیریت و پیگیری درخواست‌ها' : 'سوابق و وضعیت درخواست‌های شما'}
            </p>
          </div>
        </div>
        <Link to="/tickets/new" className={PRIMARY} style={BUTTON_TEXT}>
          <Plus className="h-4 w-4" strokeWidth={2} />
          ثبت تیکت جدید
        </Link>
      </header>

      {/* Search and filters */}
      <section className={`${PANEL} dashboard-delay-1`} aria-label="فیلترهای کارتابل">
        <div aria-hidden="true" className="absolute right-6 top-0 h-[3px] w-12 rounded-b-full bg-gradient-to-l from-[#963D5C]/80 to-[#D6A0B4]/40" />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">
              <Filter className="h-4 w-4" strokeWidth={1.9} />
            </div>
            <h2 className="text-sm font-extrabold text-foreground">جست‌وجو و فیلترها</h2>
            {hasFilters && <span className="text-[11px] text-muted-foreground">{toPersianDigits(activeFilters)} فعال</span>}
          </div>
          <button type="button" className={`${SECONDARY} text-[12px]! font-medium! px-3.5`} onClick={handleResetFilters}>
            <RotateCcw className="h-3.5 w-3.5" />
            بازنشانی فیلترها
          </button>
        </div>
        <div className={`grid grid-cols-1 gap-x-4 gap-y-4 px-5 py-5 sm:grid-cols-2 ${isStaff ? 'xl:grid-cols-[1.4fr_1fr_1fr_1fr]' : 'xl:grid-cols-[1.4fr_1fr_1fr]'}`}>
          <label className={FILTER_LABEL}>
            <span className={FILTER_CAPTION}>جست‌وجو</span>
            <div className="relative">
              <Search aria-hidden="true" strokeWidth={1.7} className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                placeholder="شماره پیگیری یا موضوع..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className={`${FIELD} ps-11 pe-4`}
              />
            </div>
          </label>
          <label className={FILTER_LABEL}>
            <span className={FILTER_CAPTION}>وضعیت</span>
            <div className="relative min-w-0">
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={`${FIELD} appearance-none ps-4 pe-10`}>
                <option value="">همه وضعیت‌ها</option>
                {Object.values(TicketStatus).map((s) => <option key={s} value={s}>{TicketStatusLabelsPersian[s]}</option>)}
              </select>
              <ChevronDown aria-hidden="true" strokeWidth={1.7} className="pointer-events-none absolute end-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          </label>
          <label className={FILTER_LABEL}>
            <span className={FILTER_CAPTION}>اولویت</span>
            <div className="relative min-w-0">
              <select value={priority} onChange={(e) => { setPriority(e.target.value); setPage(1); }} className={`${FIELD} appearance-none ps-4 pe-10`}>
                <option value="">همه اولویت‌ها</option>
                {Object.values(TicketPriority).map((p) => <option key={p} value={p}>{TicketPriorityLabelsPersian[p]}</option>)}
              </select>
              <ChevronDown aria-hidden="true" strokeWidth={1.7} className="pointer-events-none absolute end-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          </label>
          {isStaff && (
            <label className={FILTER_LABEL}>
              <span className={FILTER_CAPTION}>دپارتمان</span>
              <div className="relative min-w-0">
                <select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setPage(1); }} className={`${FIELD} appearance-none ps-4 pe-10`}>
                  <option value="">همه دپارتمان‌ها</option>
                  {(departments || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <ChevronDown aria-hidden="true" strokeWidth={1.7} className="pointer-events-none absolute end-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              </div>
            </label>
          )}
        </div>
      </section>

      {/* Tickets table */}
      <section className={`${PANEL} dashboard-delay-2`} aria-label="فهرست تیکت‌ها">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">
              <Ticket className="h-5 w-5" strokeWidth={1.9} />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foreground">فهرست تیکت‌ها</h2>
              <p className="mt-1 text-[11px] text-muted-foreground" aria-live="polite">
                {isLoading ? 'در حال دریافت اطلاعات...' : isError && !ticketsData ? 'اطلاعات در دسترس نیست' : `${toPersianDigits(total)} تیکت${hasFilters ? ' مطابق فیلترها' : ''}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSpecialist && (
              <div className="inline-flex rounded-[9px] border border-border bg-muted/40 p-1 text-xs">
                {[
                  { key: 'all' as const, label: 'همه کارتابل' },
                  { key: 'unassigned' as const, label: 'صندوق ورودی (بدون مسئول)' },
                  { key: 'mine' as const, label: 'تیکت‌های من' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setInboxMode(tab.key);
                      setPage(1);
                    }}
                    className={`rounded-[7px] px-3 py-1.5 text-[11px] font-bold transition-colors ${
                      inboxMode === tab.key
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <button type="button" onClick={() => void refetch()} disabled={isFetching} className={REFRESH} style={BUTTON_TEXT}>
              <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />
              به‌روزرسانی
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex min-h-[220px] items-center justify-center border-t border-border"><LoadingSpinner /></div>
        ) : isError && !ticketsData ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 border-t border-border p-6 text-center">
            <AlertCircle className="h-7 w-7 text-destructive" />
            <p className="text-sm text-foreground">دریافت تیکت‌ها ناموفق بود.</p>
            <button type="button" className={SECONDARY} onClick={() => void refetch()}>تلاش مجدد</button>
          </div>
        ) : tickets.length === 0 ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 border-t border-border p-6 text-center">
            <Ticket className="h-8 w-8 text-muted-foreground" />
            <h3 className="text-sm font-bold text-foreground">تیکتی یافت نشد</h3>
            <p className="text-xs text-muted-foreground">{hasFilters ? 'تیکتی مطابق فیلترهای فعلی وجود ندارد.' : 'هنوز درخواستی برای نمایش وجود ندارد.'}</p>
            {hasFilters ? <button type="button" className={SECONDARY} onClick={handleResetFilters}>حذف فیلترها</button> : <Link to="/tickets/new" className={PRIMARY} style={BUTTON_TEXT}><Plus className="h-4 w-4" />ثبت تیکت جدید</Link>}
          </div>
        ) : (
          <div className="w-full overflow-x-auto border-t border-border" tabIndex={0} role="region" aria-label="جدول قابل پیمایش تیکت‌ها">
            <table dir="rtl" className={`w-full border-separate border-spacing-0 text-right text-xs ${isStaff ? 'min-w-[1150px]' : 'min-w-[1000px]'}`}>
              <thead>
                <tr className="bg-[#EEF3F9] dark:bg-[#1A2B41]">
                  <th scope="col" className={`${TH} whitespace-nowrap`} aria-sort={sortBy === 'ticketNumber' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => handleSort('ticketNumber')} className="inline-flex items-center gap-1.5 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                      شماره پیگیری {sortIcon('ticketNumber')}
                    </button>
                  </th>
                  <th scope="col" className={`${TH} min-w-[155px]`}>موضوع</th>
                  <th scope="col" className={`${TH} min-w-[125px]`}>خدمت / واحد</th>
                  {isStaff && <th scope="col" className={`${TH} min-w-[110px]`}>درخواست‌کننده</th>}
                  <th scope="col" className={`${TH} min-w-[105px]`}>کارشناس مسئول</th>
                  <th scope="col" className={`${TH} whitespace-nowrap`}>اولویت</th>
                  <th scope="col" className={`${TH} min-w-[100px]`}>وضعیت</th>
                  <th scope="col" className={`${TH} whitespace-nowrap`} aria-sort={sortBy === 'createdAt' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => handleSort('createdAt')} className="inline-flex items-center gap-1.5 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                      تاریخ ثبت {sortIcon('createdAt')}
                    </button>
                  </th>
                  <th scope="col" className={`${TH} text-center`}>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t: any) => (
                  <tr key={t.id} className="[&:not(:last-child)>td]:border-b [&:not(:last-child)>td]:border-dashed [&:not(:last-child)>td]:border-border transition-colors hover:bg-[#F3F7FD] dark:hover:bg-[#1A2C44]">
                    {/* 1. Tracking number */}
                    <td className={TD}><TrackingNumber number={t.ticketNumber} id={t.id} /></td>
                    {/* 2. Subject */}
                    <td className={TD}>
                      <Link to={`/tickets/${t.id}`} title={t.subject} className="block max-w-[240px] truncate text-xs font-semibold leading-6 text-foreground hover:text-primary">
                        {t.subject || '—'}
                      </Link>
                    </td>
                    {/* 3. Service / department */}
                    <td className={TD}>
                      <div className="text-xs font-semibold leading-6 text-foreground">{t.serviceName || '—'}</div>
                      <div className="mt-1 text-[10px] leading-5 text-muted-foreground">{t.departmentName}</div>
                    </td>
                    {/* 4. Requester (staff only) */}
                    {isStaff && <td className={`${TD} leading-6 text-muted-foreground`}>{t.requesterName || '—'}</td>}
                    {/* 5. Assigned specialist */}
                    <td className={TD}>
                      {t.assignedToName ? <span className="font-medium leading-6 text-foreground">{t.assignedToName}</span> : <span className="text-[11px] text-muted-foreground">در صف تخصیص</span>}
                    </td>
                    {/* 6. Priority */}
                    <td className={TD}>
                      <span className={`${BADGE} ${PRIORITY_STYLES[t.priority] || 'border-border bg-muted text-foreground'}`}>
                        {TicketPriorityLabelsPersian[t.priority as keyof typeof TicketPriorityLabelsPersian] || t.priority || 'نامشخص'}
                      </span>
                    </td>
                    {/* 7. Status */}
                    <td className={TD}>
                      <span className={`${BADGE} ${STATUS_STYLES[t.status] || 'border-border bg-muted text-foreground'}`}>
                        {TicketStatusLabelsPersian[t.status as keyof typeof TicketStatusLabelsPersian] || t.status || 'نامشخص'}
                      </span>
                    </td>
                    {/* 8. Date */}
                    <td className={`${TD} whitespace-nowrap text-[11px] font-medium text-muted-foreground`}>{formatPersianDate(t.createdAt)}</td>
                    {/* 9. Action */}
                    <td className={`${TD} text-center`}>
                      <Link to={`/tickets/${t.id}`} className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] border border-[#C5D6E8] bg-card px-3 text-[11px] font-semibold text-foreground transition-colors hover:border-[#709BC8] hover:bg-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-primary dark:border-[#385574]">
                        مشاهده <ArrowLeft className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!isLoading && ticketsData && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-border px-5 py-4">
            <p className="text-xs text-muted-foreground">
              مجموع <span className="font-bold text-foreground">{toPersianDigits(total)}</span> تیکت
              {totalPages > 1 && <span> · صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}</span>}
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-2" aria-label="صفحه‌بندی">
                <button type="button" className={SECONDARY} disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronRight className="h-4 w-4" /> قبلی
                </button>
                <span aria-current="page" className="flex h-9 min-w-9 items-center justify-center rounded-[8px] border border-[#32649B] bg-[#245488] px-2 text-xs font-bold text-white">{toPersianDigits(page)}</span>
                <button type="button" className={SECONDARY} disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                  بعدی <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            )}
          </footer>
        )}
      </section>
    </div>
  );
};
