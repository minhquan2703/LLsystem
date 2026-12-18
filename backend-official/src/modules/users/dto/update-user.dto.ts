import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { blankToNull, trimValue } from './create-user.dto';

export class ProfileDto {
    @Transform(trimValue)
    @IsOptional()
    @IsString()
    @MinLength(2, { message: 'name phải có ít nhất 2 ký tự' })
    @MaxLength(80)
    name?: string;

    @Transform(blankToNull)
    @IsOptional()
    @Matches(/^[0-9+ ().-]{8,20}$/, { message: 'số điện thoại không hợp lệ' })
    phone?: string | null;

    @Transform(blankToNull)
    @IsOptional()
    @IsString()
    @MaxLength(200)
    address?: string | null;

    @IsOptional()
    @IsNumber()
    @Min(4)
    @Max(9)
    targetBand?: number | null;

    @Transform(blankToNull)
    @IsOptional()
    @IsDateString()
    examDate?: string | null;
}

export class UpdateProfileDto extends ProfileDto {
    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(9)
    currentBand?: number | null;

    @IsOptional()
    @IsBoolean()
    reminderEnabled?: boolean;

    @IsOptional()
    @IsIn(['vi', 'en'])
    transLang?: string;

    @IsOptional()
    @IsNumber()
    @Min(1)
    @Max(9)
    hskLevel?: number;
}

export class UpdateUserDto extends ProfileDto {
    @IsUUID('4', { message: 'id không hợp lệ' })
    @IsNotEmpty({ message: 'id không được để trống' })
    id: string;

    @IsOptional()
    @IsIn(['USER', 'ADMIN'])
    role?: string;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @IsOptional()
    @IsBoolean()
    isLocked?: boolean;
}

export class ChangeOwnPasswordDto {
    @IsString()
    @IsNotEmpty()
    currentPassword: string;

    @IsString()
    @MinLength(6, { message: 'password phải có ít nhất 6 ký tự' })
    @MaxLength(72)
    password: string;

    @IsString()
    @IsNotEmpty()
    confirmPassword: string;
}
