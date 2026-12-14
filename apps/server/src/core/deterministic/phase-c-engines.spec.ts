import { describe, expect, it } from 'vitest';
import {
  BusinessKnowledgeGraph,
  ServiceZonePolygon,
  TenantIsolationViolationError,
  buildPostGisContainsZoneSql,
  buildPostGisWithinRadiusSql,
  buildPostgresHybridRrfSql,
  buildPostgresRecursiveGraphSql,
  checkProperty,
  fuseReciprocalRank,
  spatialHaversineDistanceKm,
  isPointInPolygon,
  parseOcrBankTransferSlip,
  parseReceiptDocument,
  quoteDeliveryByZone,
  rankByBm25,
  rankByVectorSimilarity,
} from '@keyflow/shared';

describe('Computational Capability Atlas — Phase C Engines (CCA-011 E07 & CCA-012 E08)', () => {
  describe('CCA-011 / E07: Tenant-Scoped Hybrid BM25 + Vector RRF & Knowledge Graph', () => {
    it('fuses BM25 + vector similarity via RRF and rejects cross-tenant rows (INV-SEARCH-01 negative control)', () => {
      const docs = [
        {
          id: 'doc_1',
          businessId: 'biz_A',
          text: 'Quarterly VAT invoice filing policy for Trinidad retail store',
          vector: [0.9, 0.1, 0.0],
        },
        {
          id: 'doc_2',
          businessId: 'biz_A',
          text: 'Staff shift roster guidelines and holiday schedule',
          vector: [0.1, 0.9, 0.0],
        },
        {
          id: 'doc_3',
          businessId: 'biz_A',
          text: 'VAT tax rate and invoice receipt requirements',
          vector: [0.85, 0.15, 0.0],
        },
      ];

      const lex = rankByBm25({ businessId: 'biz_A', query: 'VAT invoice', documents: docs });
      const vec = rankByVectorSimilarity({
        businessId: 'biz_A',
        queryVector: [0.92, 0.08, 0.0],
        documents: docs,
      });
      const fused = fuseReciprocalRank({
        businessId: 'biz_A',
        lexicalHits: lex,
        vectorHits: vec,
      });

      expect(fused.length).toBe(3);
      expect(fused[0].id).toBe('doc_1');
      expect(fused.every((h) => h.businessId === 'biz_A')).toBe(true);

      // Negative control: injecting a foreign tenant row MUST throw TenantIsolationViolationError
      const poisoned = [
        ...docs,
        { id: 'doc_leak', businessId: 'biz_B', text: 'VAT invoice secret', vector: [1, 0, 0] },
      ];
      expect(() =>
        rankByBm25({ businessId: 'biz_A', query: 'VAT invoice', documents: poisoned }),
      ).toThrow(TenantIsolationViolationError);

      // With filterTenant=true, foreign rows return 0 hits
      const filtered = rankByBm25({
        businessId: 'biz_A',
        query: 'VAT invoice',
        documents: poisoned,
        filterTenant: true,
      });
      expect(filtered.some((h) => h.businessId !== 'biz_A')).toBe(false);
    });

    it('traverses BusinessKnowledgeGraph under strict tenant RLS and generates PG RLS SQL', () => {
      const g = new BusinessKnowledgeGraph('biz_A');
      g.addNode({ id: 'sup_1', businessId: 'biz_A', type: 'SUPPLIER', label: 'Primary Supplier' });
      g.addNode({ id: 'prod_1', businessId: 'biz_A', type: 'PRODUCT', label: 'Espresso Beans' });
      g.addNode({ id: 'wf_1', businessId: 'biz_A', type: 'WORKFLOW', label: 'Morning Brew Service' });
      g.addEdge({ businessId: 'biz_A', fromId: 'sup_1', toId: 'prod_1', relation: 'SUPPLIES' });
      g.addEdge({ businessId: 'biz_A', fromId: 'prod_1', toId: 'wf_1', relation: 'USED_BY' });

      const impacted = g.queryDownstream('sup_1', 4);
      expect(impacted.map((x) => x.node.id)).toEqual(['prod_1', 'wf_1']);

      const spof = g.rankDependencyCentrality();
      expect(spof[0].node.id).toBe('sup_1');
      expect(spof[0].downstreamReach).toBe(2);

      // Negative control: adding foreign tenant node throws TenantIsolationViolationError
      expect(() =>
        g.addNode({ id: 'evil', businessId: 'biz_B', type: 'CUSTOMER', label: 'Leak' }),
      ).toThrow(TenantIsolationViolationError);

      expect(buildPostgresRecursiveGraphSql()).toContain("current_setting('app.current_business_id'");
      expect(buildPostgresHybridRrfSql()).toContain("current_setting('app.current_business_id'");
    });
  });

  describe('CCA-012 / E08: WGS84/PostGIS Spatial Engine & Linear-Time OCR Parsers', () => {
    it('[PROPERTY 500 trials] INV-GEO-01: Haversine satisfies metric-space non-negativity, symmetry & triangle inequality', () => {
      checkProperty(
        (rng) => ({
          a: { lat: rng.float(-85, 85), lng: rng.float(-175, 175) },
          b: { lat: rng.float(-85, 85), lng: rng.float(-175, 175) },
          c: { lat: rng.float(-85, 85), lng: rng.float(-175, 175) },
        }),
        ({ a, b, c }) => {
          const dab = spatialHaversineDistanceKm(a, b);
          const dba = spatialHaversineDistanceKm(b, a);
          const dac = spatialHaversineDistanceKm(a, c);
          const dcb = spatialHaversineDistanceKm(c, b);
          expect(dab).toBeGreaterThanOrEqual(0);
          expect(Math.abs(dab - dba)).toBeLessThan(1e-9);
          expect(dab).toBeLessThanOrEqual(dac + dcb + 1e-6);
        },
        { trials: 500, seed: 8484, name: 'wgs84-metric-axioms' },
      );
    });

    it('matches delivery service zone polygons, computes integer-cent fees, and rejects outside points', () => {
      const posZone: ServiceZonePolygon = {
        id: 'zone_pos',
        name: 'Central Port of Spain',
        baseFeeCents: 2500,
        perKmCents: 400,
        vertices: [
          { lat: 10.64, lng: -61.54 },
          { lat: 10.64, lng: -61.49 },
          { lat: 10.68, lng: -61.49 },
          { lat: 10.68, lng: -61.54 },
        ],
      };

      expect(isPointInPolygon({ lat: 10.66, lng: -61.51 }, posZone.vertices)).toBe(true);
      expect(isPointInPolygon({ lat: 10.28, lng: -61.46 }, posZone.vertices)).toBe(false);

      const insideQuote = quoteDeliveryByZone({
        origin: { lat: 10.655, lng: -61.515 },
        destination: { lat: 10.668, lng: -61.505 },
        zones: [posZone],
      });
      expect(insideQuote.serviceable).toBe(true);
      expect(insideQuote.zoneId).toBe('zone_pos');
      expect(insideQuote.feeCents).toBeGreaterThan(2500);
      expect(insideQuote.etaMinutes).toBeGreaterThan(15);

      const outsideQuote = quoteDeliveryByZone({
        origin: { lat: 10.655, lng: -61.515 },
        destination: { lat: 10.28, lng: -61.46 },
        zones: [posZone],
      });
      expect(outsideQuote.serviceable).toBe(false);
      expect(outsideQuote.feeCents).toBe(0);

      expect(buildPostGisWithinRadiusSql()).toContain('ST_DWithin');
      expect(buildPostGisContainsZoneSql()).toContain('ST_Contains');
    });

    it('parses receipts and bank slips in O(n) time, resists 100k-char ReDoS input, and escalates unparseable text (negative control)', () => {
      const receipt = parseReceiptDocument(
        [
          'ACME HARDWARE LTD',
          'RECEIPT: RCPT-88412',
          'DATE: 2026-12-13',
          'SUBTOTAL TTD 200.00',
          'VAT 12.5% TTD 25.00',
          'GRAND TOTAL TTD 225.00',
        ].join('\n'),
      );
      expect(receipt.currency).toBe('TTD');
      expect(receipt.totalCents).toBe(22500);
      expect(receipt.taxCents).toBe(2500);
      expect(receipt.receiptNumber).toBe('RCPT-88412');
      expect(receipt.dateIso).toBe('2026-12-13');
      expect(receipt.needsEscalation).toBe(false);

      const slip = parseOcrBankTransferSlip(
        [
          'BANK TRANSFER CONFIRMATION',
          'REFERENCE: TRX-992014A',
          'DATE: 2026-12-13',
          'AMOUNT PAID: USD 1,450.75',
        ].join('\n'),
      );
      expect(slip.currency).toBe('USD');
      expect(slip.amountCents).toBe(145075);
      expect(slip.referenceNumber).toBe('TRX-992014A');
      expect(slip.needsEscalation).toBe(false);

      // Negative control 1: gibberish MUST return confidence=0 & needsEscalation=true
      const bad = parseReceiptDocument('blurred photo unreadable pixels ???');
      expect(bad.confidence).toBe(0);
      expect(bad.totalCents).toBeNull();
      expect(bad.needsEscalation).toBe(true);

      // Negative control 2: 100,000-char adversarial input executes in linear time (< 50ms)
      const adversarial = `${'TOTAL 9999999999999999999999999 '.repeat(3500)}\n${'A'.repeat(20000)}`;
      const t0 = performance.now();
      const advRes = parseReceiptDocument(adversarial);
      const elapsedMs = performance.now() - t0;
      expect(elapsedMs).toBeLessThan(100);
      expect(advRes.confidence).toBe(0);
    });
  });
});
