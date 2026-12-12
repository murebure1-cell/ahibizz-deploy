import Link from "next/link";
import { LogoPattern, logoPatternSurface } from "./brand/LogoPattern";
import { Icon, type IconName } from "./Icon";

/**
 * An empty screen as drawn (page "Pomoć, pravila i stanja", boards Nema poruka, Nema termina…):
 * an icon in the accent, one title, one line that says what to do, and at most one button.
 * The caller passes texts already translated.
 */
export function EmptyState({
  icon,
  title,
  text,
  action,
  heading: Heading = "h2",
}: {
  /** h1 when the empty state is the whole page (a business that is gone). */
  heading?: "h1" | "h2";
  icon: IconName;
  title: string;
  text?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className={`empty-directory ${logoPatternSurface}`}>
      <LogoPattern variant="grid" fade="centre" />
      <span className="empty-icon">
        <Icon name={icon} />
      </span>
      <Heading>{title}</Heading>
      {text && <p>{text}</p>}
      {action && (
        <Link className="button button-primary empty-action" href={action.href} prefetch={false}>
          {action.label}
        </Link>
      )}
    </div>
  );
}
