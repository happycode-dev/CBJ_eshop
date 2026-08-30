type Props = {
  error?: string;
};

export function BootScreen({ error }: Props) {
  return (
    <div className="boot">
      <div className="brand-mark" />
      <div className="spinner" />
      <div>{error || "Starting…"}</div>
    </div>
  );
}
