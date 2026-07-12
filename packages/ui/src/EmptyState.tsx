export interface EmptyStateAction {
  label: string;
  href: string;
}

export interface EmptyStateProps {
  heading: string;
  description: string;
  action?: EmptyStateAction;
}

export function EmptyState({ heading, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center text-center gap-3 py-16 px-6">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate/40" aria-hidden="true">
        <path d="M3 7h18l-1.5 12a2 2 0 0 1-2 1.8H6.5a2 2 0 0 1-2-1.8L3 7Z" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M8 7V5a4 4 0 0 1 8 0v2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h3 className="font-display text-lg">{heading}</h3>
      <p className="font-body text-sm text-slate max-w-sm">{description}</p>
      {action && (
        <a href={action.href} className="mt-2 rounded-md bg-sapphire text-paper px-4 py-2 font-body text-sm font-semibold">
          {action.label}
        </a>
      )}
    </div>
  );
}
