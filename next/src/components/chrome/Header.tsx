"use client";

import { openAccount, useAccount } from "@/lib/account/store";

export function Header() {
  const { status, user } = useAccount();
  return (
    <header className="site-header">
      {status !== "off" && (
        <button type="button" className="account-button" onClick={openAccount}>
          {status === "user" ? `👤 ${user?.name.split(" ")[0] || "Mi cuenta"}` : "Ingresar"}
        </button>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Rosita Carnicería Premium" className="logo" />
      <p className="tagline">Carnicería Premium</p>
    </header>
  );
}
