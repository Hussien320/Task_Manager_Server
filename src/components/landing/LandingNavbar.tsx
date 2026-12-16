"use client";

import { useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { Brand, GetStarted, NavigationLinks } from "./Navigation";
import styles from "./landing.module.css";

export default function LandingNavbar() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header className={styles.header}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <Brand />
      <button ref={toggle} type="button" aria-controls="navigation" aria-expanded={open}
        aria-label={open ? "Close navigation" : "Open navigation"} onClick={() => setOpen(!open)}>
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      </button>
      <nav id="navigation" aria-label="Main" data-open={open}
        onClick={event => { if ((event.target as Element).closest("a")) setOpen(false); }}>
        <NavigationLinks /><GetStarted />
      </nav>
    </header>
  );
}
