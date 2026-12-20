import { ArrowUpDown, History, MonitorSmartphone } from "lucide-react";
import type { ComponentType } from "react";
import { useAppStore } from "../../stores/appStore";
import type { AppTab } from "../../types";

const TABS: { id: AppTab; label: string; Icon: ComponentType<{ size?: number }> }[] = [
  { id: "devices", label: "Devices", Icon: MonitorSmartphone },
  { id: "history", label: "History", Icon: History },
  { id: "transfers", label: "Transfers", Icon: ArrowUpDown },
];

export function NavBar() {
  const activeTab = useAppStore((state) => state.activeTab);
  const setActiveTab = useAppStore((state) => state.setActiveTab);

  return (
    <nav className="navbar">
      <div className="nav-links">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-btn${activeTab === id ? " active" : ""}`}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>
    </nav>
  );
}
