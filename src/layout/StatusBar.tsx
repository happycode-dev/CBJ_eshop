type Props = {
  error: string;
  message: string;
};

export function StatusBar({ error, message }: Props) {
  return <div className={`status-bar ${error ? "error" : ""}`}>{error || message}</div>;
}
