import { AuthError } from "next-auth";

export class InvalidEmailPasswordError extends AuthError {
    static type = "Email/Password không hợp lệ"
}

export class InactiveAccountError extends AuthError {
    static type = "Tài khoản chưa được kích hoạt"
}
export class LockedAccountError extends AuthError {
    static type = "Tài khoản đã bị khóa"
}

export class TooManyLoginError extends AuthError {
    static type = "Bạn thử quá nhiều lần, hãy đợi một phút"
}
