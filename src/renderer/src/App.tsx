import { ConnectionModal } from "./components/ConnectionModal/ConnectionModal";
import { Toasts } from "./components/common/Toasts";
import { NavBar } from "./components/NavBar/NavBar";
import { TitleBar } from "./components/TitleBar/TitleBar";
import { HistoryView } from "./components/Views/HistoryView";
import { TransfersView } from "./components/Views/TransfersView";
import { Workspace } from "./components/Views/Workspace";
import { useNetworkStatus } from "./hooks/useNetworkStatus";
import { useShareByEvents } from "./hooks/useShareByEvents";
import { useAppStore } from "./stores/appStore";

export default function App() {
  useShareByEvents();
  useNetworkStatus();

  const activeTab = useAppStore((state) => state.activeTab);

  return (
    <div className="app-container">
      <TitleBar />
      <NavBar />

      {activeTab === "devices" && <Workspace />}
      {activeTab === "history" && <HistoryView />}
      {activeTab === "transfers" && <TransfersView />}

      <ConnectionModal />
      <Toasts />
    </div>
  );
}
