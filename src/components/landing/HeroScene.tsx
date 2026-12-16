import { Mail } from "lucide-react";
import Scene from "./Scene";
import styles from "./landing.module.css";

export default function HeroScene() {
  return (
    <div className={styles.scene}>
      <Scene kind="parcel">
      <div className={styles.orbit} />
      <svg viewBox="0 0 240 240">
        <defs>
          <linearGradient id="lid" x2="1" y2="1">
            <stop stopColor="#a3eaff"/><stop offset=".48" stopColor="#459aff"/><stop offset="1" stopColor="#0853da"/>
          </linearGradient>
          <linearGradient id="side" x2=".95" y2=".4">
            <stop stopColor="#0e8dff"/><stop offset=".26" stopColor="#0755c1"/><stop offset="1" stopColor="#002052"/>
          </linearGradient>
          <linearGradient id="front" x2=".4" y2="1">
            <stop stopColor="#0045a9"/><stop offset="1" stopColor="#001334"/>
          </linearGradient>
        </defs>
        <g strokeLinejoin="round" strokeWidth="2">
          <path fill="url(#side)" stroke="#43adff" d="M12 60 120 110V229L12 177Z"/>
          <path fill="url(#front)" stroke="#0959ba" d="M120 110 228 60V177L120 229Z"/>
          <path fill="url(#lid)" stroke="#91dbff" d="M12 60 120 10 228 60 120 110Z"/>
        </g>
        <path fill="#94deff" opacity=".78" d="M51 78 159 28 191 43 83 93Z"/>
        <path fill="#1898fc" d="M51 78 83 93V134L51 119Z"/>
        <g transform="translate(151 148) skewY(-26)">
          <rect width="55" height="38" rx="4" fill="#88caff"/>
          <path stroke="#00275b" strokeWidth="24" strokeDasharray="3 2 1 2 5 2 2 3" d="M6 19h43"/>
        </g>
      </svg>
      </Scene>
      <Mail aria-hidden="true" className={styles.mailIcon} />
    </div>
  );
}
