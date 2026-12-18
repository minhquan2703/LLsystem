import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DictationSession } from './dictation-session.entity';
import { ListeningSegment } from './listening-segment.entity';
import { AttemptResultPayload } from '../listening.types';

@Entity('dictation_attempts')
@Index(['sessionId', 'segmentIdx', 'attemptNo'], { unique: true })
@Index(['userId', 'isFinal'])
export class DictationAttempt {
    @PrimaryGeneratedColumn()
    id: number;

    @Column()
    sessionId: number;

    @ManyToOne(() => DictationSession, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'sessionId' })
    session: DictationSession;

    @Column({ type: 'varchar' })
    userId: string;

    @Column()
    segmentId: number;

    @ManyToOne(() => ListeningSegment, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'segmentId' })
    segment: ListeningSegment;

    @Column({ type: 'int' })
    segmentIdx: number;

    @Column({ type: 'int' })
    attemptNo: number;

    @Column({ type: 'text' })
    typedText: string;

    @Column({ type: 'float' })
    accuracy: number;

    @Column({ type: 'int' })
    correct: number;

    @Column({ type: 'int' })
    total: number;

    @Column({ type: 'varchar', length: 10, default: 'full' })
    difficulty: 'gap' | 'full';

    @Column({ type: 'jsonb', nullable: true })
    answers: string[] | null;

    @Column({ type: 'jsonb' })
    result: AttemptResultPayload;

    @Column({ type: 'boolean', default: false })
    revealed: boolean;

    @Column({ type: 'boolean', default: false })
    isFinal: boolean;

    @Column({ type: 'int', default: 0 })
    hintsUsed: number;

    @Column({ type: 'int', default: 0 })
    replayCount: number;

    @Column({ type: 'int', default: 0 })
    durationMs: number;

    @Column({ type: 'float', default: 1 })
    playbackRate: number;

    @CreateDateColumn({ type: 'timestamptz' })
    createdAt: Date;
}
