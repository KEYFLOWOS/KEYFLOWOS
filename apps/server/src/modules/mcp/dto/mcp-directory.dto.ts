import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ValidateMcpEndpointDto {
  @IsString()
  @MinLength(8)
  @MaxLength(2048)
  url!: string;
}

export class ApproveMcpToolPinDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  serverKey!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  toolName!: string;

  @IsString()
  @Matches(/^[0-9a-f]{64}$/i, { message: 'expectedSha256 must be a 64-character SHA-256 hex digest' })
  expectedSha256!: string;
}
