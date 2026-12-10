import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { api, getErrorMessage } from '@/lib/api';
import { UserRole, RoleLabelsPersian } from '@nit-help/shared';
import { toPersianDigits } from '@/lib/utils';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { LoadingSpinner, EmptyState } from '@/components/ui/empty-state';
import { Users, Plus, Search, Pencil, ChevronDown, ChevronRight, ChevronLeft, RefreshCw, X, AlertCircle, Eye, EyeOff, Power } from 'lucide-react';

// Same navy / blue-gray design language as DashboardPage. No extra stylesheet.
const PANEL = 'min-w-0 rounded-[14px] border border-border bg-card shadow-[0_3px_15px_rgba(23,59,99,0.035)]';
const FIELD = 'block h-[42px] w-full min-w-0 rounded-[8px] border border-[#D5DFEA] bg-card px-3 text-foreground placeholder:text-[#8493A5] outline-none transition-colors hover:border-[#A9BED4] focus:border-[#4388D6] focus:ring-[3px] focus:ring-[#4388D6]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#35465C] dark:hover:border-[#587697] dark:focus:border-[#79A9DD] dark:placeholder:text-[#9AAABE]';
const FIELD_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '13px', fontWeight: 400, lineHeight: '20px' };
const BUTTON_TEXT: React.CSSProperties = { fontFamily: 'var(--font-sans)', fontSize: '12px', fontWeight: 600, lineHeight: '20px' };
const LABEL = 'block text-[12px] font-semibold leading-6 text-[#40536D] dark:text-[#C3D0E0]';
const BUTTON = 'inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[8px] px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6] disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BUTTON} min-h-[42px] bg-[#173B63] px-4 text-white hover:bg-[#245488] dark:bg-[#245488] dark:hover:bg-[#31679D]`;
const SECONDARY = `${BUTTON} border border-border bg-card text-[#40536D] hover:border-[#A9BED4] hover:bg-muted dark:text-[#C3D0E0]`;
const TH = 'whitespace-nowrap px-4 py-3.5 text-right text-[11px] font-bold text-[#52657D] dark:text-[#B9C9DB]';
const TD = 'border-b border-dashed border-border px-4 py-4 align-middle last:ps-4';
const ROLE_OPTIONS = Object.values(UserRole).map(value => ({ value, label: RoleLabelsPersian[value] }));

type Option = { value: string; label: string };
interface Department { id: string; name: string }
interface ManagedUser {
  id: string;
  fullName: string;
  nationalId?: string | null;
  email?: string | null;
  role: UserRole;
  departmentId?: string | null;
  departmentName?: string | null;
  isActive: boolean;
}
interface UsersResponse { data: ManagedUser[]; total: number; totalPages: number }
interface UserForm { fullName: string; nationalId: string; email: string; password: string; role: UserRole; departmentId: string }
const emptyForm = (): UserForm => ({ fullName: '', nationalId: '', email: '', password: '', role: UserRole.STUDENT, departmentId: '' });
const formatCount = (value: number) => toPersianDigits(value);
const toLatinDigits = (value: string) => value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632)));

function Field({ className = '', style, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${FIELD} ${className}`} style={{ ...FIELD_TEXT, ...style }} />;
}

function SelectField({ options, className = '', style, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: Option[] }) {
  return (
    <div className="relative min-w-0">
      <select {...props} className={`${FIELD} appearance-none cursor-pointer pe-9 ${className}`} style={{ ...FIELD_TEXT, paddingInlineEnd: 36, ...style }}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718198] dark:text-[#9AAABE]" strokeWidth={1.7} />
    </div>
  );
}

function FormField({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><label htmlFor={id} className={LABEL}>{label}</label>{children}</div>;
}

function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[9px] border border-destructive/20 bg-destructive/5 px-3.5 py-3 text-xs leading-6 text-destructive">
      <div className="flex min-w-0 items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /><span>{message}</span></div>
      {onRetry && <button type="button" className={SECONDARY} style={BUTTON_TEXT} onClick={onRetry}>تلاش مجدد</button>}
    </div>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold ${active ? 'border-[#C6E2D4] bg-[#EDF7F1] text-[#356B53] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]' : 'border-border bg-muted text-muted-foreground'}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#55A581]' : 'bg-[#94A3B8]'}`} />
      {active ? 'فعال' : 'غیرفعال'}
    </span>
  );
}

export const UsersManagementPage: React.FC = () => {
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<'create' | 'edit' | null>(null);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async (): Promise<Department[]> => {
      const res = await api.get('/departments');
      const data = res.data;
      if (Array.isArray(data)) return data;
      if (Array.isArray(data?.data)) return data.data;
      if (Array.isArray(data?.items)) return data.items;
      throw new Error('ساختار فهرست دپارتمان‌ها معتبر نیست.');
    },
  });
  const usersQuery = useQuery({
    queryKey: ['admin-users', page, search, roleFilter, deptFilter],
    queryFn: async (): Promise<UsersResponse> => {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (search) params.append('search', search.trim());
      if (roleFilter) params.append('role', roleFilter);
      if (deptFilter) params.append('departmentId', deptFilter);
      const res = await api.get(`/users?${params.toString()}`);
      const data = res.data;
      if (!Array.isArray(data?.data)) throw new Error('ساختار فهرست کاربران معتبر نیست.');
      return { data: data.data, total: Number(data.total) || 0, totalPages: Math.max(1, Number(data.totalPages) || 1) };
    },
  });
  const users = usersQuery.data?.data ?? [];
  const total = usersQuery.data?.total ?? 0;
  const totalPages = usersQuery.data?.totalPages ?? 1;
  const departments = departmentsQuery.data ?? [];
  const departmentOptions = departments.map(d => ({ value: d.id, label: d.name }));
  const formDepartments = editingUser?.departmentId && !departmentOptions.some(d => d.value === editingUser.departmentId)
    ? [...departmentOptions, { value: editingUser.departmentId, label: editingUser.departmentName || 'دپارتمان فعلی' }]
    : departmentOptions;
  const hasFilters = Boolean(search || roleFilter || deptFilter);

  useEffect(() => {
    if (usersQuery.data && page > totalPages) setPage(totalPages);
  }, [usersQuery.data, page, totalPages]);

  const closeForm = () => { setMode(null); setEditingUser(null); setForm(emptyForm()); setFormError(null); setShowPassword(false); };
  const refreshUsers = () => { void queryClient.invalidateQueries({ queryKey: ['admin-users'] }); };
  const saveMutation = useMutation({
    mutationFn: async ({ form: values, mode: action, userId }: { form: UserForm; mode: 'create' | 'edit'; userId?: string }) => {
      const payload = { fullName: values.fullName.trim(), nationalId: values.nationalId.trim(), email: values.email.trim() || null, role: values.role, departmentId: values.departmentId || null };
      if (action === 'create') return (await api.post('/users', { ...payload, password: values.password })).data;
      if (!userId) throw new Error('شناسه کاربر مشخص نیست.');
      return (await api.patch(`/users/${userId}`, { ...payload, password: values.password.trim() ? values.password.trim() : undefined })).data;
    },
    onSuccess: (_data, variables) => {
      closeForm();
      setStatusError(null);
      setNotice(variables.mode === 'create' ? 'حساب کاربری با موفقیت ایجاد شد.' : 'تغییرات کاربر ذخیره شد.');
      refreshUsers();
    },
    onError: err => setFormError(getErrorMessage(err)),
  });
  const toggleStatusMutation = useMutation({
    mutationFn: async (id: string) => { await api.patch(`/users/${id}/status`); },
    onMutate: () => { setStatusError(null); setNotice(null); },
    onSuccess: async () => { setNotice('وضعیت حساب کاربری به‌روزرسانی شد.'); await queryClient.invalidateQueries({ queryKey: ['admin-users'] }); },
    onError: err => setStatusError(getErrorMessage(err)),
  });
  const openCreate = () => { setForm(emptyForm()); setEditingUser(null); setFormError(null); setShowPassword(false); setNotice(null); setMode('create'); };
  const openEdit = (user: ManagedUser) => {
    setEditingUser(user);
    setForm({ fullName: user.fullName, nationalId: user.nationalId || '', email: user.email || '', password: '', role: user.role, departmentId: user.departmentId || '' });
    setFormError(null); setShowPassword(false); setNotice(null); setMode('edit');
  };
  const updateForm = <K extends keyof UserForm>(key: K, value: UserForm[K]) => setForm(old => ({ ...old, [key]: value }));
  const clearFilters = () => { setSearch(''); setRoleFilter(''); setDeptFilter(''); setPage(1); };
  const submitForm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mode || saveMutation.isPending) return;
    setFormError(null);
    if (!form.fullName.trim()) return setFormError('نام و نام خانوادگی را وارد کنید.');
    if (!/^\d{10}$/.test(form.nationalId.trim())) return setFormError('کد ملی باید ۱۰ رقم باشد.');
    if (form.role !== UserRole.STUDENT && !form.email.trim()) return setFormError('ایمیل دانشگاهی را وارد کنید.');
    if ((mode === 'create' || form.password.trim()) && form.password.trim().length < 6) return setFormError('رمز عبور باید حداقل ۶ نویسه باشد.');
    saveMutation.mutate({ form: { ...form }, mode, userId: editingUser?.id });
  };
  const enter = (delay: number) => ({ initial: reduceMotion ? false as const : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: reduceMotion ? 0 : 0.3, delay: reduceMotion ? 0 : delay } });

  return (
    <div dir="rtl" className="space-y-5 pb-6 sm:space-y-6">
      <motion.header {...enter(0)} className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#173B63] text-white dark:bg-[#245488]"><Users className="h-5 w-5" strokeWidth={1.8} /></div>
          <div><h1 className="text-lg font-extrabold leading-8 text-[#142B49] dark:text-[#EDF4FC] sm:text-xl">مدیریت کاربران و دسترسی‌ها</h1><p className="mt-1 text-xs leading-6 text-muted-foreground">مدیریت حساب‌های کاربری، نقش‌ها و واحدهای سازمانی</p></div>
        </div>
        <button type="button" onClick={openCreate} className={PRIMARY} style={BUTTON_TEXT}><Plus className="h-4 w-4" />افزودن کاربر</button>
      </motion.header>

      <motion.section {...enter(0.06)} className={`${PANEL} p-4 sm:p-5`} aria-label="فیلتر کاربران">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#142B49] dark:text-[#EDF4FC]">جستجو و فیلتر کاربران</h2>
          {hasFilters && <button type="button" onClick={clearFilters} className={`${BUTTON} text-[#245EA8] hover:bg-muted dark:text-[#B2D3F8]`} style={BUTTON_TEXT}><X className="h-3.5 w-3.5" />پاک کردن فیلترها</button>}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr]">
          <FormField id="users-search" label="جستجو">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8493A5]" strokeWidth={1.7} />
              <Field id="users-search" type="search" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="نام، کد ملی یا ایمیل" style={{ paddingInlineStart: 36, paddingInlineEnd: 12 }} />
            </div>
          </FormField>
          <FormField id="users-role-filter" label="نقش سازمانی">
            <SelectField id="users-role-filter" value={roleFilter} onChange={e => { setRoleFilter(e.target.value); setPage(1); }} options={[{ value: '', label: 'همه نقش‌ها' }, ...ROLE_OPTIONS]} />
          </FormField>
          <FormField id="users-dept-filter" label="دپارتمان">
            <SelectField id="users-dept-filter" value={deptFilter} onChange={e => { setDeptFilter(e.target.value); setPage(1); }} disabled={departmentsQuery.isLoading} options={[{ value: '', label: departmentsQuery.isLoading ? 'در حال دریافت...' : 'همه دپارتمان‌ها' }, ...departmentOptions]} />
          </FormField>
        </div>
        {departmentsQuery.isError && <div className="mt-3"><ErrorNotice message="دریافت فهرست دپارتمان‌ها ناموفق بود." onRetry={() => { void departmentsQuery.refetch(); }} /></div>}
      </motion.section>

      <motion.section {...enter(0.12)} className={`${PANEL} overflow-hidden`} aria-label="فهرست کاربران">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">
          <div className="space-y-1"><div className="flex flex-wrap items-center gap-2.5"><h2 className="text-base font-extrabold text-[#142B49] dark:text-[#EDF4FC]">فهرست کاربران</h2>{usersQuery.data && <span className="rounded-md bg-[#EDF4FD] px-2 py-1 text-[11px] font-semibold text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">{formatCount(total)} کاربر</span>}</div><p className="text-[11px] leading-5 text-muted-foreground">مشاهده و مدیریت اطلاعات حساب‌ها</p></div>
          <button type="button" onClick={() => { void usersQuery.refetch(); void departmentsQuery.refetch(); }} disabled={usersQuery.isFetching || departmentsQuery.isFetching} className={SECONDARY} style={BUTTON_TEXT}><RefreshCw className={`h-3.5 w-3.5 ${usersQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />به‌روزرسانی</button>
        </div>
        {(statusError || notice) && <div className="px-5 pb-4">{statusError ? <ErrorNotice message={statusError} /> : <div role="status" className="flex items-center justify-between gap-2 rounded-lg border border-[#C6E2D4] bg-[#EDF7F1] px-3 py-2.5 text-xs text-[#356B53] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]"><span>{notice}</span><button type="button" onClick={() => setNotice(null)} aria-label="بستن پیام" className="cursor-pointer"><X className="h-4 w-4" /></button></div>}</div>}
        {usersQuery.isLoading ? <div className="flex min-h-[250px] items-center justify-center border-t border-border"><LoadingSpinner /></div>
          : usersQuery.isError && !usersQuery.data ? <div className="border-t border-border p-5"><ErrorNotice message="دریافت فهرست کاربران ناموفق بود." onRetry={() => { void usersQuery.refetch(); }} /></div>
          : users.length === 0 ? <div className="border-t border-border p-8"><EmptyState icon={Users} title="کاربری یافت نشد" description="با معیارهای جستجوی فعلی کاربری پیدا نشد." /></div>
          : <>
            {usersQuery.isError && <div className="px-5 pb-3"><ErrorNotice message="به‌روزرسانی فهرست ناموفق بود؛ اطلاعات قبلی نمایش داده می‌شود." onRetry={() => { void usersQuery.refetch(); }} /></div>}
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[980px] border-separate border-spacing-0 text-right text-xs">
                <thead className="bg-[#EEF3F9] dark:bg-[#1A2B41]"><tr>
                  {['نام و نام خانوادگی', 'کد ملی', 'ایمیل', 'نقش سازمانی', 'دپارتمان', 'وضعیت', 'اقدامات'].map((label, index) => <th key={label} scope="col" className={`${TH} ${index === 6 ? 'text-center' : ''}`}>{label}</th>)}
                </tr></thead>
                <tbody>
                  {users.map(user => <tr key={user.id} className="transition-colors hover:bg-[#F5F8FC] dark:hover:bg-[#1A2C44] [&:last-child>td]:border-b-0">
                    <td className={TD}><span className="font-bold leading-6 text-[#142B49] dark:text-[#EDF4FC]">{user.fullName}</span></td>
                    <td className={`${TD} whitespace-nowrap tabular-nums`}><span dir="ltr">{user.nationalId || '—'}</span></td>
                    <td className={TD}><span dir={user.email ? 'ltr' : 'rtl'} className="inline-block max-w-[220px] break-all leading-6 text-muted-foreground">{user.email || 'ثبت نشده'}</span></td>
                    <td className={TD}><span className="inline-flex whitespace-nowrap rounded-[6px] border border-[#D0DFF0] bg-[#EDF4FD] px-2.5 py-1 text-[11px] font-semibold text-[#24548A] dark:border-[#385574] dark:bg-[#203B5B] dark:text-[#B2D3F8]">{RoleLabelsPersian[user.role] || user.role}</span></td>
                    <td className={`${TD} leading-6 text-muted-foreground`}>{user.departmentName || '—'}</td>
                    <td className={TD}><StatusBadge active={user.isActive} /></td>
                    <td className={TD}><div className="flex items-center justify-center gap-2">
                      <button type="button" onClick={() => openEdit(user)} className={SECONDARY} style={BUTTON_TEXT} aria-label={`ویرایش ${user.fullName}`}><Pencil className="h-3.5 w-3.5" strokeWidth={1.7} />ویرایش</button>
                      <button type="button" onClick={() => toggleStatusMutation.mutate(user.id)} disabled={toggleStatusMutation.isPending} className={`${SECONDARY} ${user.isActive ? 'hover:text-destructive' : 'hover:text-[#356B53] dark:hover:text-[#B7DDC8]'}`} style={BUTTON_TEXT} aria-label={`${user.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'} ${user.fullName}`}><Power className={`h-3.5 w-3.5 ${toggleStatusMutation.isPending && toggleStatusMutation.variables === user.id ? 'animate-pulse motion-reduce:animate-none' : ''}`} />{user.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</button>
                    </div></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4">
              <p className="text-[11px] leading-6 text-muted-foreground">صفحه {formatCount(page)} از {formatCount(totalPages)} · مجموع {formatCount(total)} کاربر</p>
              {totalPages > 1 && <div className="flex items-center gap-2">
                <button type="button" className={SECONDARY} style={BUTTON_TEXT} disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}><ChevronRight className="h-4 w-4" />قبلی</button>
                <span className="flex h-9 min-w-9 items-center justify-center rounded-lg border border-[#D0DFF0] bg-[#EDF4FD] px-2 text-xs font-bold text-[#245EA8] dark:border-[#385574] dark:bg-[#203B5B] dark:text-[#B2D3F8]">{formatCount(page)}</span>
                <button type="button" className={SECONDARY} style={BUTTON_TEXT} disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>بعدی<ChevronLeft className="h-4 w-4" /></button>
              </div>}
            </div>
          </>}
      </motion.section>

      <Dialog open={mode !== null} onOpenChange={open => { if (!open && !saveMutation.isPending) closeForm(); }}>
        <DialogHeader>
          <DialogTitle>{mode === 'edit' ? 'ویرایش مشخصات کاربر' : 'افزودن حساب کاربری'}</DialogTitle>
          <DialogDescription>{mode === 'edit' ? 'اطلاعات و دسترسی‌های حساب کاربر را به‌روزرسانی کنید.' : 'اطلاعات فرد و نقش سازمانی او را مشخص کنید.'}</DialogDescription>
        </DialogHeader>
        <form dir="rtl" onSubmit={submitForm} className="space-y-4">
          <div className="max-h-[60vh] space-y-4 overflow-y-auto px-1 pb-1">
            {formError && <ErrorNotice message={formError} />}
            <fieldset disabled={saveMutation.isPending} className="min-w-0 space-y-4">
              <div className="space-y-3">
                <h3 className="border-b border-border pb-2 text-xs font-bold text-[#142B49] dark:text-[#EDF4FC]">اطلاعات فردی</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField id="manage-full-name" label="نام و نام خانوادگی *"><Field id="manage-full-name" value={form.fullName} onChange={e => updateForm('fullName', e.target.value)} placeholder="نام کامل کاربر" autoComplete="off" required /></FormField>
                  <FormField id="manage-national-id" label="کد ملی (۱۰ رقم) *"><Field id="manage-national-id" dir="ltr" inputMode="numeric" maxLength={10} value={form.nationalId} onChange={e => updateForm('nationalId', toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 10))} placeholder="0000000000" required /></FormField>
                  <div className="sm:col-span-2"><FormField id="manage-email" label={form.role === UserRole.STUDENT ? 'ایمیل (اختیاری برای دانشجو)' : 'ایمیل دانشگاهی *'}><Field id="manage-email" type="email" dir="ltr" value={form.email} onChange={e => updateForm('email', e.target.value)} placeholder="name@example.com" autoComplete="off" required={form.role !== UserRole.STUDENT} /></FormField></div>
                </div>
              </div>
              <div className="space-y-3">
                <h3 className="border-b border-border pb-2 text-xs font-bold text-[#142B49] dark:text-[#EDF4FC]">نقش و دسترسی</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField id="manage-role" label="نقش سازمانی *"><SelectField id="manage-role" value={form.role} onChange={e => updateForm('role', e.target.value as UserRole)} options={ROLE_OPTIONS} /></FormField>
                  <FormField id="manage-department" label="دپارتمان"><SelectField id="manage-department" value={form.departmentId} onChange={e => updateForm('departmentId', e.target.value)} disabled={departmentsQuery.isLoading || departmentsQuery.isError} options={[{ value: '', label: 'بدون دپارتمان' }, ...formDepartments]} /></FormField>
                </div>
                {departmentsQuery.isError && <ErrorNotice message="فهرست دپارتمان‌ها در دسترس نیست." onRetry={() => { void departmentsQuery.refetch(); }} />}
              </div>
              <div className="space-y-2">
                <h3 className="border-b border-border pb-2 text-xs font-bold text-[#142B49] dark:text-[#EDF4FC]">امنیت حساب</h3>
                <FormField id="manage-password" label={mode === 'edit' ? 'رمز عبور جدید (اختیاری)' : 'رمز عبور اولیه *'}>
                  <div className="relative"><Field id="manage-password" type={showPassword ? 'text' : 'password'} dir="ltr" value={form.password} onChange={e => updateForm('password', e.target.value)} placeholder={mode === 'edit' ? '••••••••' : 'حداقل ۶ نویسه'} autoComplete="new-password" required={mode === 'create'} minLength={6} style={{ paddingRight: 40 }} />
                    <button type="button" aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'} onClick={() => setShowPassword(v => !v)} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                  </div>
                </FormField>
                <p className="text-[11px] leading-6 text-muted-foreground">{mode === 'edit' ? 'برای حفظ رمز فعلی، این فیلد را خالی بگذارید.' : 'رمز اولیه باید حداقل ۶ نویسه داشته باشد.'}</p>
              </div>
            </fieldset>
          </div>
          <DialogFooter>
            <button type="button" onClick={closeForm} disabled={saveMutation.isPending} className={SECONDARY} style={BUTTON_TEXT}>انصراف</button>
            <button type="submit" disabled={saveMutation.isPending} className={PRIMARY} style={BUTTON_TEXT}>{saveMutation.isPending && <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" />}{saveMutation.isPending ? 'در حال ذخیره...' : mode === 'edit' ? 'ذخیره تغییرات' : 'ایجاد حساب کاربری'}</button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};
