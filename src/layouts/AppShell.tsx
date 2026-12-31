import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/services/storage/db";
import { keepData } from "@/services/storage/persist";
import { readInvite } from "@/features/connect/invite";
import { reconnectContacts, syncContacts } from "@/services/contacts/contacts";
import { connectedServices } from "@/services/webrtc/activeConnections";
import { LiveLayer } from "@/layouts/LiveLayer";
import { Sidebar } from "@/layouts/Sidebar";
import { MobileTopBar, BottomNav } from "@/layouts/MobileChrome";
import { CommandPalette } from "@/components/ui/CommandPalette";

const PUBLIC_PATHS = ["/", "/about", "/discover", "/rooms", "/chats/new"];

export function AppShell() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  // An invite link opens the connect screen; the code leaves the address bar.
  useEffect(() => {
    if (!hash.startsWith("#join=")) return;
    const invite = readInvite(hash);
    navigate("/chats/new", { replace: true, state: invite ? { invite } : null });
  }, [hash, navigate]);
  // A file dropped outside a drop area must not make the browser leave the app.
  useEffect(() => {
    const block = (e: DragEvent) => e.dataTransfer?.types.includes("Files") && e.preventDefault();
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const profileCheck = useLiveQuery(
    async () => ({ resolved: true, exists: (await db.profile.get("local")) !== undefined }),
    [],
    { resolved: false, exists: false },
  );

  useEffect(() => {
    if (!profileCheck.exists) return;
    syncContacts();
    db.contacts.count().then((n) => {
      if (n) keepData();
    });
    const wake = () => !document.hidden && navigator.onLine && reconnectContacts();
    const leave = () => connectedServices().forEach(([, s]) => s.sendExt({ type: "renew" }));
    window.addEventListener("pagehide", leave);
    // Only some browsers report the kind of network; "change" alone also fires
    // for mere speed estimates.
    const network = (navigator as Navigator & { connection?: EventTarget & { type?: string } }).connection;
    let kind = network?.type;
    const moved = () => {
      if (network?.type === kind) return;
      kind = network?.type;
      setTimeout(wake, 1000);
    };
    network?.addEventListener("change", moved);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("pagehide", leave);
      network?.removeEventListener("change", moved);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [profileCheck.exists]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const isMeta = e.metaKey || e.ctrlKey;
      if (isMeta && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  // An open chat takes the whole screen on phones.
  const inChat = /^\/chats\/.+/.test(pathname);

  if (!profileCheck.resolved) return null;
  // Informational pages stay reachable without a profile — search crawlers
  // (which never have one) would otherwise be redirected off every public
  // URL and index /onboarding instead. Everything that acts on personal
  // data still requires a profile; Home invites profile-less visitors to
  // create one instead of forcing a redirect.
  if (!profileCheck.exists && !PUBLIC_PATHS.includes(pathname)) return <Navigate to="/onboarding" replace />;

  return (
    <div className="flex h-dvh min-h-dvh overflow-hidden bg-bg text-text-primary">
      <Sidebar onOpenCommandPalette={() => setPaletteOpen(true)} />
      <div className="flex min-w-0 flex-1 flex-col">
        {!inChat && <MobileTopBar onOpenCommandPalette={() => setPaletteOpen(true)} />}
        <main className={`min-h-0 flex-1 overflow-y-auto lg:pb-0 ${inChat ? "" : "pb-[calc(64px+env(safe-area-inset-bottom))]"}`}>
          <Outlet />
        </main>
      </div>
      {!inChat && <BottomNav />}
      <LiveLayer />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
