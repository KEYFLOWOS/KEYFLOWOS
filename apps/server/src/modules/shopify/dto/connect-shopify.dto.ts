import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class ConnectShopifyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  @Matches(/^(?:https?:\/\/)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com\/?$/i, {
    message: 'shopDomain must be a valid *.myshopify.com store domain',
  })
  shopDomain!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  accessToken!: string;
}
