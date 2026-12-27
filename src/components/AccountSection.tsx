import React from 'react';
import { Bell, ChevronDown, HeartPulse, Music, UserCircle } from 'lucide-react';

const symbols = {account:UserCircle, music:Music, alerts:Bell, health:HeartPulse};

export function openAccountSection(id:string) {
  const section = document.getElementById(id);
  if (!(section instanceof HTMLDetailsElement)) return;
  section.open = true;
  section.querySelector('summary')?.focus({preventScroll:true});
  section.scrollIntoView({block:'start'});
}

export function AccountSection({id, label, icon, children}:{
  id:string; label:string; icon:keyof typeof symbols; children:React.ReactNode;
}) {
  const Icon = symbols[icon];
  return <details id={id} className="setting-row">
    <summary><Icon size={19} aria-hidden/><span>{label}</span><ChevronDown size={17} aria-hidden/></summary>
    <div className="account-content">{children}</div>
  </details>;
}
