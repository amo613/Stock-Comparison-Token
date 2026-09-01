'use client';

// Ganze Zeile klickbar; der echte Link fürs a11y-Gerüst sitzt auf dem Ticker.
// Klicks auf Links/Textauswahl werden nicht gekapert.

import { useRouter } from 'next/navigation';
import type { MouseEvent, ReactNode } from 'react';

export function ClickableRow({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  const onClick = (e: MouseEvent<HTMLTableRowElement>) => {
    if ((e.target as HTMLElement).closest('a')) return;
    if (window.getSelection()?.toString()) return;
    router.push(href);
  };
  return (
    <tr className="clickable" onClick={onClick}>
      {children}
    </tr>
  );
}
