import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { useToast } from "@/components/ui/Toast";
import { CallPanel, IncomingCallScreen } from "@/features/chat/components/CallPanel";
import { ring, silence } from "@/services/calls/ringtone";
import { getPref } from "@/utils/preferences";
import { chatName } from "@/utils/chatName";
import { db } from "@/services/storage/db";
import { onAlert, type Alert } from "@/services/alerts/alerts";
import { acceptCall, declineCall, endCall, getCall, subscribeCall } from "@/services/calls/calls";

/** The call screen and message pop-ups, shown above whatever page is open. */
export function LiveLayer() {
  const navigate = useNavigate();
  const { show } = useToast();
  const call = useSyncExternalStore(subscribeCall, getCall);
  const peer = useLiveQuery(
    async () => (call ? await db.conversations.get(call.conversationId) : undefined),
    [call?.conversationId],
  );
  const [alert, setAlert] = useState<(Alert & { name: string }) | null>(null);

  useEffect(
    () =>
      onAlert(async (a) => {
        if (a.systemOnly) return;
        const conversation = await db.conversations.get(a.conversationId);
        setAlert({ ...a, name: conversation ? chatName(conversation) : "Someone" });
      }),
    [],
  );
  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setAlert(null), 6000);
    return () => clearTimeout(timer);
  }, [alert]);

  // Rings while a call is waiting to be answered, unless the chat is muted.
  const ringing = call?.status === "ringing" ? call.direction : null;
  const muted = !!peer?.muted;
  useEffect(() => {
    if (!ringing || muted || getPref("sounds", "on") !== "on") return;
    ring(ringing === "in");
    return silence;
  }, [ringing, muted]);

  // A notification was tapped.
  useEffect(() => {
    const open = (e: MessageEvent) => typeof e.data?.openChat === "string" && navigate(`/chats/${e.data.openChat}`);
    navigator.serviceWorker?.addEventListener("message", open);
    return () => navigator.serviceWorker?.removeEventListener("message", open);
  }, [navigate]);

  // Shrunk so you can use the rest of the app during a call. Remembered per call.
  const [miniFor, setMiniFor] = useState<string | null>(null);
  const mini = !!call && miniFor === call.conversationId;
  if (!call && miniFor) setMiniFor(null);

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
        <IncomingCallScreen
          peerNickname={peer ? chatName(peer) : "Someone"}
          peerAvatar={peer?.peerAvatarDataUrl}
          kind={call.kind}
          onAccept={() => accept(false)}
          onAcceptAudioOnly={() => accept(true)}
          onDecline={declineCall}
        />
      )}

      {call && !(call.direction === "in" && call.status === "ringing") && (
        <div
          className={
            mini
              ? "fixed bottom-24 right-3 z-50 flex h-48 w-36 flex-col overflow-hidden rounded-2xl border border-white/20 bg-black shadow-2xl sm:h-44 sm:w-64"
              : "fixed inset-0 z-50 flex flex-col bg-black"
          }
        >
          <CallPanel
            call={call}
            peerNickname={peer ? chatName(peer) : "Someone"}
            peerAvatar={peer?.peerAvatarDataUrl}
            onEndCall={() => endCall()}
            compact={mini}
            onMinimize={() => {
              setMiniFor(call.conversationId);
              navigate(`/chats/${call.conversationId}`);
            }}
            onExpand={() => setMiniFor(null)}
          />
        </div>
      )}
    </>
  );
}
