import { CalendarClock, PackageOpen } from "lucide-react";
import Scene from "./Scene";
import styles from "./landing.module.css";

export default function EmailNotificationScene() {
  return (
    <div className={styles.inbox} role="group" aria-label="Example emails for low stock and product expiry">
      <Scene kind="envelope">
        <div className={styles.envelope} />
      </Scene>
      <div className={styles.alert}>
        <PackageOpen aria-hidden="true" />
        <div><strong>Low stock</strong>Olive oil · 5 units left</div>
      </div>
      <div className={styles.alert}>
        <CalendarClock aria-hidden="true" />
        <div><strong>Expiry alert</strong>Fresh milk · Expires in 3 days</div>
      </div>
    </div>
  );
}
