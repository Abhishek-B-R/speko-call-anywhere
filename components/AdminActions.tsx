'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

type Action = { action: 'end'; callId: string } | { action: 'block' | 'unblock'; phone: string };

export default function AdminActions({ action, label, withInput }: { action: Action; label: string; withInput?: boolean }) {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  async function run() {
    const body = withInput && action.action === 'block' ? { ...action, phone } : action;
    await fetch('/api/admin', { method: 'POST', body: JSON.stringify(body) });
    router.refresh();
  }
  return (
    <span className="flex gap-2">
      {withInput && (
        <input className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1" placeholder="+81 3 1234 5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
      )}
      <button onClick={run} className="rounded border border-zinc-600 px-3 py-1">
        {label}
      </button>
    </span>
  );
}
