import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { api, getErrorMessage } from '@/lib/api';
import { TicketPriority, TicketPriorityLabelsPersian } from '@nit-help/shared';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { LoadingSpinner, EmptyState } from '@/components/ui/empty-state';
import { Settings2, Plus, FolderPlus, Pencil, Search, ChevronDown, RefreshCw, X, AlertCircle, CheckCircle2 } from 'lucide-react';

// Same design tokens as the management pages; no additional stylesheet.
const PANEL = 'min-w-0 rounded-[14px] border border-border bg-card shadow-[0_3px_15px_rgba(23,59,99,0.035)]';
const HEADING = 'font-extrabold text-[#142B49] dark:text-[#EDF4FC]';
const LABEL = 'block text-[12px] font-semibold leading-6 text-[#40536D] dark:text-[#C3D0E0]';
const FIELD = 'block w-full min-w-0 rounded-[8px] border border-[#D5DFEA] bg-card px-3 text-foreground placeholder:text-[#8493A5] outline-none transition-colors hover:border-[#A9BED4] focus:border-[#4388D6] focus:ring-[3px] focus:ring-[#4388D6]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#35465C] dark:hover:border-[#587697] dark:focus:border-[#79A9DD] dark:placeholder:text-[#9AAABE]';
const FIELD_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '13px', fontWeight: 400, lineHeight: '20px' };
const BUTTON_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '12px', fontWeight: 600, lineHeight: '20px' };
const BUTTON = 'inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[8px] px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BUTTON} min-h-[42px] bg-[#173B63] px-4 text-white hover:bg-[#245488] dark:bg-[#245488] dark:hover:bg-[#31679D]`;
const SECONDARY = `${BUTTON} border border-border bg-card text-[#40536D] hover:border-[#A9BED4] hover:bg-muted dark:text-[#C3D0E0]`;
const PRIORITY_STYLE: Record<string, string> = {
  LOW: 'border-[#CFE5D9] bg-[#F0F8F3] text-[#426B57] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]',
  NORMAL: 'border-[#D0DFF3] bg-[#EFF5FD] text-[#416696] dark:border-[#3B5272] dark:bg-[#21344D] dark:text-[#BBD3F3]',
  HIGH: 'border-[#F0DFC2] bg-[#FFF6E7] text-[#805923] dark:border-[#645137] dark:bg-[#3C3020] dark:text-[#F1D4A4]',
  URGENT: 'border-[#F0D3DC] bg-[#FDF0F4] text-[#934D67] dark:border-[#684355] dark:bg-[#412B36] dark:text-[#F2BDD0]',
};
const numberFormat = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 });
const fmt = (n: number) => numberFormat.format(n);
const PRIORITIES = Object.values(TicketPriority);
type Mode = 'category' | 'create' | 'edit';
type StatusFilter = 'all' | 'active' | 'inactive';
type Option = { value: string; label: string };
type Department = { id: string; name: string };
type Specialist = { id: string; fullName: string; departmentName?: string | null };
type Assignment = { userId: string; fullName?: string | null };
type Service = { id: string; name: string; description?: string | null; categoryId: string; departmentId: string; department?: { name?: string | null } | null; defaultPriority: TicketPriority; targetResolutionHours: number; isActive: boolean; specialists: Assignment[] };
type Category = { id: string; name: string; description?: string | null; services: Service[] };
type ServiceForm = { name: string; description: string; categoryId: string; departmentId: string; defaultPriority: TicketPriority; targetHours: string; isActive: boolean; specialistIds: string[] };
type CategoryForm = { name: string; description: string };
type SaveRequest = { mode: 'category'; form: CategoryForm } | { mode: 'create' | 'edit'; form: ServiceForm; id?: string };
const emptyService = (): ServiceForm => ({ name: '', description: '', categoryId: '', departmentId: '', defaultPriority: TicketPriority.NORMAL, targetHours: '24', isActive: true, specialistIds: [] });
const emptyCategory = (): CategoryForm => ({ name: '', description: '' });
const record = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): string => typeof value === 'string' ? value : '';
function list(payload: unknown, key: string): unknown[] {
  let value = payload;
  for (let depth = 0; depth < 5; depth += 1) {
    if (Array.isArray(value)) return value;
    const obj = record(value);
    if (!obj) break;
    value = obj.data ?? obj.items ?? obj[key] ?? obj.results;
  }
  throw new Error('ساختار پاسخ فهرست معتبر نیست.');
}
function requiredRecord(value: unknown): Record<string, unknown> {
  const obj = record(value);
  if (!obj) throw new Error('ساختار اطلاعات دریافتی معتبر نیست.');
  return obj;
}
function requiredText(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('شناسه یا عنوان اطلاعات دریافتی معتبر نیست.');
  return value;
}
function parseCategories(payload: unknown): Category[] {
  return list(payload, 'categories').map(value => {
    const c = requiredRecord(value);
    const id = requiredText(c.id);
    const services = (c.services == null ? [] : list(c.services, 'services')).map(value => {
      const s = requiredRecord(value);
      const priority = s.defaultPriority as TicketPriority;
      if (!PRIORITIES.includes(priority) || typeof s.isActive !== 'boolean') throw new Error('وضعیت یا اولویت خدمت معتبر نیست.');
      const hours = typeof s.targetResolutionHours === 'number' || (typeof s.targetResolutionHours === 'string' && s.targetResolutionHours.trim()) ? Number(s.targetResolutionHours) : NaN;
      if (!Number.isFinite(hours) || hours < 1) throw new Error('زمان هدف خدمت معتبر نیست.');
      const specialists = (s.specialists == null ? [] : list(s.specialists, 'specialists')).map(value => {
        const sp = requiredRecord(value);
        return { userId: requiredText(sp.userId), fullName: text(sp.fullName) };
      });
      return { id: requiredText(s.id), name: requiredText(s.name), description: text(s.description), categoryId: text(s.categoryId) || id, departmentId: text(s.departmentId), department: { name: text(record(s.department)?.name) }, defaultPriority: priority, targetResolutionHours: hours, isActive: s.isActive, specialists };
    });
    return { id, name: requiredText(c.name), description: text(c.description), services };
  });
}
function parseDepartments(payload: unknown): Department[] {
  return list(payload, 'departments').map(value => { const d = requiredRecord(value); return { id: requiredText(d.id), name: requiredText(d.name) }; });
}
function parseSpecialists(payload: unknown): Specialist[] {
  return list(payload, 'specialists').map(value => { const sp = requiredRecord(value); return { id: requiredText(sp.id), fullName: requiredText(sp.fullName), departmentName: text(sp.departmentName) }; });
}
function normalize(value: string) { return value.toLocaleLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim(); }
function filterCategories(categories: Category[], search: string, categoryId: string, status: StatusFilter) {
  const term = normalize(search);
  return categories.filter(c => !categoryId || c.id === categoryId).map(c => {
    const categoryMatches = normalize(`${c.name} ${c.description ?? ''}`).includes(term);
    const services = c.services.filter(s => {
      const serviceMatches = normalize([s.name, s.description ?? '', s.department?.name ?? '', ...s.specialists.map(sp => sp.fullName ?? '')].join(' ')).includes(term);
      return (categoryMatches || serviceMatches) && (status === 'all' || s.isActive === (status === 'active'));
    });
    return { ...c, services, visible: services.length > 0 || (categoryMatches && status === 'all' && c.services.length === 0) };
  }).filter(c => c.visible);
}
function validateService(form: ServiceForm, mode: 'create' | 'edit'): string | null {
  if (!form.name.trim()) return 'نام خدمت را وارد کنید.';
  if (!form.categoryId || !form.departmentId) return 'دسته‌بندی و واحد پاسخگو را مشخص کنید.';
  const hours = Number(form.targetHours);
  if (!form.targetHours.trim() || !Number.isInteger(hours) || hours < 1) return 'زمان هدف را به صورت عدد صحیح مثبت وارد کنید.';
  if ((mode === 'create' || form.isActive) && form.specialistIds.length === 0) return 'هر خدمت فعال باید حداقل یک کارشناس مسئول فعال داشته باشد.';
  return null;
}
function Field({ className = '', style, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${FIELD} h-[42px] ${className}`} style={{ ...FIELD_TEXT, ...style }} />;
}
function SelectField({ options, className = '', style, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: Option[] }) {
  return <div className="relative min-w-0"><select {...props} className={`${FIELD} h-[42px] cursor-pointer appearance-none ${className}`} style={{ ...FIELD_TEXT, paddingInlineEnd: 36, ...style }}>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select><ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718198]" strokeWidth={1.7} /></div>;
}
function FormField({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><label htmlFor={id} className={LABEL}>{label}</label>{children}</div>;
}
function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[9px] border border-destructive/20 bg-destructive/5 px-3.5 py-3 text-xs leading-6 text-destructive"><span className="flex min-w-0 items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{message}</span>{onRetry && <button type="button" className={SECONDARY} style={BUTTON_TEXT} onClick={onRetry}>تلاش مجدد</button>}</div>;
}
function StatusBadge({ active }: { active: boolean }) {
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold ${active ? 'border-[#C6E2D4] bg-[#EDF7F1] text-[#356B53] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]' : 'border-border bg-muted text-muted-foreground'}`}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#55A581]' : 'bg-[#94A3B8]'}`} />{active ? 'فعال' : 'غیرفعال'}</span>;
}

export const ServicesManagementPage: React.FC = () => {
  const client = useQueryClient();
  const reduced = useReducedMotion();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mode, setMode] = useState<Mode | null>(null);
  const [editing, setEditing] = useState<Service | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(emptyCategory);
  const [form, setForm] = useState<ServiceForm>(emptyService);
  const [specialistSearch, setSpecialistSearch] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const categoriesQuery = useQuery({ queryKey: ['admin-categories-services'], queryFn: async () => parseCategories((await api.get('/services/categories?includeInactive=true')).data) });
  const departmentsQuery = useQuery({ queryKey: ['admin-dept-options'], queryFn: async () => parseDepartments((await api.get('/departments')).data) });
  const specialistsQuery = useQuery({ queryKey: ['admin-specialists-options'], queryFn: async () => parseSpecialists((await api.get('/users/specialists')).data) });
  const categories = categoriesQuery.data ?? [];
  const departments = departmentsQuery.data ?? [];
  const specialists = specialistsQuery.data ?? [];
  const services = categories.flatMap(c => c.services);
  const activeCount = services.filter(s => s.isActive).length;
  const filtered = filterCategories(categories, search, categoryFilter, statusFilter);
  const filteredCount = filtered.reduce((sum, c) => sum + c.services.length, 0);
  const hasFilters = Boolean(search || categoryFilter || statusFilter !== 'all');
  const clearFilters = () => { setSearch(''); setCategoryFilter(''); setStatusFilter('all'); };
  const reset = () => { setForm(emptyService()); setCategoryForm(emptyCategory()); setEditing(null); setSpecialistSearch(''); setFormError(null); };
  const closeForm = () => { setMode(null); reset(); };
  const openCategory = () => { reset(); setMode('category'); };
  const openCreate = (id = categoryFilter) => { reset(); setForm({ ...emptyService(), categoryId: id }); setMode('create'); };
  const openEdit = (s: Service) => { reset(); setEditing(s); setForm({ name: s.name, description: s.description ?? '', categoryId: s.categoryId, departmentId: s.departmentId, defaultPriority: s.defaultPriority, targetHours: String(s.targetResolutionHours), isActive: s.isActive, specialistIds: [...new Set(s.specialists.map(sp => sp.userId))] }); setMode('edit'); };
  const update = <K extends keyof ServiceForm,>(key: K, value: ServiceForm[K]) => setForm(previous => ({ ...previous, [key]: value }));
  const toggleSpecialist = (id: string) => setForm(previous => ({ ...previous, specialistIds: previous.specialistIds.includes(id) ? previous.specialistIds.filter(item => item !== id) : [...previous.specialistIds, id] }));
  const save = useMutation({
    mutationFn: async (request: SaveRequest) => {
      if (request.mode === 'category') return (await api.post('/services/categories', { name: request.form.name.trim(), description: request.form.description.trim() || undefined, icon: 'Folder' })).data;
      const f = request.form;
      const payload = { name: f.name.trim(), description: f.description.trim() || undefined, categoryId: f.categoryId, departmentId: f.departmentId, defaultPriority: f.defaultPriority, targetResolutionHours: Number(f.targetHours), specialistIds: f.specialistIds };
      if (request.mode === 'create') return (await api.post('/services', payload)).data;
      if (!request.id) throw new Error('شناسه خدمت مشخص نیست.');
      return (await api.patch(`/services/${request.id}`, { ...payload, isActive: f.isActive })).data;
    },
    onSuccess: (_data, request) => {
      closeForm();
      setNotice(request.mode === 'category' ? 'دسته‌بندی جدید ایجاد شد.' : request.mode === 'create' ? 'خدمت جدید با موفقیت ایجاد شد.' : 'تغییرات خدمت ذخیره شد.');
      void client.invalidateQueries({ queryKey: ['admin-categories-services'] });
      void client.invalidateQueries({ queryKey: ['service-categories'] });
      void client.invalidateQueries({ queryKey: ['available-services'] });
    },
    onError: error => setFormError(getErrorMessage(error)),
  });
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mode || save.isPending) return;
    setFormError(null);
    if (mode === 'category') {
      if (!categoryForm.name.trim()) { setFormError('نام دسته‌بندی را وارد کنید.'); return; }
      save.mutate({ mode, form: { ...categoryForm } }); return;
    }
    const error = validateService(form, mode);
    if (error) { setFormError(error); return; }
    if (!categoriesQuery.data || !departmentsQuery.data || !specialistsQuery.data) { setFormError('ابتدا اطلاعات دسته‌بندی‌ها، واحدها و کارشناسان را دریافت کنید.'); return; }
    if (!categories.some(c => c.id === form.categoryId) || !departments.some(d => d.id === form.departmentId)) { setFormError('دسته‌بندی یا واحد پاسخگو در فهرست موجود نیست.'); return; }
    if ((mode === 'create' || form.isActive) && !form.specialistIds.some(id => specialists.some(sp => sp.id === id))) { setFormError('حداقل یک کارشناس از فهرست کارشناسان فعال انتخاب کنید.'); return; }
    save.mutate({ mode, form: { ...form, specialistIds: [...form.specialistIds] }, id: editing?.id });
  };
  const refresh = () => { void categoriesQuery.refetch(); void departmentsQuery.refetch(); void specialistsQuery.refetch(); };
  const fetching = categoriesQuery.isFetching || departmentsQuery.isFetching || specialistsQuery.isFetching;
  const optionsReady = Boolean(categoriesQuery.data && departmentsQuery.data && specialistsQuery.data);
  const optionErrors = departmentsQuery.isError || specialistsQuery.isError || categoriesQuery.isError;
  const specialistTerm = normalize(specialistSearch);
  const visibleSpecialists = specialists.filter(sp => normalize(`${sp.fullName} ${sp.departmentName ?? ''}`).includes(specialistTerm));
  const unavailableAssignments = form.specialistIds.filter(id => !specialists.some(sp => sp.id === id));
  const categoryOptions = [{ value: '', label: 'انتخاب دسته‌بندی' }, ...categories.map(c => ({ value: c.id, label: c.name }))];
  const departmentOptions = [{ value: '', label: 'انتخاب واحد پاسخگو' }, ...departments.map(d => ({ value: d.id, label: d.name }))];
  if (form.categoryId && !categories.some(c => c.id === form.categoryId)) categoryOptions.push({ value: form.categoryId, label: 'دسته‌بندی فعلی (در فهرست نیست)' });
  if (form.departmentId && !departments.some(d => d.id === form.departmentId)) departmentOptions.push({ value: form.departmentId, label: 'واحد فعلی (در فهرست نیست)' });
  const entrance = (index: number) => ({ initial: reduced ? false as const : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: reduced ? 0 : 0.26, delay: reduced ? 0 : Math.min(index * 0.045, 0.22) } });

  return (
    <div dir="rtl" className="space-y-5 pb-5 sm:space-y-6">
      <motion.header {...entrance(0)} className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#173B63] text-white shadow-[0_4px_12px_rgba(23,59,99,0.14)] dark:bg-[#245488]"><Settings2 className="h-5 w-5" strokeWidth={1.8} /></div><div><h1 className={`${HEADING} text-lg sm:text-xl`}>مدیریت دسته‌بندی‌ها و خدمات</h1><p className="mt-1 text-xs leading-6 text-muted-foreground">تعریف خدمات، تخصیص واحد و کارشناسان و تنظیم زمان هدف رسیدگی</p></div></div>
        <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={openCategory} className={`${SECONDARY} min-h-[42px]`} style={BUTTON_TEXT}><FolderPlus className="h-4 w-4" strokeWidth={1.7} />دسته‌بندی جدید</button><button type="button" onClick={() => openCreate()} className={PRIMARY} style={BUTTON_TEXT}><Plus className="h-4 w-4" />خدمت جدید</button></div>
      </motion.header>
      {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-[9px] border border-[#C6E2D4] bg-[#EDF7F1] px-4 py-3 text-xs text-[#356B53] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]"><span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" />{notice}</span><button type="button" aria-label="بستن پیام" onClick={() => setNotice(null)} className="cursor-pointer rounded p-1 focus-visible:outline-2"><X className="h-4 w-4" /></button></div>}
      <motion.section {...entrance(1)} aria-label="خلاصه خدمات" className={`${PANEL} grid grid-cols-2 divide-y divide-border sm:grid-cols-4 sm:divide-y-0`}>
        {[{ label: 'دسته‌بندی‌ها', value: categories.length }, { label: 'کل خدمات', value: services.length }, { label: 'خدمات فعال', value: activeCount }, { label: 'خدمات غیرفعال', value: services.length - activeCount }].map((m, i) => <div key={m.label} className={`px-4 py-4 sm:px-5 sm:py-5 ${i % 2 ? 'border-s border-border' : ''} ${i === 2 ? 'sm:border-s sm:border-border' : ''}`}><p className="text-xs font-medium text-muted-foreground">{m.label}</p><p className={`${HEADING} mt-2 text-[28px] leading-none tabular-nums`}>{categoriesQuery.isLoading ? '…' : categoriesQuery.data ? fmt(m.value) : '—'}</p></div>)}
      </motion.section>
      <motion.section {...entrance(2)} aria-label="جستجو و فیلتر خدمات" className={`${PANEL} p-4 sm:p-5`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className={`${HEADING} text-sm`}>جستجو و فیلتر</h2>{hasFilters && <button type="button" onClick={clearFilters} style={BUTTON_TEXT} className="inline-flex cursor-pointer items-center gap-1 text-[#245EA8] hover:underline dark:text-[#B2D3F8]"><X className="h-3.5 w-3.5" />پاک کردن فیلترها</button>}</div>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto]">
          <FormField id="service-search" label="جستجو"><div className="relative"><Field id="service-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="نام خدمت، واحد یا کارشناس..." style={{ paddingInlineStart: 38 }} /><Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8493A5]" strokeWidth={1.7} /></div></FormField>
          <FormField id="service-category-filter" label="دسته‌بندی"><SelectField id="service-category-filter" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} options={[{ value: '', label: 'همه دسته‌بندی‌ها' }, ...categories.map(c => ({ value: c.id, label: c.name }))]} /></FormField>
          <FormField id="service-status-filter" label="وضعیت"><SelectField id="service-status-filter" value={statusFilter} onChange={e => setStatusFilter(e.target.value as StatusFilter)} options={[{ value: 'all', label: 'همه وضعیت‌ها' }, { value: 'active', label: 'فعال' }, { value: 'inactive', label: 'غیرفعال' }]} /></FormField>
          <button type="button" onClick={refresh} disabled={fetching} className={`${SECONDARY} min-h-[42px]`} style={BUTTON_TEXT}><RefreshCw className={`h-4 w-4 ${fetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />به‌روزرسانی</button>
        </div>
      </motion.section>
      <section aria-label="فهرست خدمات" aria-busy={categoriesQuery.isLoading} className="space-y-4">
        <div className="flex items-center justify-between gap-3"><h2 className={`${HEADING} text-sm`}>خدمات میز خدمت</h2>{categoriesQuery.data && <span className="text-xs text-muted-foreground">{fmt(filteredCount)} از {fmt(services.length)} خدمت</span>}</div>
        {categoriesQuery.isError && <ErrorNotice message="دریافت فهرست خدمات ناموفق بود." onRetry={() => { void categoriesQuery.refetch(); }} />}
        {categoriesQuery.isLoading ? <div className={`${PANEL} flex min-h-[200px] items-center justify-center`}><LoadingSpinner /></div> : categoriesQuery.data && filtered.length === 0 ? <div className={`${PANEL} p-6`}><EmptyState title={hasFilters ? 'نتیجه‌ای یافت نشد' : 'دسته‌بندی خدمتی ثبت نشده است'} description={hasFilters ? 'عبارت جستجو یا فیلترها را تغییر دهید.' : 'برای شروع یک دسته‌بندی ایجاد کنید.'} /><div className="mt-3 flex justify-center"><button type="button" className={SECONDARY} style={BUTTON_TEXT} onClick={hasFilters ? clearFilters : openCategory}>{hasFilters ? 'پاک کردن فیلترها' : 'ایجاد دسته‌بندی'}</button></div></div> : filtered.map((category, index) => (
          <motion.article key={category.id} {...entrance(index)} className={`${PANEL} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-[#F7F9FC] px-4 py-4 dark:bg-[#19273A] sm:px-5">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2.5"><span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[#245EA8]" /><h3 className={`${HEADING} text-sm sm:text-base`}>{category.name}</h3><span className="rounded-[6px] border border-[#D0DFF0] bg-[#EDF4FD] px-2 py-0.5 text-[11px] font-semibold text-[#24548A] dark:border-[#385574] dark:bg-[#203B5B] dark:text-[#B2D3F8]">{fmt(category.services.length)} خدمت</span></div>{category.description && <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{category.description}</p>}</div>
              <button type="button" onClick={() => openCreate(category.id)} className={SECONDARY} style={BUTTON_TEXT}><Plus className="h-3.5 w-3.5" />افزودن خدمت</button>
            </div>
            {category.services.length === 0 ? <p className="px-5 py-7 text-center text-xs text-muted-foreground">هنوز خدمتی در این دسته‌بندی ثبت نشده است.</p> : <div className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-2 sm:p-5">
              {category.services.map(s => <div key={s.id} className="group flex min-w-0 flex-col rounded-[11px] border border-border bg-card transition-[border-color,box-shadow] duration-200 hover:border-[#B0C7DE] hover:shadow-[0_5px_18px_rgba(23,59,99,0.06)] dark:hover:border-[#486688]">
                <div className="flex flex-1 flex-col p-4"><div className="flex flex-wrap items-center gap-2"><StatusBadge active={s.isActive} /><span className={`rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold ${PRIORITY_STYLE[s.defaultPriority] ?? 'border-border bg-muted text-muted-foreground'}`}>اولویت {TicketPriorityLabelsPersian[s.defaultPriority] ?? s.defaultPriority}</span></div><h4 className={`${HEADING} mt-3 break-words text-sm leading-7`}>{s.name}</h4><p className="mt-1 min-h-[44px] break-words text-[12px] leading-[22px] text-muted-foreground">{s.description?.trim() || 'شرح خدمتی ثبت نشده است.'}</p>
                  <div className="mt-4 grid grid-cols-2 rounded-[8px] border border-border bg-[#F7F9FC] py-3 dark:bg-[#19273A]"><div className="min-w-0 px-3"><p className="text-[11px] text-muted-foreground">واحد پاسخگو</p><p className="mt-1.5 break-words text-xs font-semibold leading-6 text-foreground">{s.department?.name || 'نامشخص'}</p></div><div className="min-w-0 border-s border-border px-3"><p className="text-[11px] text-muted-foreground">هدف پاسخ‌گویی</p><p className="mt-1.5 text-xs font-bold leading-6 text-[#245EA8] dark:text-[#B2D3F8]"><span className="text-base tabular-nums">{fmt(s.targetResolutionHours)}</span> ساعت کاری</p></div></div>
                  <div className="mt-3 flex flex-1 flex-col gap-1.5"><p className="text-[11px] font-medium text-muted-foreground">کارشناسان مسئول ({fmt(s.specialists.length)})</p><p className="break-words text-xs leading-6 text-foreground">{s.specialists.length ? s.specialists.map(sp => sp.fullName || 'نامشخص').join('، ') : 'تعیین نشده'}</p></div>
                </div><div className="border-t border-border px-4 py-3"><button type="button" onClick={() => openEdit(s)} className={`${SECONDARY} w-full justify-between`} style={BUTTON_TEXT} aria-label={`ویرایش ${s.name}`}><span>ویرایش مشخصات خدمت</span><Pencil className="h-3.5 w-3.5" strokeWidth={1.7} /></button></div>
              </div>)}
            </div>}
          </motion.article>
        ))}
      </section>
      <Dialog open={mode !== null} onOpenChange={open => { if (!open && !save.isPending) closeForm(); }}>
        <DialogHeader>
          <DialogTitle>{mode === 'category' ? 'ایجاد دسته‌بندی جدید' : mode === 'edit' ? 'ویرایش مشخصات خدمت' : 'افزودن خدمت جدید'}</DialogTitle>
          <DialogDescription>{mode === 'category' ? 'خدمات مرتبط را در یک دسته‌بندی سازمان‌دهی کنید.' : 'اطلاعات خدمت، واحد پاسخگو و مسئولان رسیدگی را مشخص کنید.'}</DialogDescription>
        </DialogHeader>
        <form dir="rtl" onSubmit={submit} className="space-y-4">
          <div className="max-h-[60vh] space-y-4 overflow-y-auto px-1 pb-1">
            {formError && <ErrorNotice message={formError} />}
            {mode !== 'category' && optionErrors && <ErrorNotice message="دریافت اطلاعات مورد نیاز فرم ناموفق بود." onRetry={refresh} />}
            <fieldset disabled={save.isPending} className="min-w-0 space-y-5">
              {mode === 'category' ? <div className="space-y-3">
                <FormField id="category-name" label="نام دسته‌بندی *"><Field id="category-name" value={categoryForm.name} onChange={e => setCategoryForm(p => ({ ...p, name: e.target.value }))} placeholder="مثلاً خدمات آموزشی" required /></FormField>
                <FormField id="category-description" label="شرح دسته‌بندی"><textarea id="category-description" rows={3} value={categoryForm.description} onChange={e => setCategoryForm(p => ({ ...p, description: e.target.value }))} placeholder="شرح کوتاهی از خدمات این دسته‌بندی..." className={`${FIELD} min-h-[90px] resize-y py-2.5`} style={FIELD_TEXT} /></FormField>
              </div> : <>
                <div className="space-y-3">
                  <h3 className={`${HEADING} border-b border-border pb-2 text-xs`}>اطلاعات خدمت</h3>
                  <FormField id="managed-service-name" label="نام خدمت *"><Field id="managed-service-name" value={form.name} onChange={e => update('name', e.target.value)} placeholder="نام قابل نمایش در کاتالوگ" required /></FormField>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FormField id="managed-service-category" label="دسته‌بندی *"><SelectField id="managed-service-category" value={form.categoryId} onChange={e => update('categoryId', e.target.value)} options={categoryOptions} required /></FormField>
                    <FormField id="managed-service-dept" label="واحد پاسخگو *"><SelectField id="managed-service-dept" value={form.departmentId} onChange={e => update('departmentId', e.target.value)} options={departmentOptions} required /></FormField>
                  </div>
                  <FormField id="managed-service-description" label="شرح و راهنمای ثبت درخواست"><textarea id="managed-service-description" rows={3} value={form.description} onChange={e => update('description', e.target.value)} placeholder="توضیحات لازم برای متقاضیان خدمت..." className={`${FIELD} min-h-[90px] resize-y py-2.5`} style={FIELD_TEXT} /></FormField>
                </div>
                <div className="space-y-3">
                  <h3 className={`${HEADING} border-b border-border pb-2 text-xs`}>تنظیمات رسیدگی (SLA)</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FormField id="managed-service-priority" label="اولویت پیش‌فرض"><SelectField id="managed-service-priority" value={form.defaultPriority} onChange={e => update('defaultPriority', e.target.value as TicketPriority)} options={PRIORITIES.map(p => ({ value: p, label: TicketPriorityLabelsPersian[p] ?? p }))} /></FormField>
                    <FormField id="managed-service-hours" label="زمان هدف (ساعت کاری) *"><Field id="managed-service-hours" type="number" min="1" step="1" inputMode="numeric" value={form.targetHours} onChange={e => update('targetHours', e.target.value)} required /></FormField>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2"><h3 className={`${HEADING} text-xs`}>کارشناسان مسئول</h3><span className="text-[11px] font-semibold text-[#245EA8] dark:text-[#B2D3F8]">{fmt(form.specialistIds.length)} نفر انتخاب شده</span></div>
                  <p className="text-[11px] leading-5 text-muted-foreground">برای هر خدمت فعال، انتخاب حداقل یک کارشناس مسئول فعال الزامی است.</p>
                  <div className="overflow-hidden rounded-[9px] border border-border">
                    <div className="relative border-b border-border p-2.5"><Field type="search" aria-label="جستجوی کارشناس" placeholder="جستجو در نام یا واحد کارشناس..." value={specialistSearch} onChange={e => setSpecialistSearch(e.target.value)} style={{ paddingInlineStart: 34 }} /><Search aria-hidden="true" className="pointer-events-none absolute start-5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8493A5]" /></div>
                    <div className="max-h-[190px] divide-y divide-border overflow-y-auto">
                      {specialistsQuery.isLoading ? <div className="p-4"><LoadingSpinner /></div> : visibleSpecialists.length === 0 ? <p className="p-4 text-center text-xs text-muted-foreground">{specialistsQuery.isError ? 'فهرست کارشناسان در دسترس نیست.' : 'کارشناسی یافت نشد.'}</p> : visibleSpecialists.map(sp => <label key={sp.id} className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors ${form.specialistIds.includes(sp.id) ? 'bg-[#EDF4FD] dark:bg-[#203B5B]' : 'hover:bg-muted/50'}`}><input type="checkbox" checked={form.specialistIds.includes(sp.id)} onChange={() => toggleSpecialist(sp.id)} className="h-4 w-4 shrink-0 accent-[#245EA8]" /><span className="min-w-0 flex-1"><span className="block break-words text-xs font-semibold text-foreground">{sp.fullName}</span>{sp.departmentName && <span className="mt-0.5 block text-[11px] text-muted-foreground">{sp.departmentName}</span>}</span></label>)}
                    </div>
                    {specialistsQuery.data && unavailableAssignments.length > 0 && <div className="space-y-2 border-t border-border bg-muted/40 p-3"><p className="text-[11px] leading-5 text-muted-foreground">کارشناسان قبلاً تخصیص‌یافته که در فهرست فعال فعلی نیستند:</p>{unavailableAssignments.map(id => <label key={id} className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked onChange={() => toggleSpecialist(id)} className="h-4 w-4 accent-[#245EA8]" /><span className="break-all">{editing?.specialists.find(sp => sp.userId === id)?.fullName || id}</span></label>)}</div>}
                  </div>
                </div>
                {mode === 'edit' && <div className="space-y-3"><h3 className={`${HEADING} border-b border-border pb-2 text-xs`}>وضعیت انتشار</h3><div className="flex items-center justify-between gap-4 rounded-[9px] border border-border bg-[#F7F9FC] p-3.5 dark:bg-[#19273A]"><div className="min-w-0"><label htmlFor="managed-service-active" className={LABEL}>نمایش در کاتالوگ خدمات</label><p className="mt-1 text-[11px] leading-5 text-muted-foreground">خدمت فعال و برای ثبت درخواست قابل انتخاب باشد.</p></div><label className="relative inline-flex shrink-0 cursor-pointer items-center"><input id="managed-service-active" type="checkbox" role="switch" checked={form.isActive} onChange={e => update('isActive', e.target.checked)} className="peer sr-only" /><span aria-hidden="true" className="relative h-6 w-11 rounded-full bg-[#A6B4C4] transition-colors peer-checked:bg-[#245EA8] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#4388D6]"><span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-[left] motion-reduce:transition-none ${form.isActive ? 'left-[23px]' : 'left-[3px]'}`} /></span></label></div></div>}
              </>}
            </fieldset>
          </div>
          <DialogFooter>
            <button type="button" disabled={save.isPending} onClick={closeForm} className={SECONDARY} style={BUTTON_TEXT}>انصراف</button>
            <button type="submit" disabled={save.isPending || (mode !== 'category' && !optionsReady)} className={PRIMARY} style={BUTTON_TEXT}>{save.isPending && <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" />}{save.isPending ? 'در حال ذخیره...' : mode === 'category' ? 'ثبت دسته‌بندی' : mode === 'edit' ? 'ذخیره تغییرات' : 'ایجاد خدمت'}</button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};
