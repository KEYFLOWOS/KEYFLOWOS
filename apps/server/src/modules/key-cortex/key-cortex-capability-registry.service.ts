import { Injectable, Logger } from '@nestjs/common';
import { ModuleName, ModuleCapability } from './key-cortex-connector.types';
import { KEY_CORTEX_MODULE_CAPABILITIES } from './capabilities';
import type { KeyToolSight } from '../ai/key-tool-sight';
import { filterCapabilitiesBySight } from './key-cortex-connector-sight';

/**
 * Central registry for every KeyFlowOS module capability exposed to KEY Cortex.
 *
 * v2 (DM-05) -- Decomposed into 6 bounded-context capability modules under
 * ./capabilities/ (Parnas 1972; Baldwin & Clark 2000; Feathers 2004).
 */
@Injectable()
export class KeyCortexCapabilityRegistryService {
  private readonly logger = new Logger(KeyCortexCapabilityRegistryService.name);

  private readonly MODULE_CAPABILITIES: ModuleCapability[] = KEY_CORTEX_MODULE_CAPABILITIES;

  /**
   * Return every registered capability across all modules (filtered by sight when provided).
   */
  getAllCapabilities(sight?: KeyToolSight | null): ModuleCapability[] {
    return sight ? filterCapabilitiesBySight(this.MODULE_CAPABILITIES, sight) : this.MODULE_CAPABILITIES;
  }

  /**
   * Return capabilities for a subset of modules (filtered by sight when provided).
   */
  getCapabilities(modules: ModuleName[], sight?: KeyToolSight | null): ModuleCapability[] {
    const subset = this.MODULE_CAPABILITIES.filter((c) => modules.includes(c.module));
    return sight ? filterCapabilitiesBySight(subset, sight) : subset;
  }

  /**
   * Format the capability registry as a human-readable text block
   * suitable for injection into an AI system-prompt context window.
   */
  formatCapabilitiesForPrompt(sight?: KeyToolSight | null): string {
    const caps = this.getAllCapabilities(sight);
    const lines: string[] = [];
    lines.push('=== KeyFlowOS Module Capabilities ===');
    lines.push('');

    for (const cap of caps) {
      lines.push(`\n--- ${cap.module.toUpperCase()} ---`);
      lines.push(cap.description);
      lines.push('');

      if (cap.actions.length > 0) {
        lines.push(`  ACTIONS (${cap.actions.length}):`);
        for (const action of cap.actions) {
          const params = action.parameters
            .map((p) => `${p.name}${p.required ? '' : '?'}:${p.type}`)
            .join(', ');
          lines.push(`    • ${action.name}(${params}) — ${action.description}${action.requiresApproval ? ' [REQUIRES APPROVAL]' : ''}`);
        }
      }

      if (cap.queries.length > 0) {
        lines.push(`  QUERIES (${cap.queries.length}):`);
        for (const query of cap.queries) {
          const params = query.parameters
            .map((p) => `${p.name}${p.required ? '' : '?'}:${p.type}`)
            .join(', ');
          lines.push(`    • ${query.name}(${params}) → ${query.returns} — ${query.description}`);
        }
      }
    }

    lines.push('');
    lines.push(`=== Total: ${caps.length} modules, ${caps.reduce((a, c) => a + c.actions.length, 0)} actions, ${caps.reduce((a, c) => a + c.queries.length, 0)} queries ===`);

    return lines.join('\n');
  }
}
