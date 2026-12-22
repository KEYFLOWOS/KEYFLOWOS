/**
 * FU-L-006 (CURSOR-PAGING-KEYSET, RND-F-PIPELINE packet 10):
 *
 * Keyset pagination helper for full internal table scans ordered by `id ASC`.
 *
 * Unlike Prisma's `cursor: { id: lastId }, skip: 1` (which returns `[]` and
 * silently truncates the rest of the scan if the cursor row is deleted between
 * page fetches), keyset paging (`where: { ..., id: { gt: afterId } }`)
 * advances strictly past `afterId` whether or not that row still exists, and
 * terminates ONLY on an empty page (`rows.length === 0`) — never on a short
 * page (which `defaultTakeExtension` can produce).
 */
export interface PageAllByIdOptions {
  readonly source?: string;
  readonly maxPages?: number;
  /**
   * Optional exact `take` passed to `fetch`. When provided for queries with an
   * explicit `take`, a page shorter than `pageSize` ends the scan without an
   * extra trailing empty-page query. Leave omitted when `fetch` has no fixed
   * page size or middleware can shorten pages before EOF.
   */
  readonly pageSize?: number;
  readonly onMaxPages?: (source: string, maxPages: number) => never;
  readonly onNonAdvancing?: (source: string) => never;
}

const DEFAULT_MAX_PAGES = 10_000;

export async function forEachPageById<T extends { id: string }>(
  fetch: (afterId: string | undefined) => Promise<T[] | null | undefined>,
  onPage: (rows: T[]) => Promise<void> | void,
  options: PageAllByIdOptions = {},
): Promise<void> {
  const source = options.source ?? 'pageAllById';
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  let afterId: string | undefined;

  for (let page = 0; ; page += 1) {
    if (page >= maxPages) {
      if (options.onMaxPages) {
        options.onMaxPages(source, maxPages);
      }
      throw new Error(`${source} exceeded ${maxPages} pages — keyset cursor is not advancing`);
    }

    const rows = (await fetch(afterId)) ?? [];
    if (rows.length === 0) break;

    await onPage(rows);

    if (options.pageSize !== undefined && rows.length < options.pageSize) {
      break;
    }

    const next = rows[rows.length - 1]?.id;
    if (!next || (afterId !== undefined && next <= afterId)) {
      if (options.onNonAdvancing) {
        options.onNonAdvancing(source);
      }
      throw new Error(`${source} returned a non-advancing keyset cursor`);
    }
    afterId = next;
  }
}

export async function pageAllById<T extends { id: string }>(
  fetch: (afterId: string | undefined) => Promise<T[] | null | undefined>,
  options: PageAllByIdOptions = {},
): Promise<T[]> {
  const out: T[] = [];
  await forEachPageById(
    fetch,
    (rows) => {
      out.push(...rows);
    },
    options,
  );
  return out;
}
