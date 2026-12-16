import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import styles from "./landing.module.css";

export function Brand() {
  return (
    <Link href="/" className={styles.brand}>
      <Image src="/brand/stockpulse-logo-transparent.png" alt="StockPulse" width={210} height={70} />
    </Link>
  );
}

export function NavigationLinks() {
  return (
    <>
      <a href="#features">Features</a>
      <a href="#how-it-works">How It Works</a>
      <a href="/login">Sign In</a>
    </>
  );
}

export function GetStarted() {
  return <a className={styles.primary} href="/login">Get Started <ArrowRight aria-hidden="true" /></a>;
}
