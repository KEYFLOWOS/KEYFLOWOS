import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RefreshTokenDto {
  /**
   * The refresh token issued at login or by a previous refresh.
   * Optional in the JSON body when presented via the `HttpOnly`
   * `kf_refresh_token` cookie (Audit Finding 1).
   */
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'refreshToken is required' })
  @MaxLength(4096)
  refreshToken?: string;
}
