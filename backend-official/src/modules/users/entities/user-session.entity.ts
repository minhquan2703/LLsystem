import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '@/modules/users/entities/user.entity';

//one row per signed-in device
@Entity('user_sessions')
export class UserSession {
    @PrimaryColumn('uuid')
    id: string;

    @Index()
    @Column('uuid')
    userId: string;

    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'userId' })
    user: User;

    //hash of the current refresh token, it changes on every refresh
    @Column({ type: 'varchar', length: 64, select: false })
    tokenHash: string;

    @Column({ type: 'varchar', length: 255, nullable: true })
    userAgent: string | null;

    @CreateDateColumn({ type: 'timestamptz' })
    createdAt: Date;

    @Column({ type: 'timestamptz' })
    lastUsedAt: Date;

    @Column({ type: 'timestamptz' })
    expiresAt: Date;
}
