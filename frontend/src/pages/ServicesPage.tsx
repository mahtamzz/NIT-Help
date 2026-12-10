import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import { api } from '@/lib/api';
import { toPersianDigits } from '@/lib/utils';
import { TicketPriorityLabelsPersian } from '@nit-help/shared';
import { LoadingSpinner, EmptyState } from '@/components/ui/empty-state';
import {
  ArrowLeft, Building2, Clock, GraduationCap, HelpCircle, Layers,
  Network, RefreshCw, Search, Wrench, X,
} from 'lucide-react';

// All styling is scoped to this page through Tailwind utilities.
// The MUI theme and Framer Motion follow the project's Minimal Kit foundation.
interface Service {
  id: string;
  name: string;
  description?: string | null;
  categoryId: string;
  categoryName: string;
  categoryIcon?: string;
  defaultPriority?: string;
  department?: { name?: string | null } | null;
  targetResolutionHours?: number;
}

interface Category {
  id: string;
  name: string;
  icon?: string;
  services: Service[];
}

const CATEGORY_ICONS: Record<string, typeof Layers> = {
  Network,
  GraduationCap,
  Wrench,
};

const PRIORITIES: Record<string, { badge: string; dot: string }> = {
  LOW: { badge: 'bg-muted text-muted-foreground', dot: 'bg-slate-400' },
  NORMAL: { badge: 'bg-[#EDF2F8] text-[#45617E] dark:bg-[#26384B] dark:text-[#B9CDE2]', dot: 'bg-[#829DBA]' },
  HIGH: { badge: 'bg-[#F9F1E5] text-[#805B2D] dark:bg-[#403528] dark:text-[#E9CBA0]', dot: 'bg-[#C7A16B]' },
  URGENT: { badge: 'bg-[#F9EDF0] text-[#8A4357] dark:bg-[#432D37] dark:text-[#E9B5C4]', dot: 'bg-[#C98D9F]' },
};

const panel = 'rounded-2xl border border-border bg-card shadow-[0_4px_20px_rgba(25,59,90,0.045)]';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#608FC5]';
const secondary = `inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted ${focus}`;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

// Accept the original array response and common wrapped API responses.
// Malformed responses surface a query error rather than crashing .flatMap().
function extractCategories(value: unknown, depth = 0): unknown[] {
  if (Array.isArray(value)) return value;
  const obj = asRecord(value);
  if (obj && depth < 3) {
    for (const key of ['categories', 'data', 'items', 'results']) {
      if (obj[key] === undefined || obj[key] === null) continue;
      try { return extractCategories(obj[key], depth + 1); } catch { /* try another wrapper */ }
    }
  }
  throw new Error('ساختار پاسخ دسته‌بندی خدمات معتبر نیست.');
}

function normalizeCategories(payload: unknown): Category[] {
  return extractCategories(payload).map((value) => {
    const c = asRecord(value);
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string') {
      throw new Error('اطلاعات دسته‌بندی خدمات ناقص است.');
    }
    const id = c.id;
    const name = c.name;
    const icon = typeof c.icon === 'string' ? c.icon : undefined;
    if (c.services != null && !Array.isArray(c.services)) {
      throw new Error('فهرست خدمات دسته‌بندی معتبر نیست.');
    }
    const services = (Array.isArray(c.services) ? c.services : []).map((value): Service => {
      const s = asRecord(value);
      if (!s || typeof s.id !== 'string' || typeof s.name !== 'string') {
        throw new Error('اطلاعات یکی از خدمات ناقص است.');
      }
      const department = asRecord(s.department);
      const hours = typeof s.targetResolutionHours === 'number' ? s.targetResolutionHours :
        typeof s.targetResolutionHours === 'string' && s.targetResolutionHours.trim() !== '' ? Number(s.targetResolutionHours) : NaN;
      return {
        id: s.id,
        name: s.name,
        description: typeof s.description === 'string' ? s.description : null,
        categoryId: typeof s.categoryId === 'string' ? s.categoryId : id,
        categoryName: name,
        categoryIcon: icon,
        defaultPriority: typeof s.defaultPriority === 'string' ? s.defaultPriority : undefined,
        department: department ? { name: typeof department.name === 'string' ? department.name : null } : null,
        targetResolutionHours: Number.isFinite(hours) && hours >= 0 ? hours : undefined,
      };
    });
    return { id, name, icon, services };
  });
}

function normalizeSearch(value: string) {
  return value.toLocaleLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[\u200c\u200d]/g, ' ').replace(/\s+/g, ' ').trim();
}

function PriorityBadge({ priority }: { priority?: string }) {
  const style = priority ? PRIORITIES[priority] : undefined;
  const label = priority ? TicketPriorityLabelsPersian[priority as keyof typeof TicketPriorityLabelsPersian] : undefined;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${style?.badge || 'bg-muted text-muted-foreground'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style?.dot || 'bg-muted-foreground'}`} />
      {label ? `اولویت ${label}` : 'اولویت نامشخص'}
    </span>
  );
}

function ServiceCard({ service, index, reduced }: { service: Service; index: number; reduced: boolean }) {
  return (
    <motion.article
      layout={reduced ? false : 'position'}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? undefined : { opacity: 0, y: 6 }}
      whileHover={reduced ? undefined : { y: -2 }}
      transition={{ duration: reduced ? 0 : 0.26, delay: reduced ? 0 : Math.min(index, 6) * 0.035, ease: 'easeOut' }}
      className={`${panel} group relative flex h-full min-w-0 flex-col overflow-hidden transition-[border-color,box-shadow] duration-300 hover:border-[#A9C3DF] hover:shadow-[0_8px_24px_rgba(25,59,90,0.075)] dark:hover:border-[#4A698B]`}
    >
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 text-[11px] font-semibold leading-5 text-muted-foreground">{service.categoryName}</span>
          <PriorityBadge priority={service.defaultPriority} />
        </div>
        <h3 className="mb-2 text-[16px] font-extrabold leading-7 text-foreground">{service.name}</h3>
        <p className="mb-5 text-[13px] leading-7 text-muted-foreground">{service.description || 'بدون توضیحات تکمیلی'}</p>
        <div className="mt-auto grid gap-2.5 rounded-xl border border-border/70 bg-muted/25 p-3.5 text-[12px] leading-6">
          <div className="flex min-w-0 items-start gap-2.5">
            <Building2 className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.7} />
            <div className="min-w-0"><span className="text-muted-foreground">واحد پاسخگو: </span><span className="font-medium text-foreground">{service.department?.name || 'نامشخص'}</span></div>
          </div>
          <div className="flex items-start gap-2.5">
            <Clock className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.7} />
            <div><span className="text-muted-foreground">هدف پاسخ‌گویی: </span><span className="font-medium text-foreground">{service.targetResolutionHours !== undefined ? `تا ${toPersianDigits(service.targetResolutionHours)} ساعت کاری` : 'نامشخص'}</span></div>
          </div>
        </div>
        <Link
          to={`/tickets/new?serviceId=${encodeURIComponent(service.id)}`}
          aria-label={`ثبت درخواست ${service.name}`}
          className={`mt-4 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-[#193B5A] px-4 py-2.5 text-[13px] font-bold !text-white  transition-colors hover:bg-[#28577F] dark:bg-[#345D85] dark:hover:bg-[#426F9C] ${focus}`}
        >
          ثبت درخواست
          <ArrowLeft className="h-4 w-4 shrink-0 transition-transform duration-300 motion-safe:group-hover:-translate-x-1" strokeWidth={1.8} />
        </Link>
      </div>
    </motion.article>
  );
}

export const ServicesPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const reduced = Boolean(useReducedMotion());

  const { data: categories = [], isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['service-categories'],
    queryFn: async () => {
      const res = await api.get('/services/categories');
      return res.data as unknown;
    },
    // Normalize in select so this page does not change the cached API shape for other consumers.
    select: normalizeCategories,
  });

  const allServices = useMemo(() => categories.flatMap((c) => c.services), [categories]);
  const activeCategory = categories.some((c) => c.id === selectedCategory) ? selectedCategory : 'ALL';
  const filteredServices = useMemo(() => {
    const term = normalizeSearch(search);
    return allServices.filter((service) => {
      const matchesCategory = activeCategory === 'ALL' || service.categoryId === activeCategory;
      const matchesSearch = !term || [service.name, service.description || '', service.categoryName, service.department?.name || '']
        .some((value) => normalizeSearch(value).includes(term));
      return matchesCategory && matchesSearch;
    });
  }, [allServices, activeCategory, search]);

  const filters = [{ id: 'ALL', name: 'همه خدمات', icon: undefined, count: allServices.length },
    ...categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, count: c.services.length }))];
  const resetFilters = () => { setSearch(''); setSelectedCategory('ALL'); };

  return (
    <div dir="rtl" className="mx-auto w-full max-w-[1320px] min-w-0 space-y-6 pb-8 sm:space-y-7">
      <motion.header initial={reduced ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : 0.35 }}>
        <Box component="section" className="relative isolate flex min-w-0 flex-col gap-5 overflow-hidden rounded-2xl border border-border bg-gradient-to-l from-[#F8FAFD] to-[#EAF0F6] p-5 shadow-[0_4px_20px_rgba(25,59,90,0.035)] dark:from-[#18283B] dark:to-[#20354D] sm:p-7 lg:px-9">
          <div className="relative min-w-0">
            <p className="mb-2 text-xs font-semibold text-[#526D86] dark:text-[#B4C9DE]">میز خدمت الکترونیکی دانشگاه</p>
            <h1 className="text-[23px] font-extrabold leading-[1.65] tracking-tight text-[#193B5A] dark:text-[#E5F0FC] sm:text-[28px]">چه خدمتی نیاز دارید؟</h1>
            <p className="mt-1 max-w-[590px] text-[13px] leading-7 text-[#526D86] dark:text-[#B4C9DE] sm:text-sm">خدمت مورد نظر خود را پیدا کنید و درخواستتان را به‌صورت الکترونیکی ثبت و پیگیری کنید.</p>
            <div className="relative mt-5 max-w-[580px]">
              <label htmlFor="catalog-search" className="sr-only">جستجوی خدمات دانشگاه</label>
              <Search aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#6483A3]" strokeWidth={1.7} />
              <input id="catalog-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجو در نام یا شرح خدمات..." autoComplete="off" className="h-12 w-full rounded-[14px] border border-[#D4E1EF] bg-white/95 ps-12 pe-11 text-sm text-[#20354D] shadow-[0_2px_8px_rgba(25,59,90,0.035)] outline-none transition-colors placeholder:text-[#778CA3] focus:border-[#87ACD6] focus:ring-4 focus:ring-[#8FB5DF]/20 dark:border-[#3A5573] dark:bg-[#14263B] dark:text-[#E5F0FC] dark:placeholder:text-[#98ACC3] [&::-webkit-search-cancel-button]:hidden" />
              {search && <button type="button" onClick={() => setSearch('')} aria-label="پاک کردن جستجو" className={`absolute end-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted ${focus}`}><X className="h-4 w-4" /></button>}
            </div>
          </div>
        </Box>
      </motion.header>

      {!isLoading && !isError && categories.length > 0 && (
        <section aria-labelledby="catalog-categories">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="catalog-categories" className="text-[15px] font-extrabold text-foreground">دسته‌بندی خدمات</h2>
            <span className="text-xs text-muted-foreground">{toPersianDigits(categories.length)} دسته‌بندی</span>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {filters.map((filter) => {
              const Icon = CATEGORY_ICONS[filter.icon || ''] || Layers;
              const active = activeCategory === filter.id;
              return (
                <motion.button key={filter.id} type="button" aria-pressed={active} onClick={() => setSelectedCategory(filter.id)} whileTap={reduced ? undefined : { scale: 0.99 }} className={`relative flex min-h-[100px] min-w-0 cursor-pointer flex-col items-start gap-2 rounded-xl border p-3.5 text-start transition-[background-color,border-color,box-shadow] duration-200 sm:p-4 ${active ? 'border-[#193B5A] bg-[#193B5A] text-white shadow-sm dark:border-[#527497] dark:bg-[#294762]' : 'border-border bg-card text-foreground hover:border-[#A9BDD1] hover:bg-muted/30'} ${focus}`}>
                  <div className="flex w-full items-center gap-2">
                    <Icon aria-hidden="true" className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-white/85' : 'text-[#607D99] dark:text-[#AEC5DC]'}`} strokeWidth={1.65} />
                    <span className="text-[12px] font-bold leading-6">{filter.name}</span>
                  </div>
                  <span className={`mt-auto text-[11px] ${active ? 'text-white/80' : 'text-muted-foreground'}`}>{toPersianDigits(filter.count)} خدمت</span>
                </motion.button>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="catalog-services" aria-busy={isLoading || isFetching}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 id="catalog-services" className="text-[16px] font-extrabold text-foreground">خدمات قابل درخواست</h2>
            {!isLoading && !isError && <span aria-live="polite" className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">{toPersianDigits(filteredServices.length)} خدمت</span>}
            {isFetching && !isLoading && <LoadingSpinner size="sm" />}
          </div>
          {(search || activeCategory !== 'ALL') && <button type="button" onClick={resetFilters} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-muted ${focus}`}><X className="h-3.5 w-3.5" /> حذف فیلترها</button>}
        </div>
        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2" role="status" aria-label="در حال دریافت خدمات">
            {[0, 1, 2, 3].map((n) => <div key={n} className={`${panel} space-y-3 p-6`}><Skeleton animation={reduced ? false : 'wave'} width="34%" height={22} /><Skeleton animation={reduced ? false : 'wave'} width="55%" height={28} /><Skeleton animation={reduced ? false : 'wave'} width="95%" /><Skeleton animation={reduced ? false : 'wave'} width="75%" /><Skeleton animation={reduced ? false : 'wave'} variant="rounded" height={68} /><Skeleton animation={reduced ? false : 'wave'} variant="rounded" height={44} /></div>)}
          </div>
        ) : isError ? (
          <div className={`${panel} p-6 text-center sm:p-9`} role="alert">
            <EmptyState icon={HelpCircle} title="دریافت خدمات ناموفق بود" description="در دریافت فهرست خدمات مشکلی پیش آمد. لطفاً دوباره تلاش کنید." />
            <button type="button" onClick={() => void refetch()} className={`${secondary} mt-4`}><RefreshCw className="h-4 w-4" /> تلاش مجدد</button>
          </div>
        ) : filteredServices.length === 0 ? (
          <div className={`${panel} p-6 text-center sm:p-9`}>
            <EmptyState icon={HelpCircle} title="خدمتی یافت نشد" description="عبارت جستجو یا دسته‌بندی را تغییر دهید و دوباره تلاش کنید." />
            {(search || activeCategory !== 'ALL') && <button type="button" onClick={resetFilters} className={`${secondary} mt-4`}>نمایش همه خدمات</button>}
          </div>
        ) : (
          <motion.div layout={reduced ? false : 'position'} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:gap-5">
            <AnimatePresence>
              {filteredServices.map((service, index) => <ServiceCard key={service.id} service={service} index={index} reduced={reduced} />)}
            </AnimatePresence>
          </motion.div>
        )}
      </section>
    </div>
  );
};
