export function GuestSessionBadge({
  secondsRemaining,
}: {
  secondsRemaining: number
}) {
  const minutes = Math.floor(secondsRemaining / 60)
  const seconds = secondsRemaining % 60
  const time = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return (
    <span
      className="whitespace-nowrap text-xs font-medium text-muted-foreground"
      role="status"
    >
      Guest session · {time}
    </span>
  )
}
