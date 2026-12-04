import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserRole } from '@nit-help/shared';
import { api, setAuthToken } from '@/lib/api';

export interface AuthUser {
  id: string;
  nationalId: string;
  email: string | null;
  username?: string | null;
  emailPromptDismissed?: boolean;
  fullName: string;
  role: UserRole;
  departmentId?: string | null;
  departmentName?: string | null;
}

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (nationalId: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (patch: Partial<AuthUser>) => void;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore session via HTTP-only refresh cookie
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const { data } = await api.post('/auth/refresh');
        setAuthToken(data.accessToken);
        setUser(data.user);
      } catch (err) {
        setAuthToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
  }, []);

  const login = async (nationalId: string, pass: string) => {
    const { data } = await api.post('/auth/login', { nationalId, password: pass });
    setAuthToken(data.accessToken);
    setUser(data.user);
  };

  const updateUser = (patch: Partial<AuthUser>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const logout = async () => {
    const currentUserId = user?.id;
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore error on logout
    } finally {
      if (currentUserId) {
        sessionStorage.removeItem(`nit_email_prompt_snoozed_${currentUserId}`);
      }
      setAuthToken(null);
      setUser(null);
    }
  };

  const hasRole = (...roles: UserRole[]) => {
    if (!user) return false;
    return roles.includes(user.role);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        updateUser,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

