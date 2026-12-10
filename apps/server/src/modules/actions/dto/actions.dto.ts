import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SendReceiptActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  businessId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  invoiceId!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  contactEmail?: string;
}

export class RemindContactActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  businessId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  contactId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;
}

export class BookingFollowupActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  businessId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  bookingId!: string;
}
