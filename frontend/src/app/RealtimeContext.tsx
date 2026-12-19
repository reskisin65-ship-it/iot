import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import { apiOrigin } from "../services/api";

type RealtimeContextValue = {
  socket: Socket | null;
  connected: boolean;
};

const RealtimeContext = createContext<RealtimeContextValue>({
  socket: null,
  connected: false,
});

export function RealtimeProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const connection = io(apiOrigin, {
      withCredentials: true,
      transports: ["websocket", "polling"],
    });
    connection.on("connect", () => {
      setSocket(connection);
      setConnected(true);
    });
    connection.on("disconnect", () => setConnected(false));
    connection.on("connect_error", () => {
      setSocket(connection);
      setConnected(false);
    });
    return () => {
      connection.disconnect();
    };
  }, [enabled]);

  const value = useMemo(() => ({ socket, connected }), [socket, connected]);
  return (
    <RealtimeContext.Provider value={value}>
      {children}
    </RealtimeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRealtime() {
  return useContext(RealtimeContext);
}
