import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getStoredTokens, SOCKET_URL } from '../lib/api';
import { useAuth } from './AuthContext';

const SocketContext = createContext<Socket | null>(null);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const { accessToken } = getStoredTokens();
    if (!user || !accessToken) {
      setSocket(null);
      return;
    }

    const s = io(SOCKET_URL, {
      auth: (cb) => cb({ token: getStoredTokens().accessToken }),
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    s.on('connect', () => {
      if (user.role === 'INVIGILATOR' || user.role === 'ORG_ADMIN' || user.role === 'SUPER_ADMIN') {
        s.emit('join:invigilator', { organizationId: user.organizationId });
      }
    });

    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [user]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
};

export function useSocket() {
  return useContext(SocketContext);
}
