import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { api, getErrorMessage } from '@/lib/api';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { LoadingSpinner, EmptyState } from '@/components/ui/empty-state';
import { Building2, Plus, Pencil, Search, ChevronDown, RefreshCw, X, AlertCircle, CheckCircle2 } from 'lucide-react';

// Keep the same design language as DashboardPage and UsersManagementPage.
const PANEL = 'min-w-0 rounded-[14px] border border-border bg-card shadow-[0_3px_15px_rgba(23,59,99,0.035)]';
const HEADING = 'font-extrabold text-[#142B49] dark:text-[#EDF4FC]';
const LABEL = 'block text-[12px] font-semibold leading-6 text-[#40536D] dark:text-[#C3D0E0]';
const FIELD = 'block w-full min-w-0 rounded-[8px] border border-[#D5DFEA] bg-card px-3 text-foreground placeholder:text-[#8493A5] outline-none transition-colors hover:border-[#A9BED4] focus:border-[#4388D6] focus:ring-[3px] focus:ring-[#4388D6]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#35465C] dark:hover:border-[#587697] dark:focus:border-[#79A9DD] dark:placeholder:text-[#9AAABE]';
const FIELD_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '13px', fontWeight: 400, lineHeight: '20px' };
const BUTTON_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '12px', fontWeight: 600, lineHeight: '20px' };
const BUTTON = 'inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[8px] px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BUTTON} min-h-[42px] bg-[#173B63] px-4 text-white hover:bg-[#245488] dark:bg-[#245488] dark:hover:bg-[#31679D]`;
const SECONDARY = `${BUTTON} border border-border bg-card text-[#40536D] hover:border-[#A9BED4] hover:bg-muted dark:text-[#C3D0E0]`;
const numberFormat = new Intl.NumberFormat('fa-IR');

type Department = { id: string; name: string; code: string; description?: string | null; isActive: boolean; membersCount?: number | string | null; servicesCount?: number | string | null; openTicketsCount?: number | string | null };
type DepartmentForm = { name: string; code: string; description: string; isActive: boolean };
type Mode = 'create' | 'edit';
type StatusFilter = 'all' | 'active' | 'inactive';
const emptyForm = (): DepartmentForm => ({ name: '', code: '', description: '', isActive: true });

function parseDepartments(payload: unknown): Department[] {
  let value = payload;
  for (let depth = 0; depth < 5; depth += 1) {
    if (Array.isArray(value)) {
      if (!value.every(item => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.code === 'string' && typeof item.isActive === 'boolean' && (item.description == null || typeof item.description === 'string'))) {
        throw new Error('ساختار اطلاعات دپارتمان‌ها معتبر نیست.');
      }
      return value as Department[];
    }
    if (!value || typeof value !== 'object') break;
    const record = value as Record<string, unknown>;
    value = record.data ?? record.items ?? record.departments ?? record.results;
  }
  throw new Error('ساختار فهرست دپارتمان‌ها معتبر نیست.');
}
function count(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : null;
}
const formatCount = (value: unknown) => { const n = count(value); return n === null ? '—' : numberFormat.format(n); };
function searchText(value: string) {
  return value.toLocaleLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim();
}
function Field({ className = '', style, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${FIELD} h-[42px] ${className}`} style={{ ...FIELD_TEXT, ...style }} />;
}
function FormField({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><label htmlFor={id} className={LABEL}>{label}</label>{children}</div>;
}
function StatusBadge({ active }: { active: boolean }) {
  return <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold ${active ? 'border-[#C6E2D4] bg-[#EDF7F1] text-[#356B53] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]' : 'border-border bg-muted text-muted-foreground'}`}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#55A581]' : 'bg-[#94A3B8]'}`} />{active ? 'فعال' : 'غیرفعال'}</span>;
}
function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[9px] border border-destructive/20 bg-destructive/5 px-3.5 py-3 text-xs leading-6 text-destructive"><div className="flex min-w-0 items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /><span>{message}</span></div>{onRetry && <button type="button" className={SECONDARY} style={BUTTON_TEXT} onClick={onRetry}>تلاش مجدد</button>}</div>;
}

export const DepartmentsManagementPage: React.FC = () => {
  const queryClient = useQueryClient();
  const reduced = useReducedMotion();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [mode, setMode] = useState<Mode | null>(null);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [form, setForm] = useState<DepartmentForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['departments-list'],
    queryFn: async () => parseDepartments((await api.get('/departments')).data),
  });
  const departments = departmentsQuery.data ?? [];
  const activeCount = departments.filter(d => d.isActive).length;
  const term = searchText(search);
  const filtered = departments.filter(d => {
    const matchesText = !term || [d.name, d.code, d.description ?? ''].some(value => searchText(value).includes(term));
    return matchesText && (status === 'all' || d.isActive === (status === 'active'));
  });
  const clearFilters = () => { setSearch(''); setStatus('all'); };
  const closeForm = () => { setMode(null); setEditingDept(null); setForm(emptyForm()); setFormError(null); };
  const openCreate = () => { setEditingDept(null); setForm(emptyForm()); setFormError(null); setMode('create'); };
  const openEdit = (d: Department) => { setEditingDept(d); setForm({ name: d.name, code: d.code, description: d.description ?? '', isActive: d.isActive }); setFormError(null); setMode('edit'); };
  const updateForm = <K extends keyof DepartmentForm,>(key: K, value: DepartmentForm[K]) => setForm(previous => ({ ...previous, [key]: value }));

  const saveMutation = useMutation({
    mutationFn: async ({ action, values, id }: { action: Mode; values: DepartmentForm; id?: string }) => {
      const payload = { name: values.name.trim(), description: values.description.trim() || undefined };
      if (action === 'create') return (await api.post('/departments', { ...payload, code: values.code.trim() })).data;
      if (!id) throw new Error('شناسه دپارتمان مشخص نیست.');
      return (await api.patch(`/departments/${id}`, { ...payload, isActive: values.isActive })).data;
    },
    onSuccess: (_data, variables) => {
      closeForm();
      setNotice(variables.action === 'create' ? 'دپارتمان جدید با موفقیت ایجاد شد.' : 'تغییرات دپارتمان ذخیره شد.');
      void queryClient.invalidateQueries({ queryKey: ['departments-list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-departments'] });
    },
    onError: error => setFormError(getErrorMessage(error)),
  });
  const submitForm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mode || saveMutation.isPending) return;
    setFormError(null);
    if (!form.name.trim()) { setFormError('نام دپارتمان را وارد کنید.'); return; }
    if (mode === 'create' && !form.code.trim()) { setFormError('کد یکتای دپارتمان را وارد کنید.'); return; }
    saveMutation.mutate({ action: mode, values: { ...form }, id: editingDept?.id });
  };
  const entrance = (index: number) => ({ initial: reduced ? false as const : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: reduced ? 0 : 0.26, delay: reduced ? 0 : Math.min(index * 0.045, 0.22) } });

  return (
    <div dir="rtl" className="space-y-5 pb-5 sm:space-y-6">
      <motion.header {...entrance(0)} className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#173B63] text-white shadow-[0_4px_12px_rgba(23,59,99,0.14)] dark:bg-[#245488]"><Building2 className="h-5 w-5" strokeWidth={1.8} /></div>
          <div><h1 className={`${HEADING} text-lg sm:text-xl`}>مدیریت دپارتمان‌ها</h1><p className="mt-1 text-xs leading-6 text-muted-foreground">مدیریت واحدهای سازمانی، خدمات و وضعیت پذیرش درخواست‌ها</p></div>
        </div>
        <button type="button" onClick={openCreate} className={PRIMARY} style={BUTTON_TEXT}><Plus className="h-4 w-4" strokeWidth={2} />افزودن دپارتمان</button>
      </motion.header>

      {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-[9px] border border-[#C6E2D4] bg-[#EDF7F1] px-4 py-3 text-xs text-[#356B53] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]"><span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" />{notice}</span><button type="button" aria-label="بستن پیام" onClick={() => setNotice(null)} className="cursor-pointer rounded p-1 focus-visible:outline-2"><X className="h-4 w-4" /></button></div>}

      <motion.section {...entrance(1)} aria-label="خلاصه دپارتمان‌ها" className={`${PANEL} grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-y-0`}>
        {[{ label: 'کل دپارتمان‌ها', value: departments.length }, { label: 'واحدهای فعال', value: activeCount }, { label: 'واحدهای غیرفعال', value: departments.length - activeCount }].map((item, index) => <div key={item.label} className={`relative px-5 py-4 sm:py-5 ${index ? 'sm:border-s sm:border-border' : ''}`}><p className="text-xs font-medium text-muted-foreground">{item.label}</p><p className={`${HEADING} mt-2 text-[28px] leading-none tabular-nums`}>{departmentsQuery.isLoading ? '…' : departmentsQuery.data ? formatCount(item.value) : '—'}</p></div>)}
      </motion.section>

      <motion.section {...entrance(2)} aria-label="جستجو و فیلتر دپارتمان‌ها" className={`${PANEL} p-4 sm:p-5`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className={`${HEADING} text-sm`}>جستجو و فیلتر</h2>{(search || status !== 'all') && <button type="button" onClick={clearFilters} style={BUTTON_TEXT} className="inline-flex cursor-pointer items-center gap-1 text-[#245EA8] hover:underline dark:text-[#B2D3F8]"><X className="h-3.5 w-3.5" />پاک کردن فیلترها</button>}</div>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
          <FormField id="department-search" label="جستجو"><div className="relative"><Field id="department-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="نام یا کد دپارتمان..." style={{ paddingInlineStart: 38 }} /><Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8493A5]" strokeWidth={1.7} /></div></FormField>
          <FormField id="department-filter" label="وضعیت"><div className="relative"><select id="department-filter" value={status} onChange={e => setStatus(e.target.value as StatusFilter)} className={`${FIELD} h-[42px] cursor-pointer appearance-none`} style={{ ...FIELD_TEXT, paddingInlineEnd: 36 }}><option value="all">همه وضعیت‌ها</option><option value="active">فعال</option><option value="inactive">غیرفعال</option></select><ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718198]" strokeWidth={1.7} /></div></FormField>
          <button type="button" onClick={() => { void departmentsQuery.refetch(); }} disabled={departmentsQuery.isFetching} className={`${SECONDARY} min-h-[42px] px-4`} style={BUTTON_TEXT}><RefreshCw className={`h-4 w-4 ${departmentsQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />به‌روزرسانی</button>
        </div>
      </motion.section>

      <section aria-label="فهرست دپارتمان‌ها" aria-busy={departmentsQuery.isLoading} className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 className={`${HEADING} text-sm`}>واحدهای سازمانی</h2>{departmentsQuery.data && <span className="text-xs text-muted-foreground">{formatCount(filtered.length)} از {formatCount(departments.length)} واحد</span>}</div>
        {departmentsQuery.isError && <ErrorNotice message="دریافت فهرست دپارتمان‌ها ناموفق بود." onRetry={() => { void departmentsQuery.refetch(); }} />}
        {departmentsQuery.isLoading ? <div className={`${PANEL} flex min-h-[200px] items-center justify-center`}><LoadingSpinner /></div> : departmentsQuery.data && filtered.length === 0 ? <div className={`${PANEL} p-6`}><EmptyState title={departments.length ? 'نتیجه‌ای یافت نشد' : 'دپارتمانی ثبت نشده است'} description={departments.length ? 'عبارت جستجو یا وضعیت انتخاب‌شده را تغییر دهید.' : 'برای شروع یک دپارتمان جدید ایجاد کنید.'} />{departments.length > 0 && <div className="mt-3 flex justify-center"><button type="button" className={SECONDARY} style={BUTTON_TEXT} onClick={clearFilters}>پاک کردن فیلترها</button></div>}</div> : <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((department, index) => <motion.article key={department.id} {...entrance(index)} className={`${PANEL} group flex min-h-[238px] flex-col overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-[#B0C7DE] hover:shadow-[0_7px_24px_rgba(23,59,99,0.08)] dark:hover:border-[#486688]`}>
            <div className="flex flex-1 flex-col p-5">
              <div className="mb-3 flex items-center justify-between gap-3"><span dir="ltr" className="max-w-[65%] break-all rounded-[6px] border border-[#D0DFF0] bg-[#EDF4FD] px-2.5 py-1 text-[11px] font-semibold text-[#24548A] dark:border-[#385574] dark:bg-[#203B5B] dark:text-[#B2D3F8]">{department.code}</span><StatusBadge active={department.isActive} /></div>
              <h3 className={`${HEADING} break-words text-base leading-7`}>{department.name}</h3>
              <p className="mt-1.5 min-h-[60px] break-words pb-4 text-[12px] leading-[22px] text-muted-foreground">{department.description?.trim() || 'شرح فعالیتی ثبت نشده است.'}</p>
              <div className="mt-auto grid grid-cols-3 rounded-[9px] border border-border bg-[#F7F9FC] py-3 dark:bg-[#19273A]">
                {[{ label: 'کارشناسان', value: department.membersCount }, { label: 'خدمات', value: department.servicesCount }, { label: 'تیکت‌های باز', value: department.openTicketsCount }].map((metric, i) => <div key={metric.label} className={`min-w-0 px-1 text-center ${i ? 'border-s border-border' : ''}`}><div className={`text-xl font-extrabold tabular-nums ${i === 2 ? 'text-[#245EA8] dark:text-[#B2D3F8]' : 'text-[#142B49] dark:text-[#EDF4FC]'}`}>{formatCount(metric.value)}</div><div className="mt-1 text-[11px] leading-5 text-muted-foreground">{metric.label}</div></div>)}
              </div>
            </div>
            <div className="border-t border-border px-5 py-3"><button type="button" onClick={() => openEdit(department)} aria-label={`ویرایش ${department.name}`} className={`${SECONDARY} w-full justify-between px-3`} style={BUTTON_TEXT}><span>ویرایش مشخصات</span><Pencil className="h-3.5 w-3.5" strokeWidth={1.7} /></button></div>
          </motion.article>)}
        </div>}
      </section>

      <Dialog open={mode !== null} onOpenChange={open => { if (!open && !saveMutation.isPending) closeForm(); }}>
        <DialogHeader>
          <DialogTitle>{mode === 'edit' ? 'ویرایش مشخصات دپارتمان' : 'افزودن دپارتمان جدید'}</DialogTitle>
          <DialogDescription>{mode === 'edit' ? 'نام، شرح فعالیت و وضعیت پذیرش تیکت را تغییر دهید.' : 'نام و کد شناسایی واحد سازمانی را مشخص کنید.'}</DialogDescription>
        </DialogHeader>
        <form dir="rtl" onSubmit={submitForm} className="space-y-4">
          <div className="max-h-[60vh] space-y-4 overflow-y-auto px-1 pb-1">
            {formError && <ErrorNotice message={formError} />}
            <fieldset disabled={saveMutation.isPending} className="min-w-0 space-y-4">
              <div className="space-y-3"><h3 className={`${HEADING} border-b border-border pb-2 text-xs`}>اطلاعات واحد سازمانی</h3>
                <FormField id="department-name" label="نام دپارتمان *"><Field id="department-name" value={form.name} onChange={e => updateForm('name', e.target.value)} placeholder="مثلاً مرکز فناوری اطلاعات" required /></FormField>
                <FormField id="department-code" label={mode === 'edit' ? 'کد شناسایی واحد' : 'کد یکتا (انگلیسی) *'}><Field id="department-code" dir="ltr" value={form.code} onChange={e => updateForm('code', e.target.value.toUpperCase())} placeholder="IT / EDU" readOnly={mode === 'edit'} required={mode === 'create'} className={mode === 'edit' ? 'bg-muted text-muted-foreground' : ''} /><p className="text-[11px] leading-5 text-muted-foreground">{mode === 'edit' ? 'کد شناسایی در فرم ویرایش قابل تغییر نیست.' : 'کد کوتاه و یکتای واحد را وارد کنید.'}</p></FormField>
                <FormField id="department-description" label="شرح فعالیت‌های واحد"><textarea id="department-description" rows={4} value={form.description} onChange={e => updateForm('description', e.target.value)} placeholder="شرح کوتاهی از وظایف و خدمات واحد..." className={`${FIELD} min-h-[104px] resize-y py-2.5`} style={FIELD_TEXT} /></FormField>
              </div>
              {mode === 'edit' && <div className="space-y-3"><h3 className={`${HEADING} border-b border-border pb-2 text-xs`}>وضعیت فعالیت</h3><div className="flex items-center justify-between gap-4 rounded-[9px] border border-border bg-[#F7F9FC] p-3.5 dark:bg-[#19273A]"><div className="min-w-0"><label htmlFor="department-active" className={LABEL}>پذیرش درخواست‌ها</label><p className="mt-1 text-[11px] leading-5 text-muted-foreground">دپارتمان فعال و قابل پذیرش تیکت است.</p></div><label className="relative inline-flex shrink-0 cursor-pointer items-center"><input id="department-active" type="checkbox" role="switch" checked={form.isActive} onChange={e => updateForm('isActive', e.target.checked)} className="peer sr-only" /><span aria-hidden="true" className="relative h-6 w-11 rounded-full bg-[#A6B4C4] transition-colors peer-checked:bg-[#245EA8] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#4388D6] peer-disabled:opacity-60"><span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-[left] motion-reduce:transition-none ${form.isActive ? 'left-[23px]' : 'left-[3px]'}`} /></span></label></div></div>}
            </fieldset>
          </div>
          <DialogFooter>
            <button type="button" disabled={saveMutation.isPending} onClick={closeForm} className={SECONDARY} style={BUTTON_TEXT}>انصراف</button>
            <button type="submit" disabled={saveMutation.isPending} className={PRIMARY} style={BUTTON_TEXT}>{saveMutation.isPending && <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" />}{saveMutation.isPending ? 'در حال ذخیره...' : mode === 'edit' ? 'ذخیره تغییرات' : 'ایجاد دپارتمان'}</button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};
