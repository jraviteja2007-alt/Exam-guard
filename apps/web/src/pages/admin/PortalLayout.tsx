import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Bell,
  Building2,
  ClipboardList,
  Cpu,
  FileBarChart,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Laptop,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { UserRole } from '@examguard/types';
import { Button, StatusBadge } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  end?: boolean;
}

const PORTAL_NAV: NavItem[] = [
  { to: '/portal', label: 'Overview', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'TECH_SUPPORT'], end: true },
  { to: '/portal/organizations', label: 'Organizations', icon: Building2, roles: ['SUPER_ADMIN', 'ORG_ADMIN'] },
  { to: '/portal/centres', label: 'Examination Centres', icon: MapPin, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'TECH_SUPPORT'] },
  { to: '/portal/exams', label: 'Examinations & Question Bank', icon: ClipboardList, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'] },
  { to: '/portal/users?role=CANDIDATE', label: 'Candidates', icon: Users, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'] },
  { to: '/portal/users?role=EXAMINER', label: 'Examiners', icon: UserCheck, roles: ['SUPER_ADMIN', 'ORG_ADMIN'] },
  { to: '/portal/users?role=INVIGILATOR', label: 'Invigilators', icon: UserCheck, roles: ['SUPER_ADMIN', 'ORG_ADMIN'] },
  { to: '/command-centre', label: 'Live Monitoring', icon: Activity, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'] },
  { to: '/ai-lab', label: 'AI Lab', icon: Cpu, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR', 'TECH_SUPPORT'] },
  { to: '/portal/incidents', label: 'Incidents', icon: ShieldAlert, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'] },
  { to: '/portal/evidence', label: 'Evidence', icon: ImageIcon, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'] },
  { to: '/portal/results', label: 'Results', icon: Award, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'] },
  { to: '/portal/reports', label: 'Reports', icon: FileBarChart, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR'] },
  { to: '/portal/notifications', label: 'Notifications', icon: Bell, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'TECH_SUPPORT'] },
  { to: '/portal/devices', label: 'Devices', icon: Laptop, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'TECH_SUPPORT'] },
  { to: '/portal/ai-config', label: 'AI Configuration', icon: Sliders, roles: ['SUPER_ADMIN', 'ORG_ADMIN'] },
  { to: '/portal/audit-logs', label: 'Audit Logs', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'TECH_SUPPORT'] },
  { to: '/portal/settings', label: 'Settings', icon: Settings, roles: ['SUPER_ADMIN', 'ORG_ADMIN'] },
  { to: '/help-centre', label: 'Help', icon: HelpCircle, roles: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'TECH_SUPPORT'] },
];

export const PortalLayout: React.FC = () => {
  const { user, branding, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isNavActive = (item: NavItem) => {
    const [itemPath, itemSearch] = item.to.split('?');
    if (itemSearch) {
      return location.pathname === itemPath && location.search === `?${itemSearch}`;
    }
    return item.end ? location.pathname === itemPath : location.pathname.startsWith(itemPath);
  };

  const allowedNav = PORTAL_NAV.filter((item) => (user ? item.roles.includes(user.role) : false));

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar (Sticky full-height on desktop, slide-over drawer on mobile) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col transform border-r border-slate-200 bg-white transition-transform lg:sticky lg:top-0 lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <Link to="/" className="flex items-center gap-2 font-bold">
            <ShieldCheck className="h-5 w-5 text-blue-600" />
            <span className="truncate text-sm">{branding.appName}</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-500"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Portal navigation">
          {allowedNav.map((item) => {
            const active = isNavActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-2 dark:border-slate-700"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <StatusBadge tone="info" label={user?.role ?? 'Staff'} />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <span className="hidden sm:inline text-sm font-medium">{user?.fullName}</span>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
