
import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { UserRole } from '@nit-help/shared';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Ticket,
  PlusCircle,
  Layers,
  Bell,
  BarChart3,
  Users,
  Building2,
  Settings2,
  ShieldAlert,
  GraduationCap,
  Video,
  X,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
}) => {
  const { hasRole } = useAuth();

  const isStaff = hasRole(
    UserRole.SPECIALIST,
    UserRole.MANAGER,
    UserRole.ADMIN,
  );

  const isManagerOrAdmin = hasRole(
    UserRole.MANAGER,
    UserRole.ADMIN,
  );

  const isAdmin = hasRole(UserRole.ADMIN);

  const navItems = [
    {
      to: '/',
      label: 'داشبورد کاربری',
      icon: LayoutDashboard,
      show: true,
    },
    {
      to: '/tickets',
      label: isStaff ? 'کارتابل تیکت‌ها' : 'تیکت‌های من',
      icon: Ticket,
      show: true,
    },
    {
      to: '/tickets/new',
      label: 'ثبت درخواست جدید',
      icon: PlusCircle,
      show: true,
    },
    {
      to: '/services',
      label: 'میز خدمت و کاتالوگ',
      icon: Layers,
      show: true,
    },
    {
      to: '/videos',
      label: 'ویدیوهای آموزشی',
      icon: Video,
      show: true,
    },
    {
      to: '/notifications',
      label: 'مرکز اعلان‌ها',
      icon: Bell,
      show: true,
    },
    {
      to: '/admin/reports',
      label: 'گزارش‌ها و تحلیل آماری',
      icon: BarChart3,
      show: isManagerOrAdmin,
    },
    {
      to: '/admin/users',
      label: 'مدیریت کاربران',
      icon: Users,
      show: isAdmin,
    },
    {
      to: '/admin/departments',
      label: 'مدیریت دپارتمان‌ها',
      icon: Building2,
      show: isAdmin,
    },
    {
      to: '/admin/services',
      label: 'تنظیمات خدمات',
      icon: Settings2,
      show: isAdmin,
    },
    {
      to: '/admin/audit',
      label: 'لاگ‌های امنیتی',
      icon: ShieldAlert,
      show: isAdmin,
    },
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/30 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex h-screen w-[280px] shrink-0 flex-col border-l border-border/70 bg-card/95 shadow-2xl shadow-slate-900/5 backdrop-blur-xl transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:translate-x-0 lg:shadow-none',
          isOpen ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        {/* Brand */}
        <div className="flex h-[76px] shrink-0 items-center justify-between border-b border-border/70 px-5">

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md shadow-primary/15">
              <GraduationCap className="h-6 w-6" />
            </div>

            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-primary">
                NIT-Help
              </h2>
              <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">
                سامانه یکپارچه میز خدمت
              </p>
            </div>
          </div>

          {onClose && (
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted lg:hidden"
              aria-label="بستن منو"
            >
              <X className="h-5 w-5" />
            </button>
          )}

        </div>

        {/* Navigation */}
        <div className="flex-1 overflow-y-auto px-4 py-6">

          <p className="mb-4 px-3 text-[11px] font-bold tracking-wide text-muted-foreground">
            منوی اصلی سامانه
          </p>

          <nav className="space-y-1.5">
            {navItems
              .filter((item) => item.show)
              .map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={onClose}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-3 text-[13px] font-medium transition-all duration-200',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-md shadow-primary/15'
                        : 'text-muted-foreground hover:bg-primary/5 hover:text-primary',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-white/70" />
                      )}

                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-200',
                          isActive
                            ? 'bg-white/15 text-white'
                            : 'bg-transparent text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary',
                        )}
                      >
                        <item.icon className="h-[18px] w-[18px]" />
                      </span>

                      <span className="truncate">
                        {item.label}
                      </span>
                    </>
                  )}
                </NavLink>
              ))}
          </nav>

        </div>

        {/* University Footer */}
        <div className="shrink-0 border-t border-border/70 p-4">
          <div className="rounded-2xl bg-muted/50 px-4 py-4 text-center">
            <p className="text-xs font-semibold text-foreground">
              دانشگاه صنعتی نوشیروانی بابل
            </p>

            <p className="mt-1.5 text-[10px] text-muted-foreground">
              نسخه ۱.۰ · سامانه میز خدمت
            </p>
          </div>
        </div>

      </aside>
    </>
  );
};
