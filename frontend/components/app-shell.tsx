import type { ReactNode } from "react";
import AppNav from "@/components/AppNav";
export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <AppNav />
      <main id="main-content" className="workspace">
        {children}
      </main>
      <footer className="app-footer">
        <span>Smart Laundromat</span>
        <span>Make room for the rest of your day.</span>
      </footer>
    </>
  );
}
