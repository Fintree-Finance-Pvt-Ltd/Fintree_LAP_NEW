import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

export enum UnlockRequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

@Entity('user_unlock_requests')
export class UserUnlockRequest {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Index('IDX_unlock_requests_user_id')
  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ name: 'attendance_id', type: 'bigint', unsigned: true, nullable: true })
  attendanceId?: number | null;

  @Column({ name: 'missed_date', type: 'varchar', length: 10 })
  missedDate: string;

  @Index('IDX_unlock_requests_approver_id')
  @Column({ name: 'approver_id', type: 'bigint', unsigned: true, nullable: true })
  approverId?: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'approver_id' })
  approver?: User | null;

  @Index('IDX_unlock_requests_status')
  @Column({ type: 'varchar', length: 20, default: UnlockRequestStatus.PENDING })
  status: UnlockRequestStatus;

  @Column({ name: 'request_reason', type: 'text', nullable: true })
  requestReason?: string | null;

  @Column({ name: 'approved_by', type: 'bigint', unsigned: true, nullable: true })
  approvedBy?: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'approved_by' })
  approvedByUser?: User | null;

  @Column({ name: 'approved_at', type: 'datetime', precision: 6, nullable: true })
  approvedAt?: Date | null;

  @Column({ name: 'approval_remarks', type: 'text', nullable: true })
  approvalRemarks?: string | null;

  @CreateDateColumn({ name: 'created_at', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', precision: 6 })
  updatedAt: Date;
}
