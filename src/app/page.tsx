import { ArrowRight, Box, History, Mail, Truck } from "lucide-react";
import LandingNavbar from "@/components/landing/LandingNavbar";
import LandingMain from "@/components/landing/LandingMain";
import EmailNotificationSection from "@/components/landing/EmailNotificationSection";
import HeroScene from "@/components/landing/HeroScene";
import { Brand, NavigationLinks, GetStarted } from "@/components/landing/Navigation";
import styles from "@/components/landing/landing.module.css";

const features = [
  [Box, "Inventory Management"],
  [Mail, "Automated Email Notifications"],
  [Truck, "Supplier Management"],
  [History, "Activity History"],
] as const;

const steps = [
  ["Set Up", "Add your products and suppliers."],
  ["Manage", "Track and control your stock."],
  ["Get Notified", "Receive automated email alerts."],
];

export default function Home() {
  return (
    <div className={styles.landing}>
      <a className={styles.skip} href="#main">Skip to content</a>
      <LandingNavbar />
      <LandingMain>
        <section className={styles.hero}>
          <div>
            <h1>Your inventory.<br /><span>Always in control.</span></h1>
            <p>Manage stock, suppliers, and stay informed with automated email alerts.</p>
            <div className={styles.actions}>
              <GetStarted />
              <a className={styles.outline} href="#features">Explore Features</a>
            </div>
          </div>
          <HeroScene />
        </section>
        <EmailNotificationSection />
        <section id="features" className={styles.center}>
          <div className={styles.label}>Features</div>
          <h2>Everything you need to manage your stock.</h2>
          <ul className={styles.cards}>
            {features.map(([Icon, title]) => (
              <li key={title} className={Icon === Mail ? styles.highlight : undefined}>
                <Icon aria-hidden="true" /><h3>{title}</h3>
              </li>
            ))}
          </ul>
        </section>
        <section id="how-it-works" className={styles.center}>
          <div className={styles.label}>How It Works</div>
          <h2>Get started in 3 simple steps.</h2>
          <ol className={styles.steps}>
            {steps.map(([title, text], i) => (
              <li key={title}>
                <b aria-hidden="true">{i + 1}</b>
                <div><h3>{title}</h3><p>{text}</p></div>
                {i < steps.length - 1 && <ArrowRight aria-hidden="true" />}
              </li>
            ))}
          </ol>
        </section>
        <section className={styles.cta}>
          <Box aria-hidden="true" />
          <div>
            <h2>Take control of your inventory today.</h2>
            <p>A simple, reliable, and connected inventory system.</p>
          </div>
          <GetStarted />
        </section>
      </LandingMain>
      <footer className={styles.footer}>
        <div><Brand /><p>Intelligent inventory management.</p></div>
        <nav aria-label="Footer"><NavigationLinks /></nav>
        <small>© {new Date().getFullYear()} StockPulse. All rights reserved.</small>
      </footer>
    </div>
  );
}
