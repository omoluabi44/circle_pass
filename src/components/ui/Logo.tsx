import Link from "next/link";

interface LogoProps {
  className?: string;
  withLink?: boolean;
  imageClassName?: string;
  textClassName?: string;
  imageSrc?: string;
  /** White mark + wordmark for use on indigo surfaces. */
  white?: boolean;
  /** Hide the word mark and show only the round mark. */
  markOnly?: boolean;
}

/**
 * The CirclePass logo: the existing round mark, followed by the word
 * "CirclePass" set in Fredoka. The sharp mark comes from the design package
 * (public/logo-indigo.svg and public/logo-white.svg).
 */
export function Logo({
  className = "inline-flex items-center gap-2 min-h-11",
  withLink = true,
  imageClassName = "h-[31px] w-[31px]",
  textClassName = "",
  imageSrc,
  white = false,
  markOnly = false,
}: LogoProps) {
  const src = imageSrc || (white ? "/logo-white.svg" : "/logo-indigo.svg");
  const content = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" aria-hidden="true" className={imageClassName} />
      {!markOnly && (
        <span
          className={`cp-logo-word font-logo text-[22px] leading-none tracking-[-0.025em] font-normal ${
            white ? "text-white" : "text-logo"
          } ${textClassName}`}
        >
          CirclePass
        </span>
      )}
    </>
  );

  if (withLink) {
    return (
      <Link href="/" aria-label="CirclePass home" className={className}>
        {content}
      </Link>
    );
  }

  return <div className={className}>{content}</div>;
}
