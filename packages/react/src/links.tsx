import type { BrandLink } from "@brandkit/core";

/** A brand link as `<a>`; external links open in a new tab with `rel="noopener noreferrer"`. */
export function BrandLinkAnchor({ link }: { link: BrandLink }) {
  return link.external === true ? (
    <a href={link.href} target="_blank" rel="noopener noreferrer">
      {link.label}
    </a>
  ) : (
    <a href={link.href}>{link.label}</a>
  );
}

/** A `<ul>` of brand links, or nothing when the list is empty. */
export function BrandLinkList({ links }: { links: readonly BrandLink[] }) {
  if (links.length === 0) return null;
  return (
    <ul>
      {links.map((link) => (
        <li key={`${link.href} ${link.label}`}>
          <BrandLinkAnchor link={link} />
        </li>
      ))}
    </ul>
  );
}
