import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class UpsertEmployeeCostDto {
  /** Employee monthly salary. Defaults to 0. */
  @ApiProperty({
    example: 0,
    default: 0,
    description: 'Monthly salary. Defaults to 0.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  monthlySalary?: number;

  /** Separate operating cost. Defaults to 0 (not derived from salary). */
  @ApiProperty({
    example: 0,
    default: 0,
    description: 'Operating cost. Defaults to 0.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  operatingCost?: number;

  @ApiPropertyOptional({ example: 'INR' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(8)
  currency?: string;

  @ApiProperty({ example: '2026-01-01' })
  @IsDateString()
  effectiveFrom!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class UpsertClientFinanceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalBillingName?: string | null;

  @ApiProperty({ example: 0, default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  taxes?: number;

  @ApiProperty({ example: 0, default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  otherExpenses?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}
