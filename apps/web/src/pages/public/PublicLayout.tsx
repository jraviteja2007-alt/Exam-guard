import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, Moon, ShieldCheck, Sun, X } from 'lucide-react';
import { Button } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

const navLinks = [
  { to: '/', label: 'Home', end: true },
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/solutions', label: 'Solutions' },
  { to: '/security-privacy', label: 'Security & Privacy' },
  { to: '/help-centre', label: 'Help Centre' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

export const PublicLayout: React.FC = () => {
  const { branding, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const portalPath =
    user?.role === 'CANDIDATE'
      ? '/candidate'
      : user?.role === 'INVIGILATOR'
        ? '/command-centre'
        : user
          ? '/portal'
          : '/login';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-3 shrink-0 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs transition-colors group-hover:bg-blue-600 dark:bg-blue-600">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="leading-tight min-w-0">
              <span className="block truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                {branding.appName}
              </span>
              <span className="hidden sm:block max-w-[220px] truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {branding.tagline}
              </span>
            </span>
          </Link>

          <nav className="hidden xl:flex items-center gap-1" aria-label="Main navigation">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-100 text-slate-900 font-semibold dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            <div className="hidden sm:flex items-center gap-2">
              {user ? (
                <Link to={portalPath}>
                  <Button size="sm">Open Workspace</Button>
                </Link>
              ) : (
                <>
                  <Link to="/login">
                    <Button variant="ghost" size="sm">
                      Sign In
                    </Button>
                  </Link>
                  <Link to="/register">
                    <Button size="sm">Get Started</Button>
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle mobile menu"
              className="xl:hidden rounded-xl border border-slate-200 p-2 text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 xl:hidden dark:border-slate-800 dark:bg-slate-900">
            <nav className="grid grid-cols-2 gap-1">
              {navLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-3 flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <Link to="/login" className="flex-1" onClick={() => setMobileOpen(false)}>
                <Button variant="outline" className="w-full" size="sm">
                  Sign In
                </Button>
              </Link>
              <Link to="/register" className="flex-1" onClick={() => setMobileOpen(false)}>
                <Button className="w-full" size="sm">
                  Get Started
                </Button>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-8 md:grid-cols-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 font-bold text-slate-900 dark:text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-600">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <span>{branding.appName}</span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">{branding.tagline}</p>
              <p className="text-xs text-slate-500">Support: {branding.supportEmail}</p>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Platform</h3>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link to="/features" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">AI Proctoring Features</Link></li>
                <li><Link to="/how-it-works" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">How It Works</Link></li>
                <li><Link to="/solutions" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">Institutional Solutions</Link></li>
                <li><Link to="/ai-lab" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">AI Monitoring Lab</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Login Portals</h3>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link to="/login/candidate" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">Candidate Login</Link></li>
                <li><Link to="/login/invigilator" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">Invigilator Login</Link></li>
                <li><Link to="/login/examiner" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">Examiner Login</Link></li>
                <li><Link to="/login/admin" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">Admin & Support Login</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Governance</h3>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link to="/security-privacy" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">Privacy & Data Protection</Link></li>
                <li><Link to="/security-privacy#terms" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">Terms & Conditions</Link></li>
                <li><Link to="/security-privacy#accessibility" className="text-slate-600 hover:text-blue-600 dark:text-slate-400">WCAG 2.2 AA Accessibility</Link></li>
              </ul>
            </div>
          </div>

          <div className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-slate-800 flex flex-col sm:flex-row justify-between gap-2">
            <span>{branding.copyrightText}</span>
            <span>Operated by {branding.organizationLegalName}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
