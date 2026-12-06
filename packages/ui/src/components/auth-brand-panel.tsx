import { cn } from "cn"

/**
 * Which application the sign-in page belongs to. Each one has its own accent
 * color and illustration so the three login pages are told apart at a glance
 * (U-11, findings E1-E2).
 */
export type AuthBrandVariant = "admin" | "employee" | "investor"

const ACCENT: Record<AuthBrandVariant, string> = {
  admin: "from-sky-700 via-blue-700 to-indigo-800",
  employee: "from-emerald-600 via-teal-700 to-cyan-800",
  investor: "from-violet-700 via-purple-700 to-fuchsia-800",
}

/**
 * Branded half of a sign-in page: a gradient in the app's accent color, the
 * app name in large type, one sentence saying who the app is for, and a small
 * inline illustration (no image download, so it can never show as broken).
 *
 * @remarks
 * On small screens it collapses to a compact header above the form; the
 * illustration is shown from `md` up only. Copy comes in already translated.
 */
function AuthBrandPanel({
  variant,
  appName,
  audience,
  eyebrow,
  imageUrl,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  variant: AuthBrandVariant
  /** Large application name, e.g. "Portal Karyawan". */
  appName: string
  /** One sentence: who signs in here. */
  audience: string
  /** Small line above the name, usually the company name. */
  eyebrow?: string
  /**
   * Optional company image (the onboarding image from company settings),
   * blended faintly behind the accent. Hidden when it fails to load, so a
   * bad address never shows as a broken image.
   */
  imageUrl?: string | null
}) {
  return (
    <div
      data-slot="auth-brand-panel"
      data-variant={variant}
      className={cn(
        "relative flex flex-col justify-between gap-6 overflow-hidden bg-gradient-to-br p-6 text-white md:p-10",
        ACCENT[variant],
        className
      )}
      {...props}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-25 mix-blend-overlay"
          onError={(event) => {
            event.currentTarget.style.display = "none"
          }}
        />
      ) : null}
      {/* Soft decorative circles; purely visual. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-white/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 -left-10 size-64 rounded-full bg-white/5"
      />
      <div className="relative flex flex-col gap-3">
        {eyebrow ? (
          <span className="text-xs font-medium tracking-widest text-white/75 uppercase">
            {eyebrow}
          </span>
        ) : null}
        <h2 className="text-3xl leading-tight font-bold md:text-4xl">
          {appName}
        </h2>
        <p className="max-w-sm text-sm text-balance text-white/85 md:text-base">
          {audience}
        </p>
      </div>
      <div className="relative hidden justify-center md:flex">
        <BrandIllustration variant={variant} />
      </div>
      {children ? <div className="relative text-sm">{children}</div> : null}
    </div>
  )
}

/** Simple line-art illustration per application, drawn in white. */
function BrandIllustration({ variant }: { variant: AuthBrandVariant }) {
  const common = {
    width: 220,
    height: 160,
    viewBox: "0 0 220 160",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 3,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "text-white/80",
  }
  if (variant === "employee") {
    // Clipboard with a checklist, a map pin and a wrench: field work.
    return (
      <svg {...common}>
        <rect x="40" y="22" width="90" height="120" rx="10" />
        <rect x="65" y="12" width="40" height="20" rx="6" fill="currentColor" fillOpacity="0.25" />
        <path d="M58 60l8 8 14-16" />
        <path d="M90 62h26" />
        <path d="M58 92l8 8 14-16" />
        <path d="M90 94h26" />
        <path d="M60 122h56" opacity="0.6" />
        <path d="M172 40c-14 0-24 10-24 23 0 17 24 41 24 41s24-24 24-41c0-13-10-23-24-23z" fill="currentColor" fillOpacity="0.2" />
        <circle cx="172" cy="63" r="8" />
        <path d="M150 128l26-26m0 0a10 10 0 1 0 12-12l-7 7-6-1-1-6 7-7a10 10 0 0 0-12 12" />
      </svg>
    )
  }
  if (variant === "investor") {
    // Rising bars, a trend arrow and a coin stack: capital and returns.
    return (
      <svg {...common}>
        <path d="M24 140h172" />
        <rect x="40" y="100" width="24" height="40" rx="4" fill="currentColor" fillOpacity="0.2" />
        <rect x="80" y="78" width="24" height="62" rx="4" fill="currentColor" fillOpacity="0.3" />
        <rect x="120" y="54" width="24" height="86" rx="4" fill="currentColor" fillOpacity="0.4" />
        <path d="M36 86l40-26 32 14 56-48" />
        <path d="M146 26h18v18" />
        <ellipse cx="184" cy="120" rx="16" ry="6" />
        <path d="M168 120v-10c0 3 7 6 16 6s16-3 16-6v10" />
        <path d="M168 110v-10c0 3 7 6 16 6s16-3 16-6v10" />
        <ellipse cx="184" cy="100" rx="16" ry="6" fill="currentColor" fillOpacity="0.25" />
      </svg>
    )
  }
  // Admin: a dashboard window with a chart, a table and a stat tile.
  return (
    <svg {...common}>
      <rect x="18" y="18" width="184" height="124" rx="12" />
      <path d="M18 42h184" />
      <circle cx="34" cy="30" r="3" fill="currentColor" />
      <circle cx="46" cy="30" r="3" fill="currentColor" />
      <circle cx="58" cy="30" r="3" fill="currentColor" />
      <rect x="32" y="56" width="70" height="38" rx="6" fill="currentColor" fillOpacity="0.2" />
      <path d="M40 84l14-12 12 6 18-16" />
      <rect x="114" y="56" width="74" height="38" rx="6" />
      <path d="M124 70h40" />
      <path d="M124 82h28" opacity="0.6" />
      <path d="M32 108h156" />
      <path d="M32 122h120" opacity="0.6" />
    </svg>
  )
}

/**
 * "Wrong app?" line under a sign-in form: a link per application whose
 * address is configured, plain text otherwise (never a guessed URL).
 */
function AuthOtherApps({
  label,
  apps,
  className,
}: {
  label: string
  apps: { name: string; url?: string }[]
  className?: string
}) {
  return (
    <p className={cn("text-center text-sm text-muted-foreground", className)}>
      {label}{" "}
      {apps.map((app, index) => (
        <span key={app.name}>
          {index > 0 ? " · " : null}
          {app.url ? (
            <a
              href={app.url}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {app.name}
            </a>
          ) : (
            <span className="font-medium text-foreground">{app.name}</span>
          )}
        </span>
      ))}
    </p>
  )
}

export { AuthBrandPanel, AuthOtherApps }
