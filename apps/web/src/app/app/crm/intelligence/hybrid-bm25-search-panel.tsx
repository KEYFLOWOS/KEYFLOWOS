"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Search, ShieldCheck } from "lucide-react";
import {
  rankByBm25,
  tokenizeLexical,
  type TenantScopedDocument,
} from "@keyflow/shared";

export interface Bm25ContactCandidate {
  id: string;
  businessId?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  email?: string | null;
  status?: string | null;
  relationshipHealth?: string | null;
}

interface HybridBm25SearchPanelProps {
  businessId?: string | null;
  contacts: readonly Bm25ContactCandidate[];
  onSelectContact?: (contactId: string) => void;
}

function buildContactLabel(c: Bm25ContactCandidate): string {
  return (
    c.displayName ||
    [c.firstName, c.lastName].filter(Boolean).join(" ").trim() ||
    c.email ||
    c.id
  );
}

export function HybridBm25SearchPanel({
  businessId,
  contacts,
  onSelectContact,
}: HybridBm25SearchPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");

  const activeBizId = businessId?.trim() || "workspace";

  const { contactMap, documents, crossTenantDropped } = useMemo(() => {
    const map = new Map<string, Bm25ContactCandidate>();
    const docs: TenantScopedDocument[] = [];
    let dropped = 0;

    for (const c of contacts) {
      const rowBiz = c.businessId?.trim() || activeBizId;
      if (rowBiz !== activeBizId) {
        dropped += 1;
        continue;
      }
      map.set(c.id, c);
      docs.push({
        id: c.id,
        businessId: rowBiz,
        text: [
          c.displayName,
          c.firstName,
          c.lastName,
          c.email,
          c.status,
          c.relationshipHealth,
        ]
          .filter(Boolean)
          .join(" "),
      });
    }
    return { contactMap: map, documents: docs, crossTenantDropped: dropped };
  }, [contacts, activeBizId]);

  const queryTokens = useMemo(() => [...new Set(tokenizeLexical(query))], [query]);

  const hits = useMemo(() => {
    if (queryTokens.length === 0 || documents.length === 0) return [];
    return rankByBm25({
      businessId: activeBizId,
      query,
      documents,
      filterTenant: false,
      limit: 10,
    });
  }, [activeBizId, query, queryTokens.length, documents]);

  return (
    <section
      aria-label="Engine E07 Tenant-Scoped BM25 Contact Search"
      className="rounded-xl border border-border/50 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Search className="w-4 h-4 text-orange-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              Deterministic Okapi BM25 Contact Search (Engine E07)
            </div>
            <div className="text-[11px] text-muted-foreground">
              Tenant-isolated lexical ranking (INV-SEARCH-01 · k1=1.5, b=0.75) over {documents.length} analyzed contacts · 0 LLM calls
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-border/40 space-y-3">
          <div className="space-y-1">
            <label htmlFor="e07-bm25-query" className="block text-[11px] text-muted-foreground">
              Search Query (matches name, email, status, or relationship health)
            </label>
            <input
              id="e07-bm25-query"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. hot vip gmail"
              className="w-full rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-3 h-3" />
              Tenant Scoped ({activeBizId}) · Cross-Tenant Filtered: {crossTenantDropped}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-muted-foreground">
              Tokens: {queryTokens.length} · Hits: {hits.length} · 0 LLM calls
            </span>
          </div>

          {queryTokens.length === 0 ? (
            <div className="text-[11px] text-muted-foreground">
              Enter one or more keywords above to rank analyzed contacts deterministically using Okapi BM25.
            </div>
          ) : hits.length === 0 ? (
            <div className="text-[11px] text-muted-foreground">
              No matching contacts for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <ol aria-label="BM25 Ranked Contacts" className="space-y-1.5 text-xs">
              {hits.map((hit) => {
                const contact = contactMap.get(hit.id);
                if (!contact) return null;
                return (
                  <li key={hit.id}>
                    <button
                      type="button"
                      onClick={() => onSelectContact?.(hit.id)}
                      className="w-full flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-background/60 px-3 py-2 text-left hover:bg-muted/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-foreground truncate">
                          #{hit.rank} {buildContactLabel(contact)}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {[contact.email, contact.status, contact.relationshipHealth]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-orange-500 shrink-0">
                        BM25 {hit.score.toFixed(3)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
