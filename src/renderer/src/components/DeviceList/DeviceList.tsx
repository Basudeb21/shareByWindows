import { RefreshCw, Search, SearchX } from "lucide-react";
import { useMemo } from "react";
import { useConnectionStore } from "../../stores/connectionStore";
import { filterDevices, useDeviceStore, withConnectedDevices } from "../../stores/deviceStore";
import { EmptyState } from "../common/EmptyState";
import { DeviceCard } from "./DeviceCard";

export function DeviceList() {
  const discovered = useDeviceStore((state) => state.devices);
  const connections = useConnectionStore((state) => state.connections);
  const search = useDeviceStore((state) => state.search);
  const refreshing = useDeviceStore((state) => state.refreshing);
  const setSearch = useDeviceStore((state) => state.setSearch);
  const refresh = useDeviceStore((state) => state.refresh);

  const devices = useMemo(() => withConnectedDevices(discovered, connections), [discovered, connections]);

  const visible = useMemo(() => filterDevices(devices, search), [devices, search]);

  return (
    <aside className="panel devices-panel">
      <div className="panel-heading">
        <div>
          <h2>Devices</h2>
          <p>Nearby devices</p>
        </div>
        <span className="online-count">{String(devices.length).padStart(2, "0")}</span>
      </div>

      <div className="search-box">
        <Search size={13} />
        <input
          type="text"
          placeholder="Search..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <div className="device-list">
        {visible.length > 0 ? (
          visible.map((device) => <DeviceCard key={device.id} device={device} />)
        ) : devices.length === 0 ? (
          <EmptyState
            icon={<Search size={28} />}
            title="Searching for devices..."
            description="Looking for nearby ShareBy devices."
          />
        ) : (
          <EmptyState icon={<SearchX size={28} />} title="No devices found." />
        )}
      </div>

      <button type="button" className="refresh-btn" disabled={refreshing} onClick={() => void refresh()}>
        <RefreshCw size={11} className={refreshing ? "spin" : undefined} /> Refresh Devices
      </button>
    </aside>
  );
}
