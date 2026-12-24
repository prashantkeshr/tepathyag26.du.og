import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { useToast } from "@/components/ui/Toast";
import { CallPanel, IncomingCallBanner } from "@/features/chat/components/CallPanel";
import { db } from "@/services/storage/db";
import { onAlert, type Alert } from "@/services/alerts/alerts";
import { acceptCall, declineCall, endCall, getCall, subscribeCall, toggleTrack } from "@/services/calls/calls";

/** The call screen and message pop-ups, shown above whatever page is open. */
export function LiveLayer() {
  const navigate = useNavigate();
  const { show } = useToast();
  const call = useSyncExternalStore(subscribeCall, getCall);
  const name = useLiveQuery(
    async () => (call ? (await db.conversations.get(call.conversationId))?.peerNickname : undefined),
    [call?.conversationId],
  );
  const [alert, setAlert] = useState<(Alert & { name: string }) | null>(null);

  useEffect(
    () =>
      onAlert(async (a) => {
        if (a.systemOnly) return;
        const conversation = await db.conversations.get(a.conversationId);
        setAlert({ ...a, name: conversation?.peerNickname ?? "Someone" });
      }),
    [],
  );
  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setAlert(null), 6000);
    return () => clearTimeout(timer);
  }, [alert]);

  const accept = async (audioOnly: boolean) => {
    const error = await acceptCall(audioOnly);
    if (error) show(error, "danger");
  };

  return (
    <>
      {alert && (
        <button
          onClick={() => {
            navigate(`/chats/${alert.conversationId}`);
            setAlert(null);
          }}
          className="fixed right-4 top-4 z-50 max-w-xs rounded-[var(--radius-md)] border border-border-strong bg-surface-2 px-4 py-3 text-left shadow-lg"
        >
          <p className="text-sm font-semibold text-text-primary">{alert.name}</p>
          <p className="truncate text-[13px] text-text-secondary">{alert.text}</p>
        </button>
      )}

      {call && call.direction === "in" && call.status === "ringing" && (
        <div role="alertdialog" aria-label="Incoming call" className="fixed inset-x-0 top-0 z-50 bg-surface shadow-lg">
          <IncomingCallBanner
            peerNickname={name ?? "Someone"}
            kind={call.kind}
            onAcceptVideo={() => accept(false)}
            onAcceptAudioOnly={() => accept(true)}
            onDecline={declineCall}
          />
        </div>
      )}

      {call && !(call.direction === "in" && call.status === "ringing") && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black">
          <CallPanel
            kind={call.kind}
            peerNickname={name ?? "Someone"}
            localStream={call.local}
            remoteStream={call.remote}
            micEnabled={call.micOn}
            cameraEnabled={call.cameraOn}
            onToggleMic={() => toggleTrack("audio")}
            onToggleCamera={() => toggleTrack("video")}
            onEndCall={() => endCall()}
          />
        </div>
      )}
    </>
  );
}
