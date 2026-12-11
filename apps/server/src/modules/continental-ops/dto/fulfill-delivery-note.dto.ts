import { IsOptional, IsString, MaxLength } from 'class-validator';

export class FulfillDeliveryNoteDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  delivererName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  delivererSignature?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  receiverName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  receiverSignature?: string;
}
