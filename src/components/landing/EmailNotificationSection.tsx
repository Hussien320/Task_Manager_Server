import { Mail } from "lucide-react";
import EmailNotificationScene from "./EmailNotificationScene";
import styles from "./landing.module.css";

export default function EmailNotificationSection() {
  return (
    <section className={styles.email}>
      <EmailNotificationScene />
      <div>
        <div className={styles.label}><Mail aria-hidden="true" /> Email notifications</div>
        <h2>Stay informed.<br /><span>Even when you’re away.</span></h2>
        <p>Receive automated email notifications for low stock and expiring products.</p>
      </div>
    </section>
  );
}
