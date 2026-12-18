import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ClientFeedback,
  DeliveryReviewNoteType,
  EngagementHealth,
} from '@prisma/client';

export class DeliveryReviewEmployeeNoteDto {
  @ApiProperty()
  @IsUUID()
  candidateId!: string;

  @ApiProperty({ enum: DeliveryReviewNoteType })
  @IsEnum(DeliveryReviewNoteType)
  noteType!: DeliveryReviewNoteType;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  notes!: string;

  /** Optional image as raw base64 or data URL (image/jpeg|png|webp|gif, max 2MB). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageBase64?: string | null;

  @ApiPropertyOptional({ example: 'image/png' })
  @IsOptional()
  @IsString()
  imageMime?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageFileName?: string | null;
}

export class UpsertDeliveryReviewDto {
  @ApiProperty()
  @IsUUID()
  clientId!: string;

  /** Inclusive start of the review window (YYYY-MM-DD). */
  @ApiProperty({ example: '2025-07-01' })
  @IsDateString()
  periodStart!: string;

  /** Inclusive end of the review window (YYYY-MM-DD). */
  @ApiProperty({ example: '2025-07-07' })
  @IsDateString()
  periodEnd!: string;

  @ApiPropertyOptional({
    description: 'Date the review was recorded; defaults to today',
  })
  @IsOptional()
  @IsDateString()
  reviewDate?: string;

  @ApiProperty({ enum: ClientFeedback })
  @IsEnum(ClientFeedback)
  clientFeedback!: ClientFeedback;

  @ApiProperty({ enum: EngagementHealth })
  @IsEnum(EngagementHealth)
  engagementHealth!: EngagementHealth;

  @ApiPropertyOptional()
  @ValidateIf(
    (o: UpsertDeliveryReviewDto) =>
      o.engagementHealth === EngagementHealth.AT_RISK ||
      o.engagementHealth === EngagementHealth.ESCALATED,
  )
  @IsString()
  @MinLength(1)
  escalationNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  newPosition?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  areaToExplore?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rampdown?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  closure?: string;

  @ApiPropertyOptional({ type: [DeliveryReviewEmployeeNoteDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DeliveryReviewEmployeeNoteDto)
  @ArrayUnique((o: DeliveryReviewEmployeeNoteDto) => o.candidateId)
  employeeNotes?: DeliveryReviewEmployeeNoteDto[];
}
