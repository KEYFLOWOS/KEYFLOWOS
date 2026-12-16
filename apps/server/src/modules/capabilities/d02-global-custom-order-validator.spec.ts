import { describe, expect, it } from 'vitest';
import {
  CUSTOM_ORDER_SCHEMAS,
  getCustomOrderSchema,
  listCustomOrderSchemas,
  validateCustomOrder,
  type CustomOrderSchema,
} from '@keyflow/shared';
import { validateIteSupplierOrderForm } from './ite-order-validator';

describe('D02 — Declarative Global Multi-Industry Custom-Order Validator (Zero LLM)', () => {
  it('registers all 5 global vertical schemas (acoustic, HVAC, medical kit, bespoke retail, catering/print)', () => {
    const schemas = listCustomOrderSchemas();
    const ids = schemas.map((s) => s.schemaId);
    expect(ids).toEqual(
      expect.arrayContaining([
        'custom_acoustic_device',
        'hvac_fabrication_order',
        'medical_supply_kit',
        'bespoke_retail_order',
        'catering_print_batch',
      ]),
    );
    expect(getCustomOrderSchema('hvac_fabrication_order')?.complianceMode).toBe('STANDARD');
    expect(getCustomOrderSchema('medical_supply_kit')?.complianceMode).toBe('NON_PHI_PRACTICE');
    expect(getCustomOrderSchema('nonexistent_schema')).toBeNull();
  });

  it('validates HVAC custom ductwork fabrication orders and enforces engineering + commercial dual sign-off', () => {
    const incomplete = validateCustomOrder(CUSTOM_ORDER_SCHEMAS.hvac_fabrication_order, {
      orderReference: 'HVAC-2026-104',
      supplierId: 'fab_01',
      siteAssetTag: 'CHILLER-UNIT-04',
      ductGauge: '20GA',
      airflowCfm: 4500,
      refrigerantClass: 'R-410A',
      quotedUnitPriceCents: 185000,
    });
    expect(incomplete.complete).toBe(true);
    expect(incomplete.readyForSubmission).toBe(false);
    expect(incomplete.missingApprovals).toEqual(['engineeringSignoffActorId', 'commercialSignoffActorId']);
    expect(incomplete.llmCalls).toBe(0);

    const ready = validateCustomOrder(CUSTOM_ORDER_SCHEMAS.hvac_fabrication_order, {
      orderReference: 'HVAC-2026-104',
      supplierId: 'fab_01',
      siteAssetTag: 'CHILLER-UNIT-04',
      ductGauge: '20GA',
      airflowCfm: 4500,
      refrigerantClass: 'R-410A',
      quotedUnitPriceCents: 185000,
      engineeringSignoffActorId: 'tech_lead_1',
      commercialSignoffActorId: 'ops_mgr_2',
    });
    expect(ready.readyForSubmission).toBe(true);
    expect(ready.missingFields).toEqual([]);
    expect(ready.missingApprovals).toEqual([]);
  });

  it('blocks PHI leakage fail-closed on NON_PHI_PRACTICE medical supply kit orders', () => {
    const phiBlocked = validateCustomOrder(CUSTOM_ORDER_SCHEMAS.medical_supply_kit, {
      orderReference: 'MED-KIT-88',
      supplierId: 'dist_med_1',
      kitSkuCode: 'KIT-STERILE-A',
      quantityUnits: 50,
      minShelfLifeDays: 180,
      storageBand: 'REFRIGERATED_2_8C',
      quotedUnitPriceCents: 42000,
      qualitySignoffActorId: 'qa_1',
      commercialSignoffActorId: 'proc_1',
      diagnosisCode: 'ICD10-E11.9',
    });
    expect(phiBlocked.complete).toBe(false);
    expect(phiBlocked.readyForSubmission).toBe(false);
    expect(phiBlocked.phiViolations.length).toBeGreaterThan(0);
  });

  it('supports bespoke retail & catering/print boolean_true confirmation gates and custom runtime schemas', () => {
    const bespokeUnpaid = validateCustomOrder(CUSTOM_ORDER_SCHEMAS.bespoke_retail_order, {
      orderReference: 'RET-901',
      supplierId: 'woodshop_1',
      materialSpec: 'Solid Teak 25mm',
      dimensionsSpec: '200cm x 90cm x 75cm',
      finishCode: 'MATTE-WALNUT',
      depositCollected: false,
      quotedUnitPriceCents: 320000,
      customerSignoffActorId: 'cust_1',
      commercialSignoffActorId: 'mgr_1',
    });
    expect(bespokeUnpaid.missingFields).toEqual(['depositCollected']);
    expect(bespokeUnpaid.readyForSubmission).toBe(false);

    const customSchema: CustomOrderSchema = {
      schemaId: 'solar_inverter_custom_order',
      title: 'Solar Array Inverter Spec Order',
      industryLabel: 'Renewable Energy',
      complianceMode: 'STANDARD',
      fields: [
        { key: 'orderReference', label: 'Ref', type: 'non_empty_string' },
        { key: 'capacityKw', label: 'Capacity (kW)', type: 'number_range', min: 1, max: 5000 },
      ],
      requiredApprovals: [{ key: 'electricalEngineerId', roleLabel: 'Electrical Engineer' }],
    };
    const customOk = validateCustomOrder(customSchema, {
      orderReference: 'SOL-77',
      capacityKw: 25,
      electricalEngineerId: 'eng_7',
    });
    expect(customOk.readyForSubmission).toBe(true);
  });

  it('keeps validateIteSupplierOrderForm 100% backwards-compatible via declarative delegation', () => {
    const res = validateIteSupplierOrderForm({
      orderReference: 'ITE-2026-09',
      supplierId: 'sup_acoustic_1',
      earSide: 'BILATERAL',
      shellStyle: 'ITC',
      ventSizeMm: 1.5,
      receiverPowerClass: 'M',
      colorCode: 'BEIGE-2',
      impressionScanId: 'SCAN-9941',
      warrantyMonths: 24,
      quotedUnitPriceCents: 245000,
      clinicalSignoffActorId: 'aud_1',
      commercialSignoffActorId: 'mgr_1',
    });
    expect(res.readyForSupplierSubmission).toBe(true);
    expect(res.llmCalls).toBe(0);
  });
});
