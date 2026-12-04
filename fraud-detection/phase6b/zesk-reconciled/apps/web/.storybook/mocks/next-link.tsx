import * as React from "react";

type LinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string | { pathname?: string };
  children: React.ReactNode;
};

/** Minimal stand-in for next/link so presentational components render in Storybook. */
export default function Link({ href, children, ...rest }: LinkProps) {
  const target = typeof href === "string" ? href : (href.pathname ?? "#");
  return (
    <a href={target} {...rest}>
      {children}
    </a>
  );
}
