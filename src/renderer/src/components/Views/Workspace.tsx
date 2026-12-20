import { DeviceList } from "../DeviceList/DeviceList";
import { FolderTree } from "../FolderTree/FolderTree";
import { ShareFiles } from "../ShareFiles/ShareFiles";
import { TransferProgress } from "../TransferProgress/TransferProgress";

/** The three-column Devices workspace. */
export function Workspace() {
  return (
    <main className="workspace">
      <DeviceList />

      <section className="middle-panel">
        <ShareFiles />
        <TransferProgress />
      </section>

      <FolderTree />
    </main>
  );
}
