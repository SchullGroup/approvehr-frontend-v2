import { LogoMark } from "@/components/brand/logo";

/**
 * The panel beside every account page: the line, and one page of the product.
 *
 * Drawn from the app's own tokens rather than a screenshot, so it follows the
 * theme. The figures are the demo company's. Hidden from a screen reader and
 * from a phone: it says nothing the form needs.
 */
const LINES: [string, string][] = [
  ["Take-home pay", "₦68,412,300"],
  ["PAYE", "₦14,206,150"],
  ["Pension", "₦8,104,050"],
  ["Other", "₦2,282,000"],
];

export function AuthVisual() {
  return (
    <div
      aria-hidden="true"
      className="relative hidden overflow-hidden bg-accent lg:flex lg:flex-1 lg:flex-col [[data-theme=dark]_&]:[--ahr-auth-glow:var(--color-hero-from)]"
      style={{
        /* Darkens the accent under the headline and never lightens it, so white
           on it keeps the accent's own contrast. */
        backgroundImage:
          "radial-gradient(120% 100% at 0% 0%, var(--ahr-auth-glow, var(--color-accent-hover)) 0%, transparent 60%)",
      }}
    >
      <LogoMark
        size={760}
        className="pointer-events-none absolute -right-52 -top-24 rotate-[-8deg] text-white opacity-[0.06] [&>path]:fill-current"
      />

      <p className="relative max-w-lg px-14 pt-24 text-h1 leading-[1.1] text-balance text-white xl:px-20">
        A smarter way to manage staff.
      </p>

      {/* Runs off the bottom right corner, so it reads as a page and not a card. */}
      <div className="relative ml-14 mt-16 flex-1 rounded-tl-2xl bg-surface pl-10 pr-14 pt-10 shadow-2xl xl:ml-20">
        <p className="text-body-sm font-medium text-muted">December payroll</p>
        <p className="tabular mt-1 whitespace-nowrap text-h1 text-ink">
          ₦93,004,500<span className="text-muted">.00</span>
        </p>
        <p className="mt-3 inline-flex items-center gap-2 text-body-sm font-medium text-ink">
          <span className="size-2 rounded-full bg-check" />
          Approved
          <span className="ml-2 font-normal text-muted">
            214 people, paid on 24 Dec
          </span>
        </p>
        <ul className="mt-10 border-t border-line">
          {LINES.map(([label, value]) => (
            <li
              key={label}
              className="flex items-baseline justify-between gap-6 border-b border-line py-4"
            >
              <span className="text-ink">{label}</span>
              <span className="tabular font-medium text-ink">{value}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
