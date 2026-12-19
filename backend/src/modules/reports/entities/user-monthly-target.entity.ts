import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('user_monthly_targets')
@Unique('UQ_user_monthly_targets_user_month', ['userId', 'month'])
export class UserMonthlyTarget {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Index('IDX_user_monthly_targets_user_id')
  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: number;

  @Index('IDX_user_monthly_targets_month')
  @Column({ type: 'varchar', length: 7 })
  month: string;

  @Column({ name: 'target_leads', type: 'int', default: 15 })
  targetLeads: number;

  @Column({ name: 'target_partner_routed', type: 'int', default: 5 })
  targetPartnerRouted: number;

  @Column({
    name: 'target_volume',
    type: 'decimal',
    precision: 15,
    scale: 2,
    default: 0,
  })
  targetVolume: string;

  @Column({
    name: 'updated_by',
    type: 'bigint',
    unsigned: true,
    nullable: true,
  })
  updatedBy?: number | null;

  @CreateDateColumn({ name: 'created_at', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', precision: 6 })
  updatedAt: Date;
}
