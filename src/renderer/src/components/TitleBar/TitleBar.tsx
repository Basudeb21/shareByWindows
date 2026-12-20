import { NetworkStatus } from "./NetworkStatus";
import { WindowControls } from "./WindowControls";

export function TitleBar() {
  return (
    <header className="titlebar">
      <WindowControls />

      <div className="brand">
        <div className="brand-icon">S</div>
        <span>ShareBy</span>
      </div>

      <NetworkStatus />
    </header>
  );
}
