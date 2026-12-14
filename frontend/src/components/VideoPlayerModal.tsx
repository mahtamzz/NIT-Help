import React, { useEffect, useState } from 'react';
import { TutorialVideoSummary } from '@nit-help/shared';
import { api, getErrorMessage } from '@/lib/api';
import { LoadingSpinner } from '@/components/ui/empty-state';
import { AlertCircle, Film, RefreshCw, X } from 'lucide-react';

interface VideoPlayerModalProps {
  video: TutorialVideoSummary | null;
  onClose: () => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  video,
  onClose,
}) => {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (!video) {
      setVideoUrl(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    let objectUrl: string | null = null;

    setIsLoading(true);
    setError(null);
    setVideoUrl(null);

    api
      .get(`/videos/${video.id}/stream`, {
        responseType: 'blob',
        signal: controller.signal,
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        const blob =
          res.data instanceof Blob
            ? res.data
            : new Blob([res.data], { type: video.mimeType || 'video/mp4' });
        objectUrl = URL.createObjectURL(blob);
        setVideoUrl(objectUrl);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [video, retryToken]);

  useEffect(() => {
    if (!video) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [video, onClose]);

  if (!video) return null;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-player-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
    >
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-50 w-full max-w-3xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#173B63] text-white dark:bg-[#245488]">
              <Film className="h-4 w-4" />
            </span>
            <h3
              id="video-player-title"
              className="truncate text-sm font-extrabold text-foreground sm:text-base"
            >
              {video.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پخش‌کننده ویدیو"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="bg-slate-950/95 p-3 sm:p-4">
          {isLoading ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 text-slate-200">
              <LoadingSpinner size="lg" />
              <p className="text-xs">در حال بارگذاری ویدیوی آموزشی...</p>
            </div>
          ) : error ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center text-slate-200">
              <AlertCircle className="h-8 w-8 text-rose-400" />
              <p className="text-sm">{error}</p>
              <button
                type="button"
                onClick={() => setRetryToken((t) => t + 1)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25"
              >
                <RefreshCw className="h-4 w-4" />
                تلاش مجدد
              </button>
            </div>
          ) : videoUrl ? (
            <video
              key={videoUrl}
              src={videoUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[70vh] w-full rounded-xl bg-black outline-none"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};
