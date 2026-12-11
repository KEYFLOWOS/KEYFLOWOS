import { IsArray, IsOptional, IsString } from 'class-validator';

export class PushAccountingInvoicesDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  invoiceIds?: string[];
}

export class PushAccountingCustomersDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  contactIds?: string[];
}
