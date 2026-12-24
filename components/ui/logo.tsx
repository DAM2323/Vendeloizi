const SIZES = { full: { file: "logo", width: 1019 }, mark: { file: "mark", width: 264 } };

/**
 * The brand, always as drawn: set only its height. "color" follows the theme on the page background,
 * "onDark" is for the blue bands, which are the same in both themes.
 */
export function Logo({
  variant = "full",
  tone = "color",
  className = "h-8",
}: {
  variant?: "full" | "mark";
  tone?: "color" | "onDark";
  className?: string;
}) {
  const { file, width } = SIZES[variant];
  // Lazy, so that the picture of the other theme is never downloaded.
  const image = (name: string, loading: "eager" | "lazy") => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/brand/${name}.svg`}
      alt="Vendeloizi"
      width={width}
      height={294}
      loading={loading}
      className={`w-auto shrink-0 ${className}`}
    />
  );
  if (tone === "onDark") return image(`${file}-on-dark`, "eager");
  return (
    <>
      <span className="when-light">{image(file, "lazy")}</span>
      <span className="when-dark">{image(`${file}-on-dark`, "lazy")}</span>
    </>
  );
}
