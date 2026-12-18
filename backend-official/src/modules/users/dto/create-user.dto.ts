import { Transform, TransformFnParams } from 'class-transformer';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const trimValue = ({ value }: TransformFnParams) => (typeof value === 'string' ? value.trim() : value);
export const blankToNull = ({ value }: TransformFnParams) => (typeof value === 'string' ? value.trim() || null : value);

export class CreateUserDto {
    @Transform(trimValue)
    @IsString()
    @IsNotEmpty()
    @MaxLength(80)
    name: string;

    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsNotEmpty()
    @IsEmail({}, { message: 'email không hợp lệ' })
    email: string;

    @IsNotEmpty()
    @MinLength(6, { message: 'password phải có ít nhất 6 ký tự' })
    @MaxLength(72)
    password: string;

    @Transform(blankToNull)
    @IsOptional()
    @IsString()
    @MaxLength(20)
    phone?: string | null;

    @Transform(blankToNull)
    @IsOptional()
    @IsString()
    @MaxLength(200)
    address?: string | null;

    @IsNotEmpty()
    @IsIn(['USER', 'ADMIN'])
    role: string;
}
