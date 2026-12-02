import React from 'react';
import { useAuth } from '../context/AuthContext';

export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  const { user } = useAuth();
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <h1 className="text-xl font-bold text-[#0F2B5B]">{title}</h1>
      <p className="text-sm text-slate-600 mt-2">{description}</p>
      {user && (
        <div className="mt-4 text-xs text-slate-500 bg-slate-50 rounded-lg p-3 border border-slate-200">
          Signed in as <strong>{user.name}</strong> ({user.email}) · Role:{' '}
          <span className="font-mono">{user.role}</span>
          {user.agencyName ? ` · Agency: ${user.agencyName}` : ''}
        </div>
      )}
    </div>
  );
}
