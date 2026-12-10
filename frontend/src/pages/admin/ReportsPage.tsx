import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useReducedMotion } from 'framer-motion';
import { api } from '@/lib/api';
import { TicketStatusLabelsPersian } from '@nit-help/shared';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, PieChart, Pie, Cell,
} from 'recharts';
import {
  Activity, BarChart3, CheckCircle2, Clock3,
  RefreshCw, Ticket, Users,
} from 'lucide-react';

// Same design tokens and chart geometry as DashboardPage.
const BLUE_PALETTE = ['#173B63', '#245EA8', '#4388D6', '#609FE3', '#85B5EA', '#B1D0F2'];
const STATUS_CHART_COLORS: Record<string, string> = {
  NEW: '#245EA8', ASSIGNED: '#397BC3', IN_PROGRESS: '#173B63',
  WAITING_FOR_REQUESTER: '#609FE3', RESOLVED: '#4388D6', CLOSED: '#85B5EA',
};
const PANEL = 'dashboard-card dashboard-enter relative min-w-0 overflow-hidden rounded-[12px] border border-border bg-card';
const HEADING = 'font-extrabold text-[#142B49] dark:text-[#EDF4FC]';
const SMALL = 'text-xs leading-6 text-muted-foreground';
const ICON = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]';
const ACTION = 'inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[9px] border border-[#CCD9E7] bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-[#709BC8] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#385574]';
const TOOLTIP_STYLE: React.CSSProperties = {
  direction: 'rtl', backgroundColor: 'var(--card)', color: 'var(--foreground)',
  border: '1px solid var(--border)', borderRadius: '12px', fontSize: '12px',
  boxShadow: '0 8px 24px rgba(20,43,73,0.10)',
};
const NUMBER_FORMAT = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });

function numeric(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function formatNumber(value: unknown): string {
  const n = numeric(value);
  return n === null ? '—' : NUMBER_FORMAT.format(n);
}
function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}
function text(value: unknown, fallback = '—'): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}
function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(asRecord).filter((row): row is Record<string, unknown> => row !== null) : [];
}
function parseOverview(value: unknown): Record<string, unknown> {
  let current = value;
  for (let i = 0; i < 5; i += 1) {
    const row = asRecord(current);
    if (!row) break;
    if (['totalTickets', 'openTickets', 'resolvedTickets', 'averageResolutionHours', 'ticketsByStatus', 'ticketsByDepartment', 'ticketsOverTime'].some(key => key in row)) return row;
    current = row.data;
  }
  throw new Error('ساختار گزارش سامانه معتبر نیست.');
}
function parseSpecialists(value: unknown): Record<string, unknown>[] {
  let current = value;
  for (let i = 0; i < 5; i += 1) {
    if (Array.isArray(current)) {
      if (!current.every(item => asRecord(item) !== null)) throw new Error('ساختار اطلاعات کارشناسان معتبر نیست.');
      return records(current);
    }
    const row = asRecord(current);
    if (!row) break;
    current = row.data ?? row.items ?? row.specialists ?? row.results;
  }
  throw new Error('ساختار گزارش کارشناسان معتبر نیست.');
}
function percent(count: number, total: number) {
  return total > 0 ? count / total * 100 : 0;
}
function formatDate(value: unknown) {
  // Preserve the API's date/calendar, only localize digits (no timezone conversion).
  return String(value ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

type Breakdown = { name: string; count: number; color: string };
type MetricProps = { title: string; value: unknown; hint: string; icon: React.ElementType; tone: 'navy' | 'blue' | 'sky' | 'berry'; suffix?: string; delay: number };
const METRIC_TONES = {
  navy: { icon: 'bg-[#173B63] text-white', accent: 'from-[#173B63] to-[#4388D6]' },
  blue: { icon: 'bg-[#245EA8] text-white', accent: 'from-[#245EA8] to-[#85B5EA]' },
  sky: { icon: 'bg-[#3278BC] text-white', accent: 'from-[#3278BC] to-[#85B5EA]' },
  berry: { icon: 'bg-[#F5E5EC] text-[#963D5C] dark:bg-[#51283D] dark:text-[#F1B5CB]', accent: 'from-[#963D5C] to-[#D6A0B4]' },
};
const DELAYS = ['dashboard-delay-1', 'dashboard-delay-2', 'dashboard-delay-3', 'dashboard-delay-4'];

function MetricCard({ title, value, hint, icon: Icon, tone, suffix, delay }: MetricProps) {
  const colors = METRIC_TONES[tone];
  const formatted = formatNumber(value);
  return (
    <article className={`${PANEL} ${DELAYS[delay]} group`}>
      <div aria-hidden="true" className={`absolute right-5 top-0 h-[3px] w-12 rounded-b-full bg-gradient-to-l ${colors.accent}`} />
      <div className="flex min-h-[140px] flex-col justify-between p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-bold leading-6 text-[#40536D] dark:text-[#B9C9DB] sm:text-sm">{title}</h3>
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none ${colors.icon}`}>
            <Icon className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </div>
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <span dir="ltr" className={`text-[30px] leading-none tracking-tight tabular-nums sm:text-[34px] ${HEADING}`}>{formatted}</span>
          {suffix && formatted !== '—' && <span className="text-xs font-medium text-muted-foreground">{suffix}</span>}
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted-foreground">{hint}</p>
      </div>
    </article>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className={`flex items-center gap-2 text-sm ${HEADING}`}><span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[#963D5C]/75" />{children}</h2>;
}
function PanelHeader({ title, description, meta }: { title: string; description: string; meta?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-border px-5 py-5">
      <div className="min-w-0">
        <h3 className={`text-sm leading-6 ${HEADING}`}>{title}</h3>
        <p className={`mt-1 ${SMALL}`}>{description}</p>
      </div>
      {meta && <span className="rounded-lg border border-[#CBDDF1] bg-[#EDF4FD] px-2.5 py-1.5 text-[11px] font-semibold text-[#245EA8] dark:border-[#345675] dark:bg-[#1D3551] dark:text-[#B2D3F8]">{meta}</span>}
    </div>
  );
}
function ReportMessage({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="flex min-h-[190px] flex-col items-center justify-center gap-3 p-6 text-center"><p className={SMALL}>{message}</p>{retry && <button type="button" className={ACTION} onClick={retry}><RefreshCw className="h-3.5 w-3.5" />تلاش مجدد</button>}</div>;
}
function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-muted motion-reduce:animate-none ${className}`} />;
}
function ReportLoading({ label, metrics = false }: { label: string; metrics?: boolean }) {
  return <div role="status" aria-label={label} className={metrics ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4' : ''}>
    {Array.from({ length: metrics ? 4 : 1 }, (_, index) => <div key={index} className={`${PANEL} space-y-4 p-5`}><Skeleton className="h-4 w-2/3" /><Skeleton className={metrics ? 'h-10 w-1/3' : 'h-48 w-full'} /><Skeleton className="h-3 w-1/2" /></div>)}
  </div>;
}

function StatusBreakdown({ data, reduceMotion }: { data: Breakdown[]; reduceMotion: boolean }) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return (
    <article className={`${PANEL} dashboard-delay-2`}>
      <PanelHeader title="توزیع وضعیت درخواست‌ها" description="سهم هر مرحله از گردش کار تیکت‌ها" meta={data.length ? `${formatNumber(total)} تیکت` : undefined} />
      {data.length === 0 ? <ReportMessage message="اطلاعاتی برای نمایش وضعیت‌ها وجود ندارد." /> : (
        <div className="space-y-5 px-5 pb-6 pt-5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground"><span>وضعیت درخواست</span><span>تعداد / سهم از کل</span></div>
          {data.map((item, index) => {
            const share = percent(item.count, total);
            return <div key={`${item.name}-${index}`} className="group space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} /><span className="text-xs font-semibold text-[#40536D] dark:text-[#C3D0E0]">{item.name}</span></div>
                <div className="flex shrink-0 items-center gap-3"><span className={`text-xs tabular-nums ${HEADING}`}>{formatNumber(item.count)}</span><span dir="ltr" className="min-w-[42px] text-left text-[11px] text-muted-foreground">{formatNumber(share)}٪</span></div>
              </div>
              <div role="meter" aria-label={item.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} aria-valuetext={`${formatNumber(share)} درصد`} className="h-2.5 overflow-hidden rounded-full bg-[#EDF2F8] dark:bg-[#23354D]">
                <div className={reduceMotion ? 'h-full rounded-full' : 'h-full rounded-full transition-all duration-700 ease-out group-hover:brightness-110'} style={{ width: `${share}%`, background: `linear-gradient(270deg, ${item.color}, ${item.color}BB)` }} />
              </div>
            </div>;
          })}
        </div>
      )}
    </article>
  );
}

function DepartmentDonut({ data, reduceMotion }: { data: Breakdown[]; reduceMotion: boolean }) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return (
    <article className={`${PANEL} dashboard-delay-3`}>
      <PanelHeader title="توزیع درخواست‌ها بر اساس واحد" description="سهم واحدهای مسئول از درخواست‌های ثبت‌شده" meta={data.length ? `${formatNumber(data.length)} واحد` : undefined} />
      {data.length === 0 ? <ReportMessage message="گزارشی برای واحدها وجود ندارد." /> : <div className="p-5">
        <div className="relative mx-auto h-[200px] w-full min-w-0" dir="ltr">
          {total > 0 ? <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data.filter(item => item.count > 0)} dataKey="count" nameKey="name" cx="50%" cy="50%" innerRadius={62} outerRadius={88} paddingAngle={3} cornerRadius={5} stroke="none" startAngle={90} endAngle={-270} isAnimationActive={!reduceMotion} animationDuration={1000}>
                {data.filter(item => item.count > 0).map((item, index) => <Cell key={`${item.name}-${index}`} fill={item.color} />)}
              </Pie>
              <Tooltip formatter={(value: any) => [formatNumber(value), 'تعداد درخواست']} contentStyle={TOOLTIP_STYLE} itemStyle={{ color: 'var(--foreground)' }} />
            </PieChart>
          </ResponsiveContainer> : <div className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border-[26px] border-muted" />}
          <div dir="rtl" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className={`text-[32px] leading-none tabular-nums ${HEADING}`}>{formatNumber(total)}</span>
            <span className="mt-2 text-[11px] font-medium text-muted-foreground">کل درخواست‌ها</span>
          </div>
        </div>
        <div className="mt-4 space-y-0.5">
          {data.map((item, index) => <div key={`${item.name}-${index}`} className="flex min-w-0 items-center justify-between gap-3 border-b border-dashed border-border px-1 py-3 transition-colors last:border-b-0 hover:bg-muted/30">
            <div className="flex min-w-0 items-center gap-2.5"><span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} /><span className="text-[11px] font-semibold leading-5 text-[#40536D] dark:text-[#C3D0E0]">{item.name}</span></div>
            <div className="flex shrink-0 items-center gap-3"><span className={`text-xs tabular-nums ${HEADING}`}>{formatNumber(item.count)}</span><span dir="ltr" className="min-w-[42px] rounded-md bg-[#E7F0FC] px-2 py-1 text-center text-[10px] font-bold text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">{formatNumber(percent(item.count, total))}٪</span></div>
          </div>)}
        </div>
      </div>}
    </article>
  );
}

type TimelinePoint = { date: string; count: number };
function Timeline({ data, reduceMotion }: { data: TimelinePoint[]; reduceMotion: boolean }) {
  const gradientId = `report-area-${React.useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <article className={`${PANEL} dashboard-delay-1`}>
      <PanelHeader title="روند ثبت درخواست‌ها در طول زمان" description="تعداد تیکت‌های ثبت‌شده به تفکیک تاریخ گزارش" meta={data.length ? `${formatNumber(data.length)} نقطه زمانی` : undefined} />
      {data.length === 0 ? <ReportMessage message="اطلاعاتی برای نمایش روند زمانی وجود ندارد." /> : <div className="px-3 pb-5 pt-6 sm:px-5">
        <div className="mb-4 flex items-center gap-2 px-2 text-xs font-medium text-muted-foreground"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#4388D6]" />درخواست‌های ثبت‌شده</div>
        <div dir="ltr" className="h-[260px] w-full min-w-0 sm:h-[310px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
              <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4388D6" stopOpacity={0.24} /><stop offset="100%" stopColor="#4388D6" stopOpacity={0.015} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 5" />
              <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} minTickGap={24} tickMargin={12} />
              <YAxis allowDecimals={false} domain={[0, 'auto']} tickFormatter={formatNumber} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} width={44} tickMargin={8} />
              <Tooltip formatter={(value: any) => [formatNumber(value), 'تعداد درخواست']} labelFormatter={formatDate} contentStyle={TOOLTIP_STYLE} itemStyle={{ color: 'var(--foreground)' }} cursor={{ stroke: '#85B5EA', strokeDasharray: '4 4' }} />
              <Area type="monotone" dataKey="count" stroke="#4388D6" strokeWidth={2.5} fill={`url(#${gradientId})`} dot={data.length === 1 ? { r: 4, fill: '#4388D6' } : false} activeDot={{ r: 5, fill: '#245EA8', stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={!reduceMotion} animationDuration={850} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>}
    </article>
  );
}

const TABLE_HEADER = 'whitespace-nowrap px-4 py-3 text-xs font-bold text-[#40536D] dark:text-[#C3D0E0]';
const TABLE_CELL = 'px-4 py-4 align-middle text-xs';
function SpecialistsTable({ rows, loading, error, retry }: { rows: Record<string, unknown>[]; loading: boolean; error: boolean; retry: () => void }) {
  return <section className={`${PANEL} dashboard-delay-4`}>
    <PanelHeader title="بار کاری و عملکرد کارشناسان واحدها" description="تعداد ارجاعات، درخواست‌های در جریان و حل‌شده به تفکیک کارشناس" meta={!loading && !error ? `${formatNumber(rows.length)} کارشناس` : undefined} />
    {loading ? <div role="status" aria-label="در حال دریافت اطلاعات کارشناسان" className="space-y-4 p-5">{[0, 1, 2].map(n => <Skeleton key={n} className="h-10 w-full" />)}</div>
      : error ? <ReportMessage message="دریافت گزارش کارشناسان ناموفق بود." retry={retry} />
      : rows.length === 0 ? <ReportMessage message="گزارشی برای کارشناسان وجود ندارد." />
      : <div className="overflow-x-auto">
        <table className="w-full min-w-[740px] border-collapse text-right">
          <thead className="border-b border-border bg-[#EEF3F9] dark:bg-[#1A2B41]"><tr>
            <th scope="col" className={TABLE_HEADER}>نام کارشناس</th><th scope="col" className={TABLE_HEADER}>دپارتمان</th>
            <th scope="col" className={`${TABLE_HEADER} text-center`}>کل ارجاعات</th><th scope="col" className={`${TABLE_HEADER} text-center`}>در حال پیگیری</th><th scope="col" className={`${TABLE_HEADER} text-center`}>پاسخ داده شده</th><th scope="col" className={`${TABLE_HEADER} min-w-[160px]`}>نرخ تکمیل</th>
          </tr></thead>
          <tbody className="divide-y divide-dashed divide-border">
            {rows.map((row, index) => {
              const assigned = numeric(row.totalAssigned);
              const resolved = numeric(row.resolvedTickets);
              const rate = assigned === null || resolved === null ? null : assigned === 0 ? 0 : Math.round(resolved / assigned * 100);
              const barWidth = rate === null ? 0 : Math.min(100, Math.max(0, rate));
              return <tr key={typeof row.id === 'string' || typeof row.id === 'number' ? row.id : index} className="transition-colors duration-200 hover:bg-[#F3F7FD] dark:hover:bg-[#1A2C44]">
                <td className={`${TABLE_CELL} font-bold text-foreground`}>{text(row.fullName)}</td><td className={`${TABLE_CELL} text-muted-foreground`}>{text(row.departmentName)}</td>
                <td className={`${TABLE_CELL} text-center font-bold tabular-nums text-foreground`}>{formatNumber(row.totalAssigned)}</td>
                <td className={`${TABLE_CELL} text-center font-semibold tabular-nums text-[#245EA8] dark:text-[#B2D3F8]`}>{formatNumber(row.activeTickets)}</td>
                <td className={`${TABLE_CELL} text-center font-semibold tabular-nums text-foreground`}>{formatNumber(row.resolvedTickets)}</td>
                <td className={TABLE_CELL}><div className="flex items-center gap-3"><div aria-hidden="true" className="h-2 min-w-[68px] flex-1 overflow-hidden rounded-full bg-[#EDF2F8] dark:bg-[#23354D]"><div className="h-full rounded-full bg-[#4388D6] transition-all duration-700 motion-reduce:transition-none" style={{ width: `${barWidth}%` }} /></div><span dir="ltr" className="min-w-[38px] text-left font-semibold tabular-nums text-[#245EA8] dark:text-[#B2D3F8]">{rate === null ? '—' : `${formatNumber(rate)}٪`}</span></div></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
  </section>;
}

export const ReportsPage: React.FC = () => {
  const reduceMotion = Boolean(useReducedMotion());
  const overviewQuery = useQuery({
    queryKey: ['admin-reports-overview'],
    queryFn: async () => parseOverview((await api.get('/reports/overview')).data),
  });
  const specialistsQuery = useQuery({
    queryKey: ['admin-reports-specialists'],
    queryFn: async () => parseSpecialists((await api.get('/reports/specialists')).data),
  });
  const overview = overviewQuery.data;
  const isRefreshing = overviewQuery.isFetching || specialistsQuery.isFetching;
  const statusData: Breakdown[] = records(overview?.ticketsByStatus).flatMap((item, index) => {
    const count = numeric(item.count);
    if (count === null) return [];
    const status = text(item.status, 'نامشخص');
    return [{ name: TicketStatusLabelsPersian[status as keyof typeof TicketStatusLabelsPersian] || status, count, color: STATUS_CHART_COLORS[status] || BLUE_PALETTE[index % BLUE_PALETTE.length] }];
  });
  const departmentData: Breakdown[] = records(overview?.ticketsByDepartment).flatMap((item, index) => {
    const count = numeric(item.count);
    return count === null ? [] : [{ name: text(item.departmentName, 'واحد نامشخص'), count, color: BLUE_PALETTE[index % BLUE_PALETTE.length] }];
  });
  const timelineData: TimelinePoint[] = records(overview?.ticketsOverTime).flatMap(item => {
    const count = numeric(item.count);
    const date = text(item.date, '');
    return count === null || !date ? [] : [{ date, count }];
  });
  const metrics: Omit<MetricProps, 'delay'>[] = [
    { title: 'کل تیکت‌ها', value: overview?.totalTickets, hint: 'درخواست‌های ثبت‌شده', icon: Ticket, tone: 'navy' },
    { title: 'تیکت‌های در جریان', value: overview?.openTickets, hint: 'نیازمند رسیدگی', icon: Clock3, tone: 'blue' },
    { title: 'تیکت‌های حل‌شده', value: overview?.resolvedTickets, hint: 'مختومه و حل‌شده', icon: CheckCircle2, tone: 'sky' },
    { title: 'میانگین زمان حل', value: overview?.averageResolutionHours, hint: numeric(overview?.averageResolutionHours) === null ? 'مقدار گزارش در دسترس نیست' : 'زمان رسیدگی به درخواست‌ها', icon: Activity, tone: 'berry', suffix: 'ساعت' },
  ];
  function refreshAll() { void overviewQuery.refetch(); void specialistsQuery.refetch(); }
  return (
    <div dir="rtl" className="dashboard-page relative isolate space-y-6 pb-5 sm:space-y-7">
      <header className="dashboard-enter flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#173B63] text-white shadow-[0_6px_15px_rgba(23,59,99,0.18)]"><BarChart3 className="h-5 w-5" strokeWidth={1.9} /></div>
          <div><h1 className={`text-lg tracking-tight sm:text-xl ${HEADING}`}>گزارش‌ها و تحلیل عملکرد (SLA)</h1><p className="mt-1 text-xs leading-6 text-muted-foreground">آمار درخواست‌ها، روند زمانی و عملکرد کارشناسان دانشگاه</p></div>
        </div>
        <button type="button" onClick={refreshAll} disabled={isRefreshing} className={ACTION}><RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin motion-reduce:animate-none' : ''}`} />{isRefreshing ? 'در حال به‌روزرسانی…' : 'به‌روزرسانی گزارش'}</button>
      </header>
      <section aria-label="شاخص‌های کلیدی سامانه" className="space-y-3">
        <SectionHeading>شاخص‌های کلیدی سامانه</SectionHeading>
        {overviewQuery.isLoading ? <ReportLoading metrics label="در حال دریافت شاخص‌های کلیدی" /> : overviewQuery.isError && !overview ? <div className={PANEL}><ReportMessage message="دریافت گزارش سامانه ناموفق بود." retry={() => { void overviewQuery.refetch(); }} /></div> : <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{metrics.map((metric, index) => <MetricCard key={metric.title} {...metric} delay={index} />)}</div>}
        {overviewQuery.isError && overview && <p role="status" className={SMALL}>به‌روزرسانی ناموفق بود؛ آخرین اطلاعات دریافت‌شده نمایش داده می‌شود.</p>}
      </section>
      <section aria-label="تحلیل درخواست‌ها" className="space-y-4">
        <SectionHeading>تحلیل درخواست‌ها</SectionHeading>
        {overviewQuery.isLoading ? <ReportLoading label="در حال دریافت نمودارها" /> : overview ? <>
          <Timeline data={timelineData} reduceMotion={reduceMotion} />
          <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-2"><StatusBreakdown data={statusData} reduceMotion={reduceMotion} /><DepartmentDonut data={departmentData} reduceMotion={reduceMotion} /></div>
        </> : <div className={PANEL}><ReportMessage message="اطلاعات نمودارها در دسترس نیست." retry={() => { void overviewQuery.refetch(); }} /></div>}
      </section>
      <section aria-label="عملکرد کارشناسان" className="space-y-3">
        <SectionHeading><Users aria-hidden="true" className="h-4 w-4 text-[#52749A]" />عملکرد کارشناسان</SectionHeading>
        {specialistsQuery.isError && specialistsQuery.data && <p role="status" className={SMALL}>به‌روزرسانی گزارش کارشناسان ناموفق بود؛ آخرین اطلاعات نمایش داده می‌شود.</p>}
        <SpecialistsTable rows={specialistsQuery.data ?? []} loading={specialistsQuery.isLoading} error={specialistsQuery.isError && !specialistsQuery.data} retry={() => { void specialistsQuery.refetch(); }} />
      </section>
    </div>
  );
};

export default ReportsPage;
