'use client';

import { useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { btn, input, primary } from './ui';

export type GroupStatus = 'none' | 'pending' | 'declined' | 'approved';
export type GroupCard = {
  id: string;
  name: string;
  description: string;
  hostName: string;
  memberCount: number;
  status: GroupStatus;
};

const statusLabels: Record<GroupStatus, string> = {
  approved: 'Joined',
  pending: 'Approval pending',
  declined: 'Not approved',
  none: 'Request to join',
};

export default function GroupDirectory({
  cards,
  groupUrl,
  createGroup,
}: {
  cards: GroupCard[];
  groupUrl: (id: string) => string;
  createGroup: () => void;
}) {
  const [search, setSearch] = useState('');
  const matches = cards.filter((group) =>
    group.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-heading text-[1.875rem] font-semibold leading-tight tracking-tight sm:text-4xl">
          Study groups
        </h1>
        <button className={primary} onClick={createGroup}>
          <Icon name="PlusIcon" size={18} />
          Create group
        </button>
      </header>
      {cards.length > 0 && (
        <label className="relative block">
          <span className="sr-only">Search groups</span>
          <Icon
            name="MagnifyingGlassIcon"
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            className={input + ' !mt-0 !pl-10'}
            value={search}
            placeholder="Search study groups"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      )}
      {matches.length > 0 ? (
        <ul
          role="list"
          className="divide-y divide-[color:var(--color-separator)] overflow-hidden rounded-2xl border border-[color:var(--color-separator)] bg-card"
        >
          {matches.map((group) => (
            <li key={group.id}>
              <Link
                href={groupUrl(group.id)}
                className="focus-ring flex min-h-[72px] items-center gap-3 px-3 py-3 hover:bg-muted active:bg-muted sm:px-4"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl mix-bg-primary/15 text-primary">
                  <Icon name="UserGroupIcon" size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words !text-base font-semibold">{group.name}</h2>
                  {group.description && (
                    <p className="mt-0.5 line-clamp-2 break-words text-sm text-muted-foreground">
                      {group.description}
                    </p>
                  )}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 break-words text-xs text-muted-foreground">
                    <span>{group.hostName}</span>
                    <span>
                      {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                    </span>
                    <span className="sm:hidden">{statusLabels[group.status]}</span>
                  </p>
                </div>
                <span className="hidden shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground sm:inline">
                  {statusLabels[group.status]}
                </span>
                <Icon
                  name="ChevronRightIcon"
                  size={16}
                  className="shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-2 rounded-2xl border bg-card p-5">
          <h2 className="!text-base font-semibold">
            {cards.length ? 'No matching groups' : 'No study groups yet'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {cards.length
              ? 'Try searching for a different group name.'
              : 'Create a group to start studying together.'}
          </p>
          {cards.length > 0 && (
            <button className={btn} onClick={() => setSearch('')}>
              Clear search
            </button>
          )}
        </div>
      )}
    </section>
  );
}
