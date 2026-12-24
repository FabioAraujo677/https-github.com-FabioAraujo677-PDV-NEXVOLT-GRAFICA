import React, { useCallback, useEffect, useRef, useState } from "react";
import { User } from "../types";
import {
  ACTIVE_SESSIONS_PING_KEY,
  ActiveSessionRecord,
  HEARTBEAT_INTERVAL_MS,
  POLL_INTERVAL_MS,
  buildLocalCurrentSession,
  disconnectAllOtherDeviceSessions,
  disconnectRemoteDeviceSession,
  fetchOnlineSessionsForUser,
  getApproximateLocation,
  getOrCreateDeviceId,
  isPrimaryOrMasterAdmin,
  playNewLoginSecurityChime,
  subscribeToActiveSessionsRealtime,
  upsertCurrentSessionHeartbeat,
} from "../utils/activeSessions";
import { getSuperdb } from "../services/superdb";
import { emitGlobalToast } from "../utils/globalFeedback";
import { ActiveSessionsModal } from "./ActiveSessionsModal";

interface ActiveSessionsPillProps {
  currentUser: User;
  onForceLogout?: (options?: { remoteForceLogout?: boolean }) => void;
}

export const ActiveSessionsPill = React.memo(function ActiveSessionsPill({
  currentUser,
  onForceLogout,
}: ActiveSessionsPillProps) {
  const userId = String(currentUser?.id || "").trim();
  const isAdminMonitor = isPrimaryOrMasterAdmin(currentUser);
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
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [disconnectingAll, setDisconnectingAll] = useState(false);

  const handleForcedDisconnect = useCallback(() => {
    if (revocationHandledRef.current) return;
    revocationHandledRef.current = true;
    playNewLoginSecurityChime();
    if (onForceLogout) {
      onForceLogout({ remoteForceLogout: true });
    }
  }, [onForceLogout]);

  const refreshSessionsList = useCallback(
    async (showSpinner = false) => {
      if (!userId) return;
      if (showSpinner) setIsRefreshing(true);
      try {
        const result = await fetchOnlineSessionsForUser(currentUser);

        if (result.currentRevoked) {
          handleForcedDisconnect();
          return;
        }

        setSessions(result.sessions);

        // Only primary Admin / Master Admin receives sound chime & alerts for new logins
        if (!isAdminMonitor) return;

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
    [currentUser, userId, isAdminMonitor, handleForcedDisconnect]
  );

  // Reset tracking when account changes
  useEffect(() => {
    hasSeededKnownDevicesRef.current = false;
    knownOnlineDevicesRef.current = new Set();
    revocationHandledRef.current = false;
  }, [userId]);

  // Registration, 30s heartbeat, Realtime listener, and 10s check (active for BOTH Admin & sub-users)
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const init = async () => {
      const firstBeat = await upsertCurrentSessionHeartbeat(currentUser);
      if (cancelled) return;
      if (firstBeat.forcedLogout) {
        handleForcedDisconnect();
        return;
      }

      await refreshSessionsList(false);

      const loc = await getApproximateLocation();
      if (cancelled) return;
      locationRef.current = loc;
      if (loc && loc !== "Localização não identificada") {
        const geoBeat = await upsertCurrentSessionHeartbeat(currentUser, {
          location: loc,
        });
        if (!cancelled && geoBeat.forcedLogout) {
          handleForcedDisconnect();
        }
      }
    };

    void init();

    // Realtime subscription on sessoes_ativas filtered by user_id
    const unsubscribeRealtime = subscribeToActiveSessionsRealtime(
      userId,
      deviceIdRef.current,
      {
        onForceLogoutSelf: handleForcedDisconnect,
        onSessionsChanged: () => {
          void refreshSessionsList(false);
        },
      }
    );

    // Heartbeat every 30 seconds
    const heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void upsertCurrentSessionHeartbeat(currentUser, {
        location: locationRef.current,
      }).then((res) => {
        if (res.forcedLogout) {
          handleForcedDisconnect();
        }
      });
    }, HEARTBEAT_INTERVAL_MS);

    // Periodic poll every 15 seconds to enforce immediate remote logout & refresh list
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void refreshSessionsList(false);
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void upsertCurrentSessionHeartbeat(currentUser, {
          location: locationRef.current,
        }).then((res) => {
          if (res.forcedLogout) {
            handleForcedDisconnect();
          } else {
            void refreshSessionsList(false);
          }
        });
      }
    };

    const handleFocus = () => {
      void refreshSessionsList(false);
    };

    const handleOnline = () => {
      void upsertCurrentSessionHeartbeat(currentUser, {
        location: locationRef.current,
      }).then((res) => {
        if (res.forcedLogout) {
          handleForcedDisconnect();
        } else {
          void refreshSessionsList(false);
        }
      });
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === ACTIVE_SESSIONS_PING_KEY) {
        void refreshSessionsList(false);
      }
    };

    const client = getSuperdb();
    let authUnsubscribe: (() => void) | null = null;
    if (client?.auth && typeof client.auth.onAuthStateChange === "function") {
      const subRes = client.auth.onAuthStateChange((event: string) => {
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          void upsertCurrentSessionHeartbeat(currentUser, {
            location: locationRef.current,
          }).then((res) => {
            if (res.forcedLogout) {
              handleForcedDisconnect();
            } else {
              void refreshSessionsList(false);
            }
          });
        }
      });
      if (subRes?.data?.subscription?.unsubscribe) {
        authUnsubscribe = () => subRes.data.subscription.unsubscribe();
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    window.addEventListener("storage", handleStorage);

    return () => {
      cancelled = true;
      unsubscribeRealtime();
      if (authUnsubscribe) authUnsubscribe();
      window.clearInterval(heartbeatTimer);
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("storage", handleStorage);
    };
  }, [currentUser, userId, refreshSessionsList, handleForcedDisconnect]);

  // Fast 5s refresh while the ActiveSessionsModal is open so new devices appear right away
  useEffect(() => {
    if (!isModalOpen || !userId) return;
    const modalTimer = window.setInterval(() => {
      void refreshSessionsList(false);
    }, 5000);
    return () => window.clearInterval(modalTimer);
  }, [isModalOpen, userId, refreshSessionsList]);

  const handleDisconnect = async (target: ActiveSessionRecord) => {
    if (!userId || !isAdminMonitor) return;
    setDisconnectingId(target.device_id);
    try {
      const targetUserId = sessions[0]?.user_id || userId;
      const res = await disconnectRemoteDeviceSession(targetUserId, target);
      if (res.success) {
        setSessions((prev) =>
          prev.filter((s) => s.device_id !== target.device_id)
        );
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

  const handleDisconnectAllOthers = async () => {
    if (!userId || !isAdminMonitor) return;
    setDisconnectingAll(true);
    try {
      const targetUserId = sessions[0]?.user_id || userId;
      const res = await disconnectAllOtherDeviceSessions(
        targetUserId,
        deviceIdRef.current
      );
      if (res.success) {
        setSessions((prev) =>
          prev.filter((s) => s.device_id === deviceIdRef.current)
        );
        knownOnlineDevicesRef.current = new Set([deviceIdRef.current]);
        emitGlobalToast(
          "Todos os outros aparelhos foram desconectados.",
          "status"
        );
      } else {
        emitGlobalToast(
          res.error || "Não foi possível desconectar os outros aparelhos.",
          "error"
        );
      }
    } finally {
      setDisconnectingAll(false);
    }
  };

  // Attendants / sub-users register silently and listen for remote force_logout,
  // but NEVER see the header pill or disconnect modal.
  if (!isAdminMonitor) {
    return null;
  }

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
        disconnectingId={disconnectingId}
        disconnectingAll={disconnectingAll}
        onRefresh={() => void refreshSessionsList(true)}
        onDisconnect={(s) => void handleDisconnect(s)}
        onDisconnectAllOthers={() => void handleDisconnectAllOthers()}
      />
    </>
  );
});
