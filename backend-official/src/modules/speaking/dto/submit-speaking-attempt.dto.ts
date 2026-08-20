import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

export class SubmitSpeakingAttemptDto {

    //id của câu hỏi mà user vừa nộp voice
    @IsInt()
    @Min(1)
    questionId: number;

    //convert file audio trong rq ở frontend thành base64 rồi mới gửi xuống be
    @IsString()
    @IsNotEmpty()
    audioBase64: string;

    //định dạng file audio, field này dùng để xác thực xem file đã được convert thành base64 kia có thật sự là audio ko
    @IsString()
    @Matches(/^audio\//)
    mimeType: string;

    //thời lượng voice
    @IsNumber()
    @Min(3)
    @Max(200)
    durationSeconds: number;


    //số lần tạm dừng voice
    @IsOptional()
    @IsInt()
    @Min(0)
    pauseCount?: number;


    //tổng thời gian pause tính bằng giây
    @IsOptional()
    @IsNumber()
    @Min(0)
    totalPauseSeconds?: number;


    //số lần pause lâu, để đánh dấu 1 lần pause là pause lâu thì tôi chưa rõ bằng cách nào, có lẽ là nếu x > condition(số giây) thì được tính là pause lâu
    @IsOptional()
    @IsInt()
    @Min(0)
    longPauseCount?: number;

    //đây là option true false xem có tích vào ratio speech ko, nhưng tôi ko biết nút tick này có ý nghĩa gì
    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(1)
    speechRatio?: number;
}
