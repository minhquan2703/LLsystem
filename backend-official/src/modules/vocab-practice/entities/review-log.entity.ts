import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

//nhật ký mỗi lần ôn một nghĩa: dữ liệu để tối ưu tham số FSRS theo từng người
@Entity('review_logs')
@Index(['userId', 'senseId'])
export class ReviewLog {
    @PrimaryGeneratedColumn()
    id: number;

    @Column()
    userId: string;

    @Column()
    senseId: number;

    //1 = Again, 2 = Hard, 3 = Good, 4 = Easy
    @Column({ type: 'smallint' })
    rating: number;

    //số ngày kể từ lần ôn trước (0 nếu là lần đầu)
    @Column({ type: 'float', default: 0 })
    elapsedDays: number;

    @Column({ type: 'int' })
    scheduledDays: number;

    //độ ổn định và độ khó sau lần ôn này
    @Column({ type: 'float' })
    stability: number;

    @Column({ type: 'float' })
    difficulty: number;

    //xác suất nhớ ngay trước lần ôn (null nếu là lần đầu)
    @Column({ type: 'float', nullable: true })
    retrievability: number | null;

    @CreateDateColumn({ type: 'timestamptz' })
    reviewedAt: Date;
}
