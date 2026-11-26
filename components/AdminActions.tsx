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
        <input className="rounded-lg border border-line bg-page px-3 py-2" placeholder="+81 3 1234 5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
      )}
      <button onClick={run} className="rounded-lg border border-line bg-white px-3 py-2 font-medium">
        {label}
      </button>
    </span>
  );
}
