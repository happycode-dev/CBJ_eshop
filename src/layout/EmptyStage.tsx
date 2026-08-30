import type { ReactNode } from "react";

type Props = {
  title: string;
  children: ReactNode;
  action: ReactNode;
};

export function EmptyStage({ title, children, action }: Props) {
  return (
    <div className="stage">
      <div className="empty">
        <h2>{title}</h2>
        {children}
        {action}
      </div>
    </div>
  );
}
