import React, { useCallback, useEffect, useRef, useState } from "react";
import { User } from "../types";
import {
  ActiveSessionRecord,
  HEARTBEAT_INTERVAL_MS,
  POLL_INTERVAL_MS,
  buildLocalCurrentSession,
  disconnectRemoteDeviceSession,
  fetchOnlineSessionsForUser,
  getApproximateLocation,
  getOrCreateDeviceId,
  playNewLoginSecurityChime,
  upsertCurrentSessionHeartbeat,
} from "../utils/activeSessions";
import { emitGlobalToast } from "../utils/globalFeedback";
import { ActiveSessionsModal } from "./ActiveSessionsModal";

interface ActiveSessionsPillProps {
  currentUser: User;
  onForceLogout?: () => void;
}

export const ActiveSessionsPill = React.memo(function ActiveSessionsPill({
  currentUser,
  onForceLogout,
}: ActiveSessionsPillProps) {
  const userId = String(currentUser?.id || "").trim();
  const deviceIdRef = useRef<string>(getOrCreateDeviceId());
  const locationRef = useRef<string>("Localização não identificada");
  const knownOnlineDevicesRef = useRef<Set<string>>(new Set());
  const hasSeededKnownDevicesRef = useRef(false);
  const revocationHandledRef = useRef(false);

  const [sessions, setSessions] = useState<ActiveSessionRecord[]>(() =>
    userId ? [buildLocalCurrentSession(currentUser)] : []
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  const handleForcedDisconnect = useCallback(() => {
    if (revocationHandledRef.current) return;
    revocationHandledRef.current = true;
    playNewLoginSecurityChime();
    emitGlobalToast(
      "Esta sessão foi desconectada por outro aparelho.",
      "warning",
      { title: "Sessão Encerrada", silent: true, duration: 5000 }
    );
    if (onForceLogout) {
      window.setTimeout(() => {
        onForceLogout();
      }, 1200);
    }
  }, [onForceLogout]);

  const refreshSessionsList = useCallback(
    async (showSpinner = false) => {
      if (!userId) return;
      if (showSpinner) setIsRefreshing(true);
      try {
        const result = await fetchOnlineSessionsForUser(currentUser);
        setTableMissing(result.tableMissing);

        if (result.currentRevoked) {
          handleForcedDisconnect();
          return;
        }

        setSessions(result.sessions);

        // Detect newly connected devices on THIS SAME account (excluding current device)
        const currentIds = new Set(result.sessions.map((s) => s.device_id));
        if (!hasSeededKnownDevicesRef.current) {
          knownOnlineDevicesRef.current = currentIds;
          hasSeededKnownDevicesRef.current = true;
        } else {
          for (const session of result.sessions) {
            if (
              session.device_id !== deviceIdRef.current &&
              !knownOnlineDevicesRef.current.has(session.device_id)
            ) {
              playNewLoginSecurityChime();
              emitGlobalToast(
                `Novo acesso nesta conta: ${session.device_name}`,
                "warning",
                {
                  title: "Alerta de Segurança",
                  silent: true,
                  duration: 6500,
                }
              );
            }
          }
          knownOnlineDevicesRef.current = currentIds;
        }
      } finally {
        if (showSpinner) setIsRefreshing(false);
      }
    },
    [currentUser, userId, handleForcedDisconnect]
  );

  // Reset tracking when account changes
  useEffect(() => {
    hasSeededKnownDevicesRef.current = false;
    knownOnlineDevicesRef.current = new Set();
    revocationHandledRef.current = false;
  }, [userId]);

  // Initial registration, non-blocking location lookup, 45s heartbeat, and 12s visibility-aware polling
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const init = async () => {
      // 1. Register immediately without waiting for IP geolocation
      const firstBeat = await upsertCurrentSessionHeartbeat(currentUser, {
        isFreshLogin: true,
      });
      if (cancelled) return;
      setTableMissing(firstBeat.tableMissing);

      // 2. Fetch active devices list immediately
      await refreshSessionsList(false);

      // 3. Resolve approximate city/state asynchronously (never blocks screen)
      const loc = await getApproximateLocation();
      if (cancelled) return;
      locationRef.current = loc;
      if (loc && loc !== "Localização não identificada") {
        await upsertCurrentSessionHeartbeat(currentUser, {
          isFreshLogin: false,
          location: loc,
        });
      }
    };

    void init();

    // Heartbeat every 45 seconds while tab is open
    const heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void upsertCurrentSessionHeartbeat(currentUser, {
        location: locationRef.current,
      }).then((res) => {
        if (!res.ok && res.record.is_active === false) {
          handleForcedDisconnect();
        }
      });
    }, HEARTBEAT_INTERVAL_MS);

    // Lightweight poll every 12 seconds to detect new logins & remote disconnects
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void refreshSessionsList(false);
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshSessionsList(false);
      }
    };

    const handleFocus = () => {
      void refreshSessionsList(false);
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeatTimer);
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [currentUser, userId, refreshSessionsList, handleForcedDisconnect]);

  const handleDisconnect = async (target: ActiveSessionRecord) => {
    if (!userId) return;
    setDisconnectingId(target.id);
    try {
      const res = await disconnectRemoteDeviceSession(userId, target);
      if (res.success) {
        setSessions((prev) => prev.filter((s) => s.id !== target.id));
        knownOnlineDevicesRef.current.delete(target.device_id);
        emitGlobalToast(
          `Aparelho desconectado: ${target.device_name}`,
          "status"
        );
      } else {
        emitGlobalToast(res.error || "Não foi possível desconectar.", "error");
      }
    } finally {
      setDisconnectingId(null);
    }
  };

  const onlineCount = Math.max(1, sessions.length);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setIsModalOpen(true);
          void refreshSessionsList(true);
        }}
        title="Ver aparelhos conectados neste login agora"
        className="flex items-center gap-1 text-[8.5px] sm:text-[9px] text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-400/45 hover:border-emerald-300 px-2 py-0.5 rounded-full font-mono font-bold cursor-pointer select-none whitespace-nowrap transition-colors shrink-0"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
        <span>{onlineCount} Online</span>
      </button>

      <ActiveSessionsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        sessions={sessions}
        currentDeviceId={deviceIdRef.current}
        accountLabel={currentUser.email || currentUser.username || currentUser.name}
        isRefreshing={isRefreshing}
        tableMissing={tableMissing}
        disconnectingId={disconnectingId}
        onRefresh={() => void refreshSessionsList(true)}
        onDisconnect={(s) => void handleDisconnect(s)}
      />
    </>
  );
});
