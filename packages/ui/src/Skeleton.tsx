export interface SkeletonProps {
  width?: string;
  height?: string;
  className?: string;
}

export function Skeleton({ width = "w-full", height = "h-4", className }: SkeletonProps) {
  const classes = ["animate-pulse", "rounded-md", "bg-slate/15", width, height];
  if (className) classes.push(className);
  return <div className={classes.join(" ")} />;
}
