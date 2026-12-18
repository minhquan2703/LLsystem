import { Transform, TransformFnParams } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: TransformFnParams) => (typeof value === 'string' ? value.trim() : value);
const email = ({ value }: TransformFnParams) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class EmailDto {
    @Transform(email)
    @IsNotEmpty({ message: 'email không được để trống' })
    @IsEmail({}, { message: 'email không hợp lệ' })
    email: string;
}

export class CreateAuthDto extends EmailDto {
    @IsNotEmpty({ message: 'password không được để trống' })
    @MinLength(6, { message: 'password phải có ít nhất 6 ký tự' })
    @MaxLength(72, { message: 'password tối đa 72 ký tự' })
    password: string;

    @Transform(trim)
    @IsString()
    @IsNotEmpty({ message: 'name không được để trống' })
    @MaxLength(80, { message: 'name tối đa 80 ký tự' })
    name: string;
}

export class CodeAuthDto {
    @IsUUID('4', { message: '_id không hợp lệ' })
    _id: string;

    @Transform(trim)
    @IsString()
    @IsNotEmpty({ message: 'code không được để trống' })
    code: string;
}

export class ChangePasswordAuthDto extends EmailDto {
    @Transform(trim)
    @IsString()
    @IsNotEmpty({ message: 'code không được để trống' })
    code: string;

    @IsNotEmpty({ message: 'password không được để trống' })
    @MinLength(6, { message: 'password phải có ít nhất 6 ký tự' })
    @MaxLength(72, { message: 'password tối đa 72 ký tự' })
    password: string;

    @IsNotEmpty({ message: 'confirmPassword không được để trống' })
    confirmPassword: string;
}
