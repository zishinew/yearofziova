import { EyeArt, EyeSun } from "@/components/eye-sun";
import Link from "next/link";
import type { ReactNode } from "react";
import { CartButton } from "@/components/shopping-cart";
import { PageTransition } from "@/components/page-transition";
import { MusicToggle } from "@/components/audio-player";

export function AccountShell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="account-header">
        <div className="header-actions"><CartButton /></div>
        <div className="header-left"><MusicToggle /><Link href="/" className="account-back">← Back</Link></div>
        <Link href="/" aria-label="Ziova home" className="account-logo ziova-logo-static" data-sky-focus="" data-docked="">
          <span className="eye-body"><EyeSun /><span className="eye-disc"><span className="eye-lid"><EyeArt /></span></span></span>
        </Link>
      </header>
      <PageTransition><main className="account-content">{children}</main></PageTransition>
    </>
  );
}
