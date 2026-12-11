import { IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CommerceAiSearchDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  query!: string;
}

export class CommerceAiContactDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  contactId!: string;
}

export class CommerceAiCommandDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  command!: string;
}

export class CommerceAiActionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  action!: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, any>;
}

export class CommerceAiConversationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  conversationText!: string;
}
