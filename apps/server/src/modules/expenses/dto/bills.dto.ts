import { Allow, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateBillDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description!: string;

  @IsNumber()
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  vendor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  categoryId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  paymentMethod?: string;
}

export class PayBillDto {
  @IsOptional()
  @Allow()
  paymentMethod?: unknown;

  @IsOptional()
  @Allow()
  paidAt?: unknown;

  @IsOptional()
  @Allow()
  paymentAccountId?: unknown;
}

export class VoidBillDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
