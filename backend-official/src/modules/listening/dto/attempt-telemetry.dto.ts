import { ArrayMaxSize, IsArray, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class AttemptTelemetryDto {
    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(1000)
    replayCount?: number;

    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(100)
    hintsUsed?: number;

    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(3_600_000)
    durationMs?: number;

    @IsOptional()
    @IsNumber()
    @Min(0.25)
    @Max(3)
    playbackRate?: number;
}

export class SubmitAttemptDto extends AttemptTelemetryDto {
    @ValidateIf((dto: SubmitAttemptDto) => dto.answers === undefined)
    @IsString()
    @MaxLength(4000)
    typedText?: string;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(60)
    @IsString({ each: true })
    @MaxLength(80, { each: true })
    answers?: string[];
}

export class RevealDto extends AttemptTelemetryDto {
    @IsOptional()
    @IsString()
    @MaxLength(4000)
    typedText?: string;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(60)
    @IsString({ each: true })
    @MaxLength(80, { each: true })
    answers?: string[];
}
