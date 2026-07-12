export interface CardProps {
  children: React.ReactNode;
  className?: string;
}

export function Card({ children, className }: CardProps) {
  const classes = ["rounded-lg", "border", "border-slate/15", "bg-paper", "shadow-sm", "p-4"];
  if (className) classes.push(className);
  return <div className={classes.join(" ")}>{children}</div>;
}
