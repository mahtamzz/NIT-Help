
import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useReducedMotion } from 'framer-motion';

import { useAuth } from '@/features/auth/AuthContext';
import { api } from '@/lib/api';
import {
  formatPersianDate,
  toPersianDigits,
} from '@/lib/utils';

import {
  UserRole,
  TicketStatus,
  TicketStatusLabelsPersian,
  TicketPriorityLabelsPersian,
} from '@nit-help/shared';

import {
  LoadingSpinner,
  EmptyState,
} from '@/components/ui/empty-state';
import { StudentEmailReminderPopup } from '@/components/StudentEmailReminderPopup';

import {
  Activity,
  ArrowLeft,
  ArrowUpLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock3,
  Plus,
  ShieldCheck,
  Ticket,
  LayoutDashboard,
  RefreshCw,
  AlertCircle,
  Copy,
  Check,
  X,
} from 'lucide-react';

import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';

// ======================================================
// 01. DESIGN SYSTEM
// ======================================================

const BLUE_PALETTE = [
  '#173B63',
  '#245EA8',
  '#4388D6',
  '#609FE3',
  '#85B5EA',
  '#B1D0F2',
];

const STATUS_CHART_COLORS: Record<string, string> = {
  NEW: '#245EA8',
  ASSIGNED: '#397BC3',
  IN_PROGRESS: '#173B63',
  WAITING_FOR_REQUESTER: '#609FE3',
  RESOLVED: '#4388D6',
  CLOSED: '#85B5EA',
};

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

// ======================================================
// 02. COMMON STYLES
// ======================================================

const PANEL_CLASS =
  'dashboard-card dashboard-enter relative min-w-0 overflow-hidden rounded-[12px] border border-border bg-card';

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#C5D7EB] bg-white px-5 py-2 text-xs font-bold text-[#24548A] shadow-[inset_0_1px_0_#fff,0_3px_8px_rgba(25,59,90,0.07)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#709BC8] hover:bg-[#EDF5FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] dark:border-[#385574] dark:bg-[#1B2C43] dark:text-[#C1DDF8] dark:shadow-none dark:hover:bg-[#25415F]';

const TABLE_CELL =
  'border-e border-dashed border-border px-3 py-3 align-middle last:border-e-0';

const TABLE_HEADER =
  'border-e border-dashed border-border px-3 py-3 text-right text-xs font-bold text-foreground last:border-e-0';

const TOOLTIP_STYLE: React.CSSProperties = {
  direction: 'rtl',
  backgroundColor: 'var(--card)',
  color: 'var(--foreground)',
  border: '1px solid var(--border)',
  borderRadius: '12px',
  fontSize: '12px',
  boxShadow: '0 8px 24px rgba(20,43,73,0.10)',
};

// ======================================================
// 03. TYPES
// ======================================================

type MetricTone = 'navy' | 'blue' | 'sky' | 'berry';

interface MetricCardProps {
  title: string;
  value: string;
  hint: string;
  icon: React.ElementType;
  tone: MetricTone;
  suffix?: string;
  delayClass?: string;
}

interface StatusReportItem {
  name: string;
  status: string;
  count: number;
}

interface DepartmentReportItem {
  departmentName: string;
  count: number;
}

// ======================================================
// 04. FORMATTERS
// ======================================================

const numberFormatter = new Intl.NumberFormat('fa-IR', {
  maximumFractionDigits: 1,
});

const formatNumber = (value: unknown): string => {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return '—';
  }

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    return '—';
  }

  return numberFormatter.format(number);
};

const normalizeCount = (value: unknown): number => {
  const count = Number(value);

  return Number.isFinite(count) && count >= 0
    ? count
    : 0;
};

// ======================================================
// 05. METRIC DESIGN TOKENS
// ======================================================

const METRIC_TONES: Record<
  MetricTone,
  {
    icon: string;
    accent: string;
    glow: string;
  }
> = {
  navy: {
    icon:
      'bg-[#173B63] text-white shadow-[0_5px_12px_rgba(23,59,99,0.20)]',

    accent:
      'from-[#173B63] to-[#4388D6]',

    glow:
      'bg-[#173B63]/[0.045]',
  },

  blue: {
    icon:
      'bg-[#245EA8] text-white shadow-[0_5px_12px_rgba(36,94,168,0.20)]',

    accent:
      'from-[#245EA8] to-[#85B5EA]',

    glow:
      'bg-[#4388D6]/[0.07]',
  },

  sky: {
    icon:
      'bg-[#3278BC] text-white shadow-[0_5px_12px_rgba(50,120,188,0.20)]',

    accent:
      'from-[#3278BC] to-[#85B5EA]',

    glow:
      'bg-[#4388D6]/[0.06]',
  },

  berry: {
    icon:
      'bg-[#F5E5EC] text-[#963D5C] dark:bg-[#51283D] dark:text-[#F1B5CB]',

    accent:
      'from-[#963D5C] to-[#D6A0B4]',

    glow:
      'bg-[#963D5C]/[0.055]',
  },
};

// ======================================================
// 06. METRIC CARD
// ======================================================

const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  hint,
  icon: Icon,
  tone,
  suffix,
  delayClass = '',
}) => {
  const colors = METRIC_TONES[tone];

  return (
    <article
      className={`${PANEL_CLASS} ${delayClass} group`}
    >
      {/* Small decorative corner */}

      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -left-7 -top-8 h-24 w-24 rounded-full blur-2xl ${colors.glow}`}
      />

      <div
        aria-hidden="true"
        className={`absolute right-5 top-0 h-[3px] w-12 rounded-b-full bg-gradient-to-l ${colors.accent}`}
      />

      <div className="relative flex min-h-[132px] flex-col justify-between p-5">

        {/* Title and icon */}

        <div className="flex items-center justify-between gap-3">

          <h3 className="text-xs font-bold leading-6 text-[#40536D] dark:text-[#B9C9DB] sm:text-sm">
            {title}
          </h3>

          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] transition-transform duration-300 group-hover:scale-105 ${colors.icon}`}
          >
            <Icon
              className="h-[19px] w-[19px]"
              strokeWidth={1.9}
            />
          </div>

        </div>

        {/* Actual metric */}

        <div className="mt-4 flex items-baseline gap-2">

          <span
            dir="ltr"
            className="text-[30px] font-extrabold leading-none tracking-tight text-[#142B49] tabular-nums dark:text-[#EDF4FC] sm:text-[34px]"
          >
            {value}
          </span>

          {suffix && value !== '—' && (
            <span className="text-xs font-semibold text-[#52657D] dark:text-[#B9C9DB]">
              {suffix}
            </span>
          )}

        </div>

        {/* Minimal supporting text */}

        <div className="mt-3 flex items-center gap-1.5">

          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              tone === 'berry'
                ? 'bg-[#963D5C]'
                : 'bg-[#4388D6]'
            }`}
          />

          <span className="text-[11px] font-medium leading-5 text-[#596D85] dark:text-[#A9BCD1]">
            {hint}
          </span>

        </div>

      </div>
    </article>
  );
};

// ======================================================
// 07. PANEL HEADER
// ======================================================

interface PanelHeaderProps {
  title: string;
  icon: React.ElementType;
  meta?: string;
}

const PanelHeader: React.FC<PanelHeaderProps> = ({
  title,
  icon: Icon,
  meta,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">

    <div className="flex min-w-0 items-center gap-3">

      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">

        <Icon
          className="h-[19px] w-[19px]"
          strokeWidth={1.9}
        />

      </div>

      <h3 className="text-sm font-extrabold leading-6 text-[#142B49] dark:text-[#EDF4FC]">

        {title}

      </h3>

    </div>

    {meta && (
      <span className="rounded-lg border border-[#CBDDF1] bg-[#EDF4FD] px-2.5 py-1.5 text-[11px] font-bold text-[#245EA8] dark:border-[#345675] dark:bg-[#1D3551] dark:text-[#B2D3F8]">
        {meta}
      </span>
    )}

  </div>
);

// ======================================================
// 08. EMPTY / ERROR STATE
// ======================================================

interface ReportMessageProps {
  message: string;
  onRetry?: () => void;
}

const ReportMessage: React.FC<ReportMessageProps> = ({
  message,
  onRetry,
}) => (
  <div className="flex min-h-[190px] flex-col items-center justify-center gap-3 p-5 text-center">

    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EDF3FA] text-[#52749A] dark:bg-[#20344E] dark:text-[#B1C9E2]">

      <AlertCircle className="h-5 w-5" />

    </div>

    <p className="text-xs font-medium text-muted-foreground">
      {message}
    </p>

    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className={SECONDARY_ACTION_CLASS}
      >
        <RefreshCw className="h-3.5 w-3.5" />
        تلاش مجدد
      </button>
    )}

  </div>
);

// ======================================================
// 09. STATUS BADGE
// ======================================================


interface ReportBadgeProps {
  label: string;
  styleClass: string;
}

const ReportBadge: React.FC<ReportBadgeProps> = ({
  label,
  styleClass,
}) => (
  <span
    className={`
      inline-flex items-center justify-center
      whitespace-nowrap rounded-[6px]
      border px-2.5 py-1
      text-[11px] font-semibold leading-5
      ${styleClass}
    `}
  >
    {label}
  </span>
);


// ======================================================
// 10. DASHBOARD PAGE
// ======================================================

export const DashboardPage: React.FC = () => {
  const { hasRole } = useAuth();


  const [copyState, setCopyState] = React.useState<{
    ticketNumber: string;
    status: 'success' | 'error';
  } | null>(null);

  const handleCopyTicketNumber = async (
    ticketNumber: string,
  ) => {
    try {
      await navigator.clipboard.writeText(ticketNumber);

      setCopyState({
        ticketNumber,
        status: 'success',
      });
    } catch {
      setCopyState({
        ticketNumber,
        status: 'error',
      });
    }
  };


  const reduceMotion = useReducedMotion();

  const isStaff = hasRole(
    UserRole.SPECIALIST,
    UserRole.MANAGER,
    UserRole.ADMIN,
  );

  const isManagerOrAdmin = hasRole(
    UserRole.MANAGER,
    UserRole.ADMIN,
  );

  // ====================================================
  // RECENT TICKETS API
  // ====================================================

  const {
    data: ticketsData,
    isLoading: isLoadingTickets,
    isError: isTicketsError,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ['dashboard-tickets'],

    queryFn: async () => {
      const response = await api.get(
        '/tickets?limit=5&sortBy=createdAt&sortOrder=desc',
      );

      return response.data;
    },
  });

  // ====================================================
  // MANAGEMENT REPORT API
  // ====================================================

  const {
    data: overviewData,
    isLoading: isLoadingOverview,
    isError: isOverviewError,
    refetch: refetchOverview,
  } = useQuery({
    queryKey: ['dashboard-overview'],

    queryFn: async () => {
      const response = await api.get(
        '/reports/overview',
      );

      return response.data;
    },

    enabled: isManagerOrAdmin,
  });

  // ====================================================
  // SPECIALISTS REPORT API
  // ====================================================

  useQuery({
    queryKey: ['dashboard-specialists'],

    queryFn: async () => {
      const response = await api.get(
        '/reports/specialists',
      );

      return response.data;
    },

    enabled: isManagerOrAdmin,
  });

  // ====================================================
  // DATA PREPARATION
  // ====================================================

  const recentTickets = Array.isArray(ticketsData?.data)
    ? ticketsData.data
    : [];

  const totalUserTickets = ticketsData?.total;

  const openStatuses: string[] = [
    TicketStatus.NEW,
    TicketStatus.ASSIGNED,
    TicketStatus.IN_PROGRESS,
  ];

  const resolvedStatuses: string[] = [
    TicketStatus.RESOLVED,
    TicketStatus.CLOSED,
  ];

  const openUserTickets = recentTickets.filter(
    (ticket: any) =>
      openStatuses.includes(ticket.status),
  ).length;

  const resolvedUserTickets = recentTickets.filter(
    (ticket: any) =>
      resolvedStatuses.includes(ticket.status),
  ).length;

  // ====================================================
  // TICKET STATUS REPORT
  // ====================================================

  const statusBreakdown: StatusReportItem[] =
    Array.isArray(overviewData?.ticketsByStatus)
      ? overviewData.ticketsByStatus.map(
          (item: any) => ({
            name:
              TicketStatusLabelsPersian[
                item.status as keyof typeof TicketStatusLabelsPersian
              ] || item.status,

            status: item.status,

            count: normalizeCount(item.count),
          }),
        )
      : [];

  const statusTotal = statusBreakdown.reduce(
    (total, item) => total + item.count,
    0,
  );

  // ====================================================
  // DEPARTMENT REPORT
  // ====================================================

  const departmentBreakdown: DepartmentReportItem[] =
    Array.isArray(overviewData?.ticketsByDepartment)
      ? overviewData.ticketsByDepartment.map(
          (item: any) => ({
            departmentName:
              item.departmentName || 'واحد نامشخص',

            count: normalizeCount(item.count),
          }),
        )
      : [];

  const departmentTotal = departmentBreakdown.reduce(
    (total, department) =>
      total + department.count,
    0,
  );

  // ====================================================
  // METRICS
  // ====================================================

  const averageHours =
    overviewData?.averageResolutionHours;

  const invalidAverage =
    averageHours !== null &&
    averageHours !== undefined &&
    (
      !Number.isFinite(Number(averageHours)) ||
      Number(averageHours) < 0
    );

  const metrics: MetricCardProps[] =
    isManagerOrAdmin
      ? [
          {
            title: 'کل تیکت‌ها',

            value: formatNumber(
              overviewData?.totalTickets,
            ),

            hint: 'درخواست‌های ثبت‌شده',

            icon: Ticket,

            tone: 'navy',
          },

          {
            title: 'تیکت‌های در جریان',

            value: formatNumber(
              overviewData?.openTickets,
            ),

            hint: 'نیازمند رسیدگی',

            icon: Clock3,

            tone: 'blue',
          },

          {
            title: 'تیکت‌های حل‌شده',

            value: formatNumber(
              overviewData?.resolvedTickets,
            ),

            hint: 'درخواست‌های حل‌شده',

            icon: CheckCircle2,

            tone: 'sky',
          },

          {
            title: 'میانگین زمان حل',

            value: formatNumber(
              averageHours,
            ),

            suffix: 'ساعت',

            hint: invalidAverage
              ? 'مقدار گزارش نیازمند بررسی است'
              : 'زمان رسیدگی به درخواست‌ها',

            icon: Activity,

            tone: 'berry',
          },
        ]
      : [
          {
            title: isStaff
              ? 'کل تیکت‌های کارتابل'
              : 'کل درخواست‌های من',

            value: formatNumber(
              totalUserTickets,
            ),

            hint: 'مجموع درخواست‌ها',

            icon: Ticket,

            tone: 'navy',
          },

          {
            title: 'در حال رسیدگی',

            value: ticketsData
              ? formatNumber(openUserTickets)
              : '—',

            hint: 'از ۵ تیکت اخیر',

            icon: Clock3,

            tone: 'blue',
          },

          {
            title: 'حل‌شده و بسته‌شده',

            value: ticketsData
              ? formatNumber(resolvedUserTickets)
              : '—',

            hint: 'از ۵ تیکت اخیر',

            icon: CheckCircle2,

            tone: 'sky',
          },
        ];

  const delayClasses = [
    'dashboard-delay-1',
    'dashboard-delay-2',
    'dashboard-delay-3',
    'dashboard-delay-4',
  ];

  const isLoadingMetrics = isManagerOrAdmin
    ? isLoadingOverview
    : isLoadingTickets;

  // ====================================================
  // RENDER
  // ====================================================

  return (
    <div
      dir="rtl"
      className="dashboard-page relative isolate space-y-6 pb-5 sm:space-y-7"
    >

      {/* ================================================
          SUBTLE AMBIENT COLORS
      ================================================= */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >

        <div className="absolute -left-16 -top-16 h-56 w-56 rounded-full bg-[#963D5C]/[0.07] blur-[70px]" />

        <div className="absolute -right-20 top-[35%] h-72 w-72 rounded-full bg-[#4388D6]/[0.07] blur-[85px]" />

        <div className="absolute -bottom-16 left-[12%] h-48 w-48 rounded-full bg-[#963D5C]/[0.05] blur-[65px]" />

      </div>

      {/* ================================================
          PAGE HEADER
      ================================================= */}

      <section className="dashboard-enter flex flex-wrap items-center justify-between gap-4">

        <div className="flex items-center gap-3">

          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#173B63] text-white shadow-[0_6px_15px_rgba(23,59,99,0.18)]">

            <LayoutDashboard
              className="h-5 w-5"
              strokeWidth={1.9}
            />

            <span
              aria-hidden="true"
              className="absolute -bottom-1 -left-1 h-3 w-3 rounded-full border-2 border-card bg-[#963D5C]"
            />

          </div>

          <div>

            <h1 className="text-lg font-extrabold tracking-tight text-[#142B49] dark:text-[#EDF4FC]">

              {isManagerOrAdmin
                ? 'داشبورد مدیریتی'
                : 'داشبورد کاربری'}

            </h1>

            <p className="mt-1 text-[11px] font-medium text-muted-foreground">

              {isManagerOrAdmin
                ? 'گزارش عملکرد سامانه'
                : 'نمای کلی درخواست‌ها'}

            </p>

          </div>

        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-[#D5E2F0] bg-card px-3.5 py-2 text-[11px] font-bold text-[#245EA8] dark:border-[#36516E] dark:text-[#B1D2F5]">

          <BarChart3 className="h-3.5 w-3.5" />

          {isManagerOrAdmin
            ? 'گزارش مدیریتی'
            : 'نمای کاربری'}

        </div>

      </section>

      {/* ================================================
          KEY PERFORMANCE INDICATORS
      ================================================= */}

      <section
        aria-label="شاخص‌های کلیدی"
        className="space-y-3"
      >

        <div className="flex items-center gap-2">

          <span
            aria-hidden="true"
            className="h-4 w-[3px] rounded-full bg-[#963D5C]/75"
          />

          <h2 className="text-sm font-extrabold text-[#142B49] dark:text-[#EDF4FC]">

            {isManagerOrAdmin
              ? 'شاخص‌های کلیدی سامانه'
              : 'خلاصه درخواست‌ها'}

          </h2>

        </div>

        <div
          className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
            isManagerOrAdmin
              ? 'xl:grid-cols-4'
              : 'xl:grid-cols-3'
          }`}
        >

          {metrics.map((metric, index) => (
            <MetricCard
              key={metric.title}
              {...metric}
              value={
                isLoadingMetrics
                  ? '…'
                  : metric.value
              }
              delayClass={delayClasses[index]}
            />
          ))}

        </div>

        {!isManagerOrAdmin &&
          isTicketsError &&
          !ticketsData && (

            <ReportMessage
              message="دریافت آمار درخواست‌ها ناموفق بود."
              onRetry={() => {
                void refetchTickets();
              }}
            />

          )}

      </section>

      {/* ================================================
          ANALYTICS SECTION
      ================================================= */}

      {isManagerOrAdmin && (
        <section className="space-y-4">

          {/* Section heading */}

          <div className="flex items-center justify-between gap-3">

            <div className="flex items-center gap-2.5">

              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">

                <BarChart3 className="h-4 w-4" />

              </div>

              <h2 className="text-base font-extrabold text-[#142B49] dark:text-[#EDF4FC]">
                گزارش‌ها و تحلیل عملکرد
              </h2>

            </div>

            <span
              aria-hidden="true"
              className="hidden h-[2px] w-20 rounded-full bg-gradient-to-l from-[#963D5C]/50 to-transparent sm:block"
            />

          </div>

          {/* Loading state */}

          {isLoadingOverview ? (

            <div className={`${PANEL_CLASS} flex min-h-[260px] items-center justify-center`}>

              <LoadingSpinner />

            </div>

          ) : isOverviewError && !overviewData ? (

            <div className={PANEL_CLASS}>

              <ReportMessage
                message="دریافت گزارش‌های سامانه ناموفق بود."
                onRetry={() => {
                  void refetchOverview();
                }}
              />

            </div>

          ) : overviewData ? (

            <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-2">

              {/* ========================================
                  TICKET STATUS CHART
              ======================================== */}

              <article
                className={`${PANEL_CLASS} dashboard-delay-2`}
              >

                <PanelHeader
                  title="گزارش وضعیت تیکت‌ها"
                  icon={Activity}
                  meta={`${formatNumber(statusTotal)} تیکت`}
                />

                <div className="border-t border-dashed border-border px-5 pb-6 pt-5">

                  {statusBreakdown.length > 0 ? (

                    <div className="space-y-4">

                      <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">

                        <span>وضعیت درخواست</span>

                        <span>سهم از کل</span>

                      </div>

                      {statusBreakdown.map(
                        (item, index) => {
                          const percentage =
                            statusTotal > 0
                              ? (
                                  item.count /
                                  statusTotal
                                ) * 100
                              : 0;

                          const color =
                            STATUS_CHART_COLORS[
                              item.status
                            ] ||
                            BLUE_PALETTE[
                              index %
                                BLUE_PALETTE.length
                            ];

                          return (
                            <div
                              key={`${item.status}-${index}`}
                              className="group space-y-2"
                            >

                              <div className="flex items-center justify-between gap-3">

                                <div className="flex min-w-0 items-center gap-2">

                                  <span
                                    aria-hidden="true"
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor:
                                        color,
                                    }}
                                  />

                                  <span className="text-xs font-semibold text-[#40536D] dark:text-[#C3D0E0]">

                                    {item.name}

                                  </span>

                                </div>

                                <div className="flex shrink-0 items-center gap-3">

                                  <span className="text-xs font-extrabold text-[#142B49] dark:text-white">

                                    {formatNumber(
                                      item.count,
                                    )}

                                  </span>

                                  <span
                                    dir="ltr"
                                    className="min-w-[34px] text-left text-[11px] font-semibold text-muted-foreground"
                                  >

                                    {formatNumber(
                                      percentage,
                                    )}٪

                                  </span>

                                </div>

                              </div>

                              {/* Bar track */}

                              <div
                                role="meter"
                                aria-label={item.name}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={
                                  percentage
                                }
                                aria-valuetext={`${formatNumber(percentage)} درصد`}
                                className="h-2.5 overflow-hidden rounded-full bg-[#EDF2F8] dark:bg-[#23354D]"
                              >

                                <div
                                  className="h-full rounded-full transition-all duration-700 ease-out group-hover:brightness-110 motion-reduce:transition-none"
                                  style={{
                                    width: `${percentage}%`,

                                    background:
                                      `linear-gradient(270deg, ${color}, ${color}BB)`,
                                  }}
                                />

                              </div>

                            </div>
                          );
                        },
                      )}

                    </div>

                  ) : (

                    <ReportMessage
                      message="اطلاعاتی برای نمایش وجود ندارد."
                    />

                  )}

                </div>

              </article>

              {/* ========================================
                  DEPARTMENT DONUT CHART
              ======================================== */}

              <article
                className={`${PANEL_CLASS} dashboard-delay-3`}
              >

                <PanelHeader
                  title="توزیع درخواست‌ها بر اساس واحد"
                  icon={Building2}
                  meta={`${formatNumber(departmentBreakdown.length)} واحد`}
                />

                <div className="border-t border-dashed border-border p-5">

                  {departmentBreakdown.length > 0 ? (

                    <>

                      {/* Donut */}

                      <div className="relative mx-auto h-[200px] w-full">

                        {departmentTotal > 0 ? (

                          <ResponsiveContainer
                            width="100%"
                            height="100%"
                          >

                            <PieChart>

                              <Pie
                                data={
                                  departmentBreakdown
                                }
                                dataKey="count"
                                nameKey="departmentName"
                                cx="50%"
                                cy="50%"
                                innerRadius={62}
                                outerRadius={88}
                                paddingAngle={3}
                                cornerRadius={5}
                                stroke="none"
                                startAngle={90}
                                endAngle={-270}
                                isAnimationActive={
                                  !reduceMotion
                                }
                                animationDuration={1000}
                              >

                                {departmentBreakdown.map(
                                  (_, index) => (
                                    <Cell
                                      key={`department-${index}`}
                                      fill={
                                        BLUE_PALETTE[
                                          index %
                                            BLUE_PALETTE.length
                                        ]
                                      }
                                    />
                                  ),
                                )}

                              </Pie>

                              <Tooltip
                                formatter={(
                                  value: any,
                                ) => [
                                  formatNumber(value),
                                  'تعداد درخواست',
                                ]}
                                contentStyle={
                                  TOOLTIP_STYLE
                                }
                                itemStyle={{
                                  color:
                                    'var(--foreground)',
                                }}
                              />

                            </PieChart>

                          </ResponsiveContainer>

                        ) : (

                          <div className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border-[26px] border-muted" />

                        )}

                        {/* Center value */}

                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">

                          <span className="text-[32px] font-extrabold leading-none text-[#142B49] dark:text-[#EDF4FC]">

                            {formatNumber(
                              departmentTotal,
                            )}

                          </span>

                          <span className="mt-2 text-[11px] font-medium text-muted-foreground">

                            کل درخواست‌ها

                          </span>

                        </div>

                      </div>

                      {/* Compact chart legend */}

                      <div className="mt-4 space-y-0.5">

                        {departmentBreakdown.map(
                          (department, index) => {
                            const percentage =
                              departmentTotal > 0
                                ? (
                                    department.count /
                                    departmentTotal
                                  ) * 100
                                : 0;

                            return (
                              <div
                                key={`${department.departmentName}-${index}`}
                                className="flex min-w-0 items-center justify-between gap-3 border-b border-dashed border-border px-1 py-3 transition-colors last:border-b-0 hover:bg-muted/30"
                              >

                                <div className="flex min-w-0 items-center gap-2.5">

                                  <span
                                    aria-hidden="true"
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor:
                                        BLUE_PALETTE[
                                          index %
                                            BLUE_PALETTE.length
                                        ],
                                    }}
                                  />

                                  <span className="text-[11px] font-semibold leading-5 text-[#40536D] dark:text-[#C3D0E0]">

                                    {
                                      department.departmentName
                                    }

                                  </span>

                                </div>

                                <div className="flex shrink-0 items-center gap-3">

                                  <span className="text-xs font-extrabold text-[#142B49] dark:text-white">

                                    {formatNumber(
                                      department.count,
                                    )}

                                  </span>

                                  <span
                                    dir="ltr"
                                    className="min-w-[42px] rounded-md bg-[#E7F0FC] px-2 py-1 text-center text-[10px] font-bold text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]"
                                  >

                                    {formatNumber(
                                      percentage,
                                    )}٪

                                  </span>

                                </div>

                              </div>
                            );
                          },
                        )}

                      </div>

                    </>

                  ) : (

                    <ReportMessage
                      message="گزارشی برای واحدها وجود ندارد."
                    />

                  )}

                </div>

              </article>

            </div>

          ) : (

            <div className={PANEL_CLASS}>

              <ReportMessage
                message="اطلاعات گزارش‌ها در دسترس نیست."
              />

            </div>

          )}

        </section>
      )}

      {/* ================================================
          RECENT TICKETS
      ================================================= */}

      <section
        className={`${PANEL_CLASS} dashboard-delay-4`}
      >

        {/* Small burgundy signature */}

        <div
          aria-hidden="true"
          className="absolute right-6 top-0 h-[3px] w-14 rounded-b-full bg-gradient-to-l from-[#963D5C]/80 to-[#D6A0B4]/40"
        />

        {/* ==============================================
            TABLE HEADER
        =============================================== */}

        <div className="flex flex-col justify-between gap-4 px-5 py-5 md:flex-row md:flex-wrap md:items-center">

          <div className="flex items-center gap-3">

            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">

              <Ticket
                className="h-5 w-5"
                strokeWidth={1.9}
              />

            </div>

            <div>

              <h2 className="text-base font-extrabold text-[#142B49] dark:text-[#EDF4FC]">

                تیکت‌های اخیر

              </h2>

              <p className="mt-1 text-[11px] font-medium text-muted-foreground">

                آخرین {toPersianDigits(5)} درخواست

              </p>

            </div>

          </div>

          {/* Premium actions */}


            {/* Dashboard actions */}

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">

              <Link
                to="/tickets/new"
                className="
                  inline-flex h-10 items-center justify-center gap-2
                  rounded-[9px] border border-[#32649B]
                  bg-gradient-to-b from-[#467FBC] to-[#245488]
                  px-5 text-xs font-bold text-white
                  shadow-[inset_0_1px_0_rgba(255,255,255,0.30),0_3px_8px_rgba(23,59,99,0.15)]
                  transition-all duration-200
                  hover:from-[#3975B5] hover:to-[#1D4675]
                  hover:shadow-[0_5px_12px_rgba(23,59,99,0.20)]
                  active:scale-[0.98]
                  focus-visible:outline-2
                  focus-visible:outline-offset-2
                  focus-visible:outline-[#4388D6]
                "
              >
                <Plus className="h-4 w-4" strokeWidth={2} />

                ثبت تیکت جدید
              </Link>

              <Link
                to="/tickets"
                className="
                  inline-flex h-10 items-center justify-center gap-2
                  rounded-[9px] border border-[#CCD9E7]
                  bg-card px-4 text-xs font-semibold text-foreground
                  shadow-[0_2px_5px_rgba(23,59,99,0.04)]
                  transition-all duration-200
                  hover:border-[#709BC8] hover:bg-muted
                  active:scale-[0.98]
                  focus-visible:outline-2
                  focus-visible:outline-offset-2
                  focus-visible:outline-[#4388D6]
                  dark:border-[#385574]
                "
              >
                مشاهده همه

                <ArrowUpLeft className="h-3.5 w-3.5" />
              </Link>

            </div>


        </div>

        {/* ==============================================
            TABLE CONTENT
        =============================================== */}

        {isLoadingTickets ? (

          <div className="flex min-h-[220px] items-center justify-center">

            <LoadingSpinner />

          </div>

        ) : isTicketsError && !ticketsData ? (

          <ReportMessage
            message="دریافت تیکت‌ها ناموفق بود."
            onRetry={() => {
              void refetchTickets();
            }}
          />

        ) : recentTickets.length === 0 ? (

          <div className="p-8">

            <EmptyState
              title="تیکتی ثبت نشده است"
              description="برای شروع، یک درخواست جدید ثبت کنید."
            />

          </div>

        ) : (

          <div className="overflow-x-auto border-t border-border">

            <table className="w-full min-w-[1060px] border-separate border-spacing-0 text-right text-xs">

              <thead>

                <tr className="bg-[#EEF3F9] dark:bg-[#1A2B41]">

                  <th
                    scope="col"
                    className={`${TABLE_HEADER} whitespace-nowrap`}
                  >
                    شماره پیگیری
                  </th>

                  <th
                    scope="col"
                    className={`${TABLE_HEADER} min-w-[200px]`}
                  >
                    موضوع
                  </th>

                  <th
                    scope="col"
                    className={`${TABLE_HEADER} min-w-[150px]`}
                  >
                    خدمت / واحد
                  </th>

                  {isStaff && (
                    <th
                      scope="col"
                      className={`${TABLE_HEADER} min-w-[140px]`}
                    >
                      درخواست‌کننده
                    </th>
                  )}

                  <th
                    scope="col"
                    className={TABLE_HEADER}
                  >
                    اولویت
                  </th>

                  <th
                    scope="col"
                    className={`${TABLE_HEADER} min-w-[130px]`}
                  >
                    وضعیت
                  </th>

                  <th
                    scope="col"
                    className={`${TABLE_HEADER} whitespace-nowrap`}
                  >
                    تاریخ ثبت
                  </th>

                  <th
                    scope="col"
                    className={TABLE_HEADER}
                  >
                    عملیات
                  </th>

                </tr>

              </thead>

              <tbody>

                {recentTickets.map(
                  (ticket: any) => (

                    <tr
                      key={ticket.id}
                      className="[&:not(:last-child)>td]:border-b [&:not(:last-child)>td]:border-dashed [&:not(:last-child)>td]:border-b-[#D8E2ED] transition-colors duration-200 hover:bg-[#F3F7FD] dark:[&:not(:last-child)>td]:border-b-[#304157] dark:hover:bg-[#1A2C44]"
                    >

                      {/* Tracking number */}

                      <td className={TABLE_CELL}>

                        <div className="flex flex-col gap-1">

                          <div
                            dir="ltr"
                            className="flex items-center justify-end gap-2"
                          >

                            <span
                              className="
                                select-all whitespace-nowrap
                                font-mono text-[11px] font-semibold
                                text-[#245488] dark:text-[#A9CDF5]
                              "
                            >
                              {ticket.ticketNumber}
                            </span>

                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyTicketNumber(ticket.ticketNumber)
                              }
                              title="کپی شماره پیگیری"
                              aria-label={`کپی شماره پیگیری ${ticket.ticketNumber}`}
                              className="
                                inline-flex h-7 w-7 shrink-0
                                cursor-pointer items-center justify-center
                                rounded-md text-muted-foreground
                                transition-colors duration-200
                                hover:bg-muted hover:text-primary
                                focus-visible:outline-2
                                focus-visible:outline-primary
                              "
                            >
                              {copyState && copyState.ticketNumber === ticket.ticketNumber ? (
                                copyState.status === 'success' ? (
                                  <Check className="h-3.5 w-3.5 text-[#16845B]" />
                                ) : (
                                  <X className="h-3.5 w-3.5 text-destructive" />
                                )
                              ) : (
                                <Copy className="h-3.5 w-3.5" strokeWidth={1.7} />
                              )}

                            </button>

                          </div>

                          <span aria-live="polite" className="text-[10px]">

                            {copyState && copyState.ticketNumber === ticket.ticketNumber && (
                              copyState.status === 'success' ? (
                                <span className="text-[#16845B]">
                                  کپی شد
                                </span>
                              ) : (
                                <span className="text-destructive">
                                  شماره را دستی کپی کنید
                                </span>
                              )
                            )}

                          </span>

                        </div>

                      </td>


                      {/* Subject */}

                      <td className={TABLE_CELL}>
                        <Link
                          to={`/tickets/${ticket.id}`}
                          title={ticket.subject}
                          className="
                            block max-w-[240px]
                            truncate text-xs font-semibold
                            leading-6 text-foreground
                            transition-colors duration-200
                            hover:text-primary
                          "
                        >
                          {ticket.subject || '—'}
                        </Link>
                      </td>



                      {/* Service and department */}

                      <td className={TABLE_CELL}>

                        <div className="text-xs font-semibold leading-6 text-[#40536D] dark:text-[#D2DFED]">

                          {ticket.serviceName || '—'}

                        </div>

                        <div className="mt-1 text-[10px] leading-5 text-muted-foreground">

                          {ticket.departmentName}

                        </div>

                      </td>

                      {/* Requester */}

                      {isStaff && (
                        <td className={TABLE_CELL}>

                          <span className="text-xs font-medium leading-6 text-[#52657D] dark:text-[#B9C9DB]">

                            {ticket.requesterName ||
                              '—'}

                          </span>

                        </td>
                      )}

                      {/* Priority */}

                      <td className={TABLE_CELL}>

                        <ReportBadge
                          label={
                            TicketPriorityLabelsPersian[
                              ticket.priority as keyof typeof TicketPriorityLabelsPersian
                            ] ||
                            ticket.priority ||
                            'نامشخص'
                          }
                          styleClass={
                            PRIORITY_STYLES[
                              ticket.priority
                            ] ||
                            'border-border bg-muted text-foreground'
                          }
                        />

                      </td>

                      {/* Status */}

                      <td className={TABLE_CELL}>

                        <ReportBadge
                          label={
                            TicketStatusLabelsPersian[
                              ticket.status as keyof typeof TicketStatusLabelsPersian
                            ] ||
                            ticket.status ||
                            'نامشخص'
                          }
                          styleClass={
                            STATUS_STYLES[
                              ticket.status
                            ] ||
                            'border-border bg-muted text-foreground'
                          }
                        />

                      </td>

                      {/* Date */}

                      <td
                        className={`${TABLE_CELL} whitespace-nowrap text-[11px] font-medium text-muted-foreground`}
                      >

                        {formatPersianDate(
                          ticket.createdAt,
                        )}

                      </td>

                      {/* Row action */}


                      <td className={TABLE_CELL}>

                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="
                          inline-flex h-8 items-center justify-center gap-1.5
                          whitespace-nowrap rounded-[7px]
                          border border-[#C5D6E8]
                          bg-card px-3
                          text-[11px] font-semibold text-foreground
                          transition-all duration-200
                          hover:border-[#709BC8]
                          hover:bg-muted
                          hover:text-primary
                          active:scale-[0.98]
                          dark:border-[#385574]
                        "
                      >
                        مشاهده

                        <ArrowLeft className="h-3 w-3" />

                      </Link>

                      </td>


                    </tr>

                  ),
                )}

              </tbody>

            </table>

          </div>

        )}

      </section>

      {/* ================================================
          FOOTER
      ================================================= */}

      <footer className="flex flex-col items-center justify-between gap-3 border-t border-dashed border-border px-1 py-5 sm:flex-row">

        <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">

          <ShieldCheck className="h-4 w-4 text-[#245EA8] dark:text-[#85B5EA]" />

          <span>

            سامانه یکپارچه میز خدمت دانشگاه صنعتی نوشیروانی بابل

          </span>

        </div>

        <div className="flex items-center gap-2">

          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-[#963D5C]"
          />

          <span className="text-[11px] font-semibold text-muted-foreground">

            NIT-Help

          </span>

        </div>

      </footer>

      <StudentEmailReminderPopup />

    </div>
  );
};
