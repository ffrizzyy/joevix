import type { Adapter } from './adapter';
import type { LayoutPreset } from '../model';
import { isSafeSelector } from './sections';

export type DetectedSection = {
  key: string;
  label: string;
  selector: string;
  defaultHidden: boolean;
  /** Zero or more matches. A lyrics block can be split across containers. */
  elements: Element[];
};

export type AdapterDetection = {
  adapterId: string;
  container: Element | null;
  sections: DetectedSection[];
  /** Keys that did not match. They are skipped, never guessed at. */
  missing: string[];
  /**
   * Keys that CSS `order` can move: exactly one element, and that element is a
   * direct child of the adapter's container (ADR-6).
   */
  reorderable: string[];
};

function query(root: ParentNode, selector: string): Element | null {
  try {
    return root.querySelector(selector);
  } catch {
    return null;
  }
}

/** Detection only needs enough matches to report and mark a section. */
export const MAX_SECTION_MATCHES = 32;

function queryAll(root: ParentNode, selector: string): Element[] {
  try {
    const elements: Element[] = [];
    for (const element of root.querySelectorAll(selector)) {
      elements.push(element);
      if (elements.length >= MAX_SECTION_MATCHES) break;
    }
    return elements;
  } catch {
    return [];
  }
}

/**
 * Resolves an adapter against a live document (or a fixture). A missing
 * container or selector yields `missing` instead of an exception, so a broken
 * adapter skips its section and never breaks the page (NFR-03).
 */
export function detectSections(
  adapter: Adapter,
  root: ParentNode,
  containerSelector: string = adapter.container,
): AdapterDetection {
  const container = isSafeSelector(containerSelector) ? query(root, containerSelector) : null;

  const sections = adapter.sections.map((section): DetectedSection => {
    const elements =
      container && isSafeSelector(section.selector) ? queryAll(container, section.selector) : [];
    return {
      key: section.key,
      label: section.label,
      selector: section.selector,
      defaultHidden: section.defaultHidden ?? false,
      elements,
    };
  });

  const missing = sections
    .filter((section) => section.elements.length === 0)
    .map((section) => section.key);
  const reorderable = sections
    .filter(
      (section) =>
        section.elements.length === 1 &&
        container !== null &&
        section.elements[0]?.parentElement === container,
    )
    .map((section) => section.key);

  return { adapterId: adapter.id, container, sections, missing, reorderable };
}

/** `order` works in flex and grid containers only. */
export function containerSupportsOrder(container: Element | null): boolean {
  if (!container) return false;
  const view = container.ownerDocument.defaultView;
  const display = view?.getComputedStyle(container).display ?? '';
  return display.includes('flex') || display.includes('grid');
}

export type DetectionSummary = {
  found: number;
  missing: number;
  reorderable: number;
};

export function summarizeDetection(detection: AdapterDetection): DetectionSummary {
  return {
    found: detection.sections.length - detection.missing.length,
    missing: detection.missing.length,
    reorderable: detection.reorderable.length,
  };
}

export type LayoutPlan = {
  /** True when the preset has at least two placeable sections and can emit CSS. */
  applied: boolean;
  /** Keys the preset places in its grid/columns, in preferred order. */
  placeable: string[];
  /** Present, visible sections that cannot be placed by CSS and stay in natural flow. */
  skipped: string[];
};

/**
 * FR-24: a preset only places sections that are one direct child of the
 * container. Repeated, nested, missing, or hidden sections are skipped, never
 * guessed at or hidden. Two sections are the minimum a multi-section preset
 * needs; otherwise the page keeps its natural layout and the popup says so.
 */
export function planLayoutPreset(
  layout: LayoutPreset,
  detection: AdapterDetection,
  hidden: readonly string[] = [],
  preferredOrder: readonly string[] = [],
): LayoutPlan {
  const empty: LayoutPlan = { applied: false, placeable: [], skipped: [] };
  if (layout === 'single' || !detection.container) return empty;

  const hiddenKeys = new Set(hidden);
  const visible = detection.sections.filter(
    (section) => section.elements.length > 0 && !hiddenKeys.has(section.key),
  );
  const canPlace = (section: DetectedSection): boolean =>
    section.elements.length === 1 && section.elements[0]?.parentElement === detection.container;

  const placeable = visible.filter(canPlace).map((section) => section.key);
  if (placeable.length < 2) {
    return { applied: false, placeable: [], skipped: visible.map((section) => section.key) };
  }

  const rank = new Map(preferredOrder.map((key, index) => [key, index]));
  const declared = new Map(
    detection.sections.map((section, index) => [section.key, index] as const),
  );
  placeable.sort(
    (a, b) =>
      (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER) ||
      (declared.get(a) ?? 0) - (declared.get(b) ?? 0),
  );

  return {
    applied: true,
    placeable,
    skipped: visible.filter((section) => !canPlace(section)).map((section) => section.key),
  };
}
