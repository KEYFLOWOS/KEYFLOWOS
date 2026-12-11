import { Allow, IsObject, IsOptional } from 'class-validator';

export class CreatePortalAccessDto {
  /**
   * portal-grant-tenant anti-enumeration invariant: missing or non-string
   * contactId must reach PortalService.createAccess so it responds with a
   * byte-identical 404 (not 400).
   */
  @IsOptional()
  @Allow()
  contactId?: unknown;

  @IsOptional()
  @IsObject()
  settings?: Record<string, boolean>;
}

export class UpdatePortalSettingsDto {
  @IsObject()
  settings!: Record<string, boolean>;
}
