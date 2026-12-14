import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TutorialVideoSummary, UserRole } from '@nit-help/shared';
import { useAuth } from '@/features/auth/AuthContext';
import { api, getErrorMessage } from '@/lib/api';
import { formatPersianDate, toPersianDigits } from '@/lib/utils';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState, LoadingSpinner } from '@/components/ui/empty-state';
import { VideoPlayerModal } from '@/components/VideoPlayerModal';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Layers,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';

interface ServiceOption {
  id: string;
  name: string;
  categoryName?: string;
}

const PANEL =
  'min-w-0 rounded-2xl border border-border bg-card shadow-[0_4px_20px_rgba(23,59,99,0.045)]';
const FIELD =
  'block w-full min-w-0 rounded-[10px] border border-border bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors hover:border-[#9EB7D1] focus:border-[#4388D6] focus:outline-none focus:ring-2 focus:ring-[#4388D6]/20 disabled:cursor-not-allowed disabled:opacity-60';
const PRIMARY =
  'inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#173B63] bg-[#173B63] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#245488] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#527CAD] dark:bg-[#245488] dark:hover:bg-[#31679D]';
const SECONDARY =
  'inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-[#709BC8] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60';

const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
const ACCEPTED_VIDEO = /\.(mp4|webm|mov|m4v|ogg|ogv)$/i;

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${toPersianDigits((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
  }
  return `${toPersianDigits(Math.max(1, Math.ceil(bytes / 1024)))} کیلوبایت`;
}

export const VideosPage: React.FC = () => {
  const { hasRole } = useAuth();
  const isAdmin = hasRole(UserRole.ADMIN);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [playingVideo, setPlayingVideo] = useState<TutorialVideoSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin upload / edit modal state
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingVideo, setEditingVideo] = useState<TutorialVideoSummary | null>(null);
  const [title, setTitle] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [serviceSearch, setServiceSearch] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<TutorialVideoSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const videosQuery = useQuery<TutorialVideoSummary[]>({
    queryKey: ['tutorial-videos'],
    queryFn: async () => {
      const res = await api.get('/videos');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const servicesQuery = useQuery<ServiceOption[]>({
    queryKey: ['available-services', 'videos-page'],
    queryFn: async () => {
      const res = await api.get('/services');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const videos = videosQuery.data ?? [];
  const services = servicesQuery.data ?? [];

  const serviceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of services) {
      map.set(s.id, s.name);
    }
    return map;
  }, [services]);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return videos;
    return videos.filter((v) => {
      const titleMatch = v.title.toLowerCase().includes(q);
      const serviceMatch = v.serviceIds.some((id) =>
        (serviceNameMap.get(id) || '').toLowerCase().includes(q),
      );
      return titleMatch || serviceMatch;
    });
  }, [videos, search, serviceNameMap]);

  const filteredServicesForModal = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.categoryName || '').toLowerCase().includes(q),
    );
  }, [services, serviceSearch]);

  const resetModal = () => {
    setModalMode(null);
    setEditingVideo(null);
    setTitle('');
    setSelectedServiceIds([]);
    setServiceSearch('');
    setVideoFile(null);
    setUploadProgress(null);
    setFormError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const openCreateModal = () => {
    resetModal();
    setModalMode('create');
  };

  const openEditModal = (video: TutorialVideoSummary) => {
    resetModal();
    setEditingVideo(video);
    setTitle(video.title);
    setSelectedServiceIds([...video.serviceIds]);
    setModalMode('edit');
  };

  const toggleServiceId = (serviceId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : [...prev, serviceId],
    );
  };

  const handleChooseFile = (candidate?: File) => {
    if (!candidate) return;
    if (
      !ACCEPTED_VIDEO.test(candidate.name) &&
      !candidate.type.startsWith('video/')
    ) {
      setVideoFile(null);
      setFormError('فرمت فایل معتبر نیست. لطفاً یک فایل ویدیویی (MP4، WebM، MOV) انتخاب کنید.');
      return;
    }
    if (candidate.size > MAX_VIDEO_SIZE) {
      setVideoFile(null);
      setFormError('حجم فایل ویدیویی نباید بیشتر از ۱۰۰ مگابایت باشد.');
      return;
    }
    setVideoFile(candidate);
    setFormError(null);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (modalMode === 'create') {
        if (!videoFile) {
          throw new Error('لطفاً فایل ویدیو را انتخاب کنید.');
        }
        const formData = new FormData();
        formData.append('file', videoFile);
        formData.append('title', title.trim());
        formData.append('serviceIds', JSON.stringify(selectedServiceIds));

        const res = await api.post('/videos', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (evt) => {
            if (evt.total) {
              setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
            }
          },
        });
        return res.data;
      }

      if (!editingVideo) {
        throw new Error('ویدیو برای ویرایش مشخص نیست.');
      }
      const res = await api.patch(`/videos/${editingVideo.id}`, {
        title: title.trim(),
        serviceIds: selectedServiceIds,
      });
      return res.data;
    },
    onSuccess: () => {
      const wasCreate = modalMode === 'create';
      resetModal();
      setNotice(
        wasCreate
          ? 'ویدیوی آموزشی جدید با موفقیت بارگذاری شد.'
          : 'تغییرات ویدیوی آموزشی ذخیره شد.',
      );
      void queryClient.invalidateQueries({ queryKey: ['tutorial-videos'] });
      void queryClient.invalidateQueries({ queryKey: ['service-tutorial-videos'] });
    },
    onError: (err) => {
      setUploadProgress(null);
      setFormError(getErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (videoId: string) => {
      await api.delete(`/videos/${videoId}`);
    },
    onSuccess: () => {
      setDeletingVideo(null);
      setNotice('ویدیوی آموزشی حذف شد.');
      void queryClient.invalidateQueries({ queryKey: ['tutorial-videos'] });
      void queryClient.invalidateQueries({ queryKey: ['service-tutorial-videos'] });
    },
    onError: (err) => {
      setNotice(null);
      setFormError(getErrorMessage(err));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveMutation.isPending) return;
    setFormError(null);

    if (!title.trim()) {
      setFormError('عنوان ویدیو الزامی است.');
      return;
    }
    if (modalMode === 'create' && !videoFile) {
      setFormError('لطفاً فایل ویدیو را انتخاب کنید.');
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div dir="rtl" className="mx-auto w-full max-w-[1320px] min-w-0 space-y-6 pb-8">
      <header className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-l from-[#F8FAFD] to-[#EAF0F6] p-5 shadow-[0_4px_20px_rgba(25,59,90,0.035)] dark:from-[#18283B] dark:to-[#20354D] sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="mb-1.5 text-xs font-semibold text-[#526D86] dark:text-[#B4C9DE]">
              راهنمای سامانه‌های دانشگاه
            </p>
            <h1 className="text-xl font-extrabold text-[#193B5A] dark:text-[#E5F0FC] sm:text-2xl">
              ویدیوهای آموزشی
            </h1>
            <p className="mt-1 max-w-[640px] text-[13px] leading-7 text-[#526D86] dark:text-[#B4C9DE]">
              پیش از ثبت تیکت، راهنمای تصویری انجام امور دانشجویی در سامانه‌های دانشگاه را مشاهده کنید.
            </p>
          </div>
          {isAdmin && (
            <button type="button" onClick={openCreateModal} className={PRIMARY}>
              <Plus className="h-4 w-4" />
              آپلود ویدیوی جدید
            </button>
          )}
        </div>

        <div className="relative mt-5 max-w-[520px]">
          <label htmlFor="videos-search" className="sr-only">
            جستجو در ویدیوهای آموزشی
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#6483A3]"
          />
          <input
            id="videos-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در عنوان ویدیو یا خدمت مرتبط..."
            className="h-11 w-full rounded-[12px] border border-[#D4E1EF] bg-white/95 ps-11 pe-10 text-sm text-[#20354D] outline-none transition-colors placeholder:text-[#778CA3] focus:border-[#87ACD6] focus:ring-4 focus:ring-[#8FB5DF]/20 dark:border-[#3A5573] dark:bg-[#14263B] dark:text-[#E5F0FC]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="پاک کردن جستجو"
              className="absolute end-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-[#C6E2D4] bg-[#EDF7F1] px-4 py-3 text-xs font-medium text-[#356B53] dark:border-[#36594B] dark:bg-[#20382E] dark:text-[#B7DDC8]"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="بستن پیام"
            className="cursor-pointer rounded p-1"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {videosQuery.isLoading ? (
        <div className={`${PANEL} flex min-h-[240px] items-center justify-center`}>
          <LoadingSpinner size="lg" />
        </div>
      ) : videosQuery.isError ? (
        <div className={`${PANEL} p-6 text-center`}>
          <EmptyState
            icon={AlertCircle}
            title="خطا در دریافت ویدیوها"
            description={getErrorMessage(videosQuery.error)}
            actionLabel="تلاش مجدد"
            onAction={() => void videosQuery.refetch()}
          />
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className={`${PANEL} p-8`}>
          <EmptyState
            icon={Video}
            title={search ? 'ویدیویی مطابق جستجو یافت نشد' : 'هنوز ویدیوی آموزشی بارگذاری نشده است'}
            description={
              search
                ? 'عبارت جستجو را تغییر دهید یا پاک کنید.'
                : isAdmin
                  ? 'می‌توانید اولین ویدیوی راهنما را از دکمه «آپلود ویدیوی جدید» اضافه کنید.'
                  : 'ویدیوهای راهنمای سامانه‌های دانشگاه پس از بارگذاری توسط مدیر در اینجا نمایش داده می‌شوند.'
            }
            actionLabel={search ? 'نمایش همه ویدیوها' : isAdmin ? 'آپلود ویدیو' : undefined}
            onAction={
              search
                ? () => setSearch('')
                : isAdmin
                  ? openCreateModal
                  : undefined
            }
          />
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredVideos.map((video) => (
            <article
              key={video.id}
              className={`${PANEL} group flex flex-col overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-[#A9C3DF] hover:shadow-[0_8px_24px_rgba(25,59,90,0.08)] dark:hover:border-[#4A698B]`}
            >
              <button
                type="button"
                onClick={() => setPlayingVideo(video)}
                className="relative flex h-44 w-full cursor-pointer items-center justify-center bg-gradient-to-br from-[#173B63] via-[#214E80] to-[#2E69A3] text-white transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4388D6]"
                aria-label={`پخش ویدیو ${video.title}`}
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15 backdrop-blur-xs transition-transform duration-200 group-hover:scale-110">
                  <Play className="h-7 w-7 fill-white text-white" />
                </div>
                <span className="absolute bottom-3 left-3 rounded-md bg-black/45 px-2 py-0.5 text-[11px] font-medium text-white/90">
                  {formatFileSize(video.size)}
                </span>
              </button>

              <div className="flex flex-1 flex-col p-5">
                <h2 className="text-[15px] font-extrabold leading-7 text-foreground">
                  {video.title}
                </h2>

                {video.serviceIds.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {video.serviceIds.map((sid) => (
                      <span
                        key={sid}
                        className="inline-flex items-center gap-1 rounded-md border border-[#D0DFF0] bg-[#EDF4FD] px-2 py-0.5 text-[11px] font-medium text-[#24548A] dark:border-[#385574] dark:bg-[#203B5B] dark:text-[#B2D3F8]"
                      >
                        <Layers className="h-3 w-3 shrink-0" />
                        {serviceNameMap.get(sid) || 'خدمت مرتبط'}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-auto pt-4">
                  <p className="mb-3 text-[11px] text-muted-foreground">
                    تاریخ بارگذاری: {formatPersianDate(video.createdAt)}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPlayingVideo(video)}
                      className={`${PRIMARY} flex-1`}
                    >
                      <Play className="h-3.5 w-3.5" />
                      مشاهده ویدیو
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(video)}
                          title="ویرایش عنوان و خدمات مرتبط"
                          aria-label={`ویرایش ${video.title}`}
                          className={SECONDARY}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingVideo(video)}
                          title="حذف ویدیو"
                          aria-label={`حذف ${video.title}`}
                          className={`${SECONDARY} hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}

      <VideoPlayerModal
        video={playingVideo}
        onClose={() => setPlayingVideo(null)}
      />

      {/* Admin Upload / Edit Video Modal */}
      <Dialog
        open={modalMode !== null}
        onOpenChange={(open) => {
          if (!open && !saveMutation.isPending) resetModal();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {modalMode === 'create' ? 'آپلود ویدیوی آموزشی جدید' : 'ویرایش ویدیوی آموزشی'}
          </DialogTitle>
          <DialogDescription>
            {modalMode === 'create'
              ? 'عنوان ویدیو و خدمات مرتبط با آن را انتخاب کنید تا هنگام ثبت تیکت به دانشجویان نمایش داده شود.'
              : 'عنوان ویدیو یا خدمات مرتبط با آن را به‌روزرسانی کنید.'}
          </DialogDescription>
        </DialogHeader>

        <form dir="rtl" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-xs leading-6 text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{formError}</span>
            </div>
          )}

          <div className="max-h-[60vh] space-y-4 overflow-y-auto px-0.5">
            <div className="space-y-1.5">
              <label htmlFor="video-title" className="block text-xs font-semibold text-foreground">
                عنوان ویدیو <span className="text-rose-600">*</span>
              </label>
              <input
                id="video-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثلاً: راهنمای تصویری انتخاب واحد در سامانه بهستان"
                required
                maxLength={200}
                disabled={saveMutation.isPending}
                className={FIELD}
              />
            </div>

            {modalMode === 'create' && (
              <div className="space-y-1.5">
                <label htmlFor="video-file-input" className="block text-xs font-semibold text-foreground">
                  فایل ویدیو <span className="text-rose-600">*</span>
                </label>
                <div className="rounded-xl border border-dashed border-[#B8CDE2] bg-muted/25 p-4 text-center dark:border-[#52749A]">
                  <input
                    ref={fileInputRef}
                    id="video-file-input"
                    type="file"
                    accept="video/*,.mp4,.webm,.mov,.m4v,.ogg"
                    className="sr-only"
                    onChange={(e) => handleChooseFile(e.target.files?.[0])}
                  />
                  <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F0FC] text-[#245EA8] dark:bg-[#203B5B] dark:text-[#B2D3F8]">
                    <Film className="h-5 w-5" />
                  </div>
                  {videoFile ? (
                    <div className="space-y-1">
                      <p dir="auto" className="truncate text-xs font-semibold text-foreground">
                        {videoFile.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatFileSize(videoFile.size)}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      فرمت‌های مجاز: MP4، WebM، MOV (حداکثر ۱۰۰ مگابایت)
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={saveMutation.isPending}
                    onClick={() => fileInputRef.current?.click()}
                    className={`${SECONDARY} mt-3`}
                  >
                    <Upload className="h-4 w-4" />
                    {videoFile ? 'تغییر فایل ویدیو' : 'انتخاب فایل ویدیو'}
                  </button>
                </div>

                {uploadProgress !== null && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>در حال آپلود...</span>
                      <span>{toPersianDigits(uploadProgress)}٪</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-[#245488] transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  خدمات مرتبط با این ویدیو
                </span>
                <span className="text-[11px] font-semibold text-[#245EA8] dark:text-[#B2D3F8]">
                  {toPersianDigits(selectedServiceIds.length)} خدمت انتخاب شده
                </span>
              </div>
              <p className="text-[11px] leading-5 text-muted-foreground">
                هنگام انتخاب این خدمات در فرم ثبت تیکت، وجود این ویدیو به دانشجو اطلاع داده می‌شود.
              </p>

              <div className="overflow-hidden rounded-xl border border-border">
                <div className="relative border-b border-border p-2">
                  <Search className="pointer-events-none absolute start-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="جستجوی خدمت..."
                    className="h-9 w-full rounded-lg border border-border bg-card ps-8 pe-3 text-xs text-foreground outline-none focus:border-[#4388D6]"
                  />
                </div>
                <div className="max-h-44 divide-y divide-border overflow-y-auto">
                  {servicesQuery.isLoading ? (
                    <div className="p-4">
                      <LoadingSpinner size="sm" />
                    </div>
                  ) : filteredServicesForModal.length === 0 ? (
                    <p className="p-3 text-center text-xs text-muted-foreground">
                      خدمتی یافت نشد.
                    </p>
                  ) : (
                    filteredServicesForModal.map((s) => (
                      <label
                        key={s.id}
                        className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs transition-colors ${
                          selectedServiceIds.includes(s.id)
                            ? 'bg-[#EDF4FD] dark:bg-[#203B5B]'
                            : 'hover:bg-muted/50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedServiceIds.includes(s.id)}
                          onChange={() => toggleServiceId(s.id)}
                          disabled={saveMutation.isPending}
                          className="h-4 w-4 shrink-0 accent-[#245EA8]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-foreground">
                            {s.name}
                          </span>
                          {s.categoryName && (
                            <span className="block text-[11px] text-muted-foreground">
                              {s.categoryName}
                            </span>
                          )}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={resetModal}
              className={SECONDARY}
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className={PRIMARY}
            >
              {saveMutation.isPending && (
                <RefreshCw className="h-4 w-4 animate-spin" />
              )}
              {saveMutation.isPending
                ? 'در حال ذخیره...'
                : modalMode === 'create'
                  ? 'آپلود ویدیو'
                  : 'ذخیره تغییرات'}
            </button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={deletingVideo !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeletingVideo(null);
        }}
      >
        <DialogHeader>
          <DialogTitle>حذف ویدیوی آموزشی</DialogTitle>
          <DialogDescription>
            آیا از حذف ویدیوی «{deletingVideo?.title}» اطمینان دارید؟ این عملیات قابل بازگشت نیست.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button
            type="button"
            disabled={deleteMutation.isPending}
            onClick={() => setDeletingVideo(null)}
            className={SECONDARY}
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={deleteMutation.isPending}
            onClick={() => deletingVideo && deleteMutation.mutate(deletingVideo.id)}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-destructive px-4 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {deleteMutation.isPending && (
              <RefreshCw className="h-4 w-4 animate-spin" />
            )}
            حذف ویدیو
          </button>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
