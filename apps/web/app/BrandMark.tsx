import Link from "next/link";

export default function BrandMark({
  href = "/",
  showBuff = true,
  className = "brand-mark"
}: {
  href?: string;
  showBuff?: boolean;
  className?: string;
}) {
  return (
    <Link href={href} className={className} aria-label="ShillBuff home">
      <span className="brand-mark-glyph" aria-hidden />
      <span className="brand-mark-text">
        shill<span className="brand-mark-accent">buff</span>
      </span>
    </Link>
  );
}
