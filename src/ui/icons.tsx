import type { JSX } from 'preact';

type IconProps = { size?: number };

function icon(size: number, children: JSX.Element | JSX.Element[]): JSX.Element {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

export function IconMark({ size = 28 }: IconProps): JSX.Element {
  return (
    <svg class="mark-icon" width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
      <path d="M64 4a60 60 0 0 0 0 120Z" fill="#2b211b" />
      <path d="M64 4a60 60 0 0 1 0 120Z" fill="#fff3e5" />
      <circle cx="64" cy="64" r="59.25" fill="none" stroke="#bca38f" strokeWidth={2.5} />
      <circle cx="36" cy="64" r="14" fill="#e4572e" />
      <circle cx="92" cy="64" r="14" fill="#2b211b" />
    </svg>
  );
}

export function IconSparkle({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <path
      d="M12 3.5c.7 4.3 3.2 6.8 7.5 7.5-4.3.7-6.8 3.2-7.5 7.5-.7-4.3-3.2-6.8-7.5-7.5 4.3-.7 6.8-3.2 7.5-7.5Z"
      fill="currentColor"
      stroke="none"
    />,
  );
}

export function IconPalette({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 2-.9 2-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.9-1.8h1.6a4 4 0 0 0 4-4c0-3.8-3.8-6.8-8.5-6.8Z" />
      <circle cx="8" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="9.5" cy="7.4" r="1" fill="currentColor" stroke="none" />
      <circle cx="13.2" cy="6.4" r="1" fill="currentColor" stroke="none" />
    </>,
  );
}

export function IconPlus({ size = 16 }: IconProps): JSX.Element {
  return icon(size, <path d="M12 5.5v13M5.5 12h13" />);
}

export function IconMinus({ size = 16 }: IconProps): JSX.Element {
  return icon(size, <path d="M5.5 12h13" />);
}

export function IconLayout({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
    </>,
  );
}

export function IconReset({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M3.5 4v6h6" />
      <path d="M4.6 14.6a8.4 8.4 0 1 0 2-8.7L3.5 9" />
    </>,
  );
}

export function IconGear({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M4 6h9M16 6h4M4 12h2M10 12h10M4 18h10M18 18h2" />
      <circle cx="14.5" cy="6" r="1.8" />
      <circle cx="8" cy="12" r="1.8" />
      <circle cx="16.5" cy="18" r="1.8" />
    </>,
  );
}

export function IconShield({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M12 3.5 19 6v5.2c0 4.2-2.9 7.9-7 9.3-4.1-1.4-7-5.1-7-9.3V6Z" />
      <path d="m9 11.6 2.1 2.1 4-4.2" />
    </>,
  );
}

export function IconDuplicate({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.4" />
      <path d="M5.5 14.5v-7a2 2 0 0 1 2-2h7" />
    </>,
  );
}

export function IconPencil({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M4.5 19.5l.8-4.5L15.9 4.4a2.2 2.2 0 0 1 3.1 0l.6.6a2.2 2.2 0 0 1 0 3.1L9 18.7Z" />
      <path d="m14.5 5.8 3.7 3.7" />
    </>,
  );
}

export function IconTrash({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M4 7h16M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" />
      <path d="M6.5 7l.8 12a1 1 0 0 0 1 .9h7.4a1 1 0 0 0 1-.9L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </>,
  );
}

export function IconDownload({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M12 4v10.5M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 19.5h14" />
    </>,
  );
}

export function IconUpload({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M12 15.5V5M7.5 9.5 12 5l4.5 4.5" />
      <path d="M5 19.5h14" />
    </>,
  );
}

export function IconCheck({ size = 16 }: IconProps): JSX.Element {
  return icon(size, <path d="m5 12.5 4.5 4.5L19 6.5" />);
}

export function IconAlert({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M12 4.5 21 19.5H3Z" />
      <path d="M12 10v4M12 17v.01" />
    </>,
  );
}

export function IconGlobe({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5a14.5 14.5 0 0 1 0 17M12 3.5a14.5 14.5 0 0 0 0 17" />
    </>,
  );
}

export function IconInfo({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.01" />
    </>,
  );
}

export function IconAlignLeft({ size = 16 }: IconProps): JSX.Element {
  return icon(size, <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />);
}

export function IconAlignCenter({ size = 16 }: IconProps): JSX.Element {
  return icon(size, <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />);
}

export function IconPower({ size = 16 }: IconProps): JSX.Element {
  return icon(
    size,
    <>
      <path d="M12 3v8.5" />
      <path d="M6.4 6.6a8 8 0 1 0 11.2 0" />
    </>,
  );
}

export function IconX({ size = 16 }: IconProps): JSX.Element {
  return icon(size, <path d="M6 6l12 12M18 6 6 18" />);
}
