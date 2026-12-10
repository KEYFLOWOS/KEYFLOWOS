import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ConnectShopifyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  shopDomain!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  accessToken!: string;
}
