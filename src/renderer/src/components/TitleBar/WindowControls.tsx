import { api } from "../../services/shareBy";

export function WindowControls() {
  return (
    <div className="window-controls">
      <button className="window-btn close" type="button" aria-label="Close" title="Close" onClick={() => api().close()} />
      <button className="window-btn minimize" type="button" aria-label="Minimize" title="Minimize" onClick={() => api().minimize()} />
      <button className="window-btn maximize" type="button" aria-label="Maximize" title="Maximize / restore" onClick={() => api().maximize()} />
    </div>
  );
}
