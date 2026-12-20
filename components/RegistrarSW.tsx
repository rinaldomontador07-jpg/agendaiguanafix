"use client";

import { useEffect } from "react";

export default function RegistrarSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((e) => console.error("SW", e));
    }
  }, []);
  return null;
}
