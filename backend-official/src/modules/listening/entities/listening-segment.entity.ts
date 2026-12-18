import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ListeningLesson } from './listening-lesson.entity';
import { WordFeatures } from '../dictation-grader';

@Entity('listening_segments')
@Index(['lessonId', 'idx'], { unique: true })
export class ListeningSegment {
    @PrimaryGeneratedColumn()
    id: number;

    @Column()
    lessonId: number;

    @ManyToOne(() => ListeningLesson, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'lessonId' })
    lesson: ListeningLesson;

    @Column({ type: 'int' })
    idx: number;

    @Column({ type: 'varchar', length: 60, nullable: true })
    speaker: string | null;

    @Column({ type: 'text' })
    text: string;

    @Column({ type: 'int' })
    startMs: number;

    @Column({ type: 'int' })
    endMs: number;

    @Column({ type: 'varchar', length: 255 })
    clipPath: string;

    @Column({ type: 'int' })
    wordCount: number;

    @Column({ type: 'float', default: 1 })
    confidence: number;

    @Column({ type: 'jsonb', default: '[]' })
    words: WordFeatures[];
}
