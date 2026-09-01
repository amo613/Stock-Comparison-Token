'use client';

// Suchfeld: debounced (300 ms), schreibt ?q= via router.replace.
// Uncontrolled — der Server rendert die Liste, das Feld behält den Fokus.

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { overviewHref, type OverviewParams } from './params.ts';

export function SearchField({ params }: { params: OverviewParams }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <input
      type="search"
      className="input"
      placeholder="Ticker oder Name suchen"
      aria-label="Underlyings durchsuchen"
      defaultValue={params.q ?? ''}
      onChange={(e) => {
        const q = e.target.value.trim();
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          router.replace(overviewHref(params, { q: q || undefined }));
        }, 300);
      }}
    />
  );
}
