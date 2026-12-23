import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { BrandingConfig, UserSummary } from '@examguard/types';
import { DEFAULT_BRANDING } from '@examguard/config';
import { apiFetch, clearStoredTokens, getStoredTokens, setStoredTokens } from '../lib/api';

interface OrganizationInfo {
  id: string;
  name: string;
  slug: string;
  branding: BrandingConfig;
}

interface AuthContextValue {
  user: UserSummary | null;
  organization: OrganizationInfo | null;
  branding: BrandingConfig;
  loading: boolean;
  login: (email: string, password: string, mfaCode?: string) => Promise<{ mfaRequired?: boolean; user?: UserSummary }>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  organization: null,
  branding: DEFAULT_BRANDING,
  loading: true,
  login: async () => ({}),
  logout: async () => {},
  refreshProfile: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserSummary | null>(null);
  const [organization, setOrganization] = useState<OrganizationInfo | null>(null);
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);

  const applyBranding = useCallback((cfg: BrandingConfig) => {
    setBranding(cfg);
    document.title = `${cfg.appName} — ${cfg.tagline}`;
  }, []);

  const refreshProfile = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      try {
        const pub = await apiFetch<{ branding: BrandingConfig }>('/public/branding', { skipAuth: true });
        if (pub?.branding) applyBranding(pub.branding);
      } catch {
        // Use default branding when API is unreachable
      }
      setLoading(false);
      return;
    }

    try {
      const me = await apiFetch<{ user: UserSummary; organization?: OrganizationInfo }>('/auth/me');
      setUser(me.user);
      if (me.organization) {
        setOrganization(me.organization);
        applyBranding(me.organization.branding);
      }
    } catch {
      clearStoredTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyBranding]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = async (email: string, password: string, mfaCode?: string) => {
    const res = await apiFetch<{
      mfaRequired?: boolean;
      accessToken?: string;
      refreshToken?: string;
      user?: UserSummary;
      organization?: OrganizationInfo;
    }>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, password, mfaCode }),
    });

    if (res.mfaRequired) {
      return { mfaRequired: true };
    }

    if (res.accessToken && res.user) {
      queryClient.clear();
      setStoredTokens(res.accessToken, res.refreshToken);
      setUser(res.user);
      if (res.organization) {
        setOrganization(res.organization);
        applyBranding(res.organization.branding);
      }
      return { user: res.user };
    }
    return {};
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore network failure on logout
    }
    clearStoredTokens();
    queryClient.clear();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, organization, branding, loading, login, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  return useContext(AuthContext);
}
