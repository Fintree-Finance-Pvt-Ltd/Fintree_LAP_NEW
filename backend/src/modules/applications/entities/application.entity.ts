import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from "typeorm";

import { ApplicationStage } from "../../../common/enums/application-stage.enum";
import { ApplicationStatus } from "../../../common/enums/application-status.enum";
import { CoApplicant } from "../../co-applicants/entities/co-applicant.entity";
import { ContactPerson } from "../../contact-persons/entities/contact-person.entity";
import { FamilyMember } from "../../family-members/entities/family-member.entity";
import { CustomerProfile } from "../../customer-profiles/entities/customer-profile.entity";
import { Document } from "../../documents/entities/document.entity";
import { Workflow } from "../../workflow/entities/workflow.entity";
import { ChargesReceipt } from "../../charges-receipts/entities/charges-receipt.entity";
import { KycVerificationStatus } from "../../varification/entities/kyc-verification-status.entity";
import { Product } from "../../products/entities/product.entity";
import { Partner } from "../../partners/entities/partner.entity";

@Entity("applications")
export class Application {
  @PrimaryGeneratedColumn({ type: "bigint", unsigned: true })
  id: number;

  @Index()
  @Column({ name: "application_number", length: 40, unique: true })
  applicationNumber: string;

  @Column({ name: "customer_name", length: 160 })
  customerName: string;

  @Column({ length: 20 })
  mobile: string;

  @Column({ length: 10, nullable: true })
  pan?: string;

  @Column({ name: "pan_verified", default: false })
  panVerified: boolean;

  @Index("IDX_applications_product_id")
  @Column({
    name: "product_id",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  productId?: number | null;

  @ManyToOne(() => Product, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "product_id" })
  product?: Product | null;

  @Column({
    name: "requested_amount",
    type: "decimal",
    precision: 15,
    scale: 2,
    default: 0,
  })
  requestedAmount: string;

  @Index()
  @Column({
    type: "enum",
    enum: ApplicationStage,
    default: ApplicationStage.RM,
  })
  stage: ApplicationStage;

  @Index()
  @Column({
    type: "enum",
    enum: ApplicationStatus,
    default: ApplicationStatus.DRAFT,
  })
  status: ApplicationStatus;

  @Column({
    name: "assigned_to",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  assignedTo?: number;

  @Column({ name: "next_follow_up_date", length: 30, nullable: true })
  nextFollowUpDate?: string;

  @Index("IDX_applications_sent_to_partner_id")
  @Column({
    name: "sent_to_partner_id",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  sentToPartnerId?: number | null;

  @ManyToOne(() => Partner, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "sent_to_partner_id" })
  sentToPartner?: Partner | null;

  @Column({
    name: "sent_to_partner_at",
    type: "datetime",
    precision: 6,
    nullable: true,
  })
  sentToPartnerAt?: Date | null;

  @Column({
    name: "sent_to_partner_by",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  sentToPartnerBy?: number | null;

  @Column({ name: "partner_remarks", type: "text", nullable: true })
  partnerRemarks?: string | null;

  @Column({
    name: "partner_outcome",
    type: "varchar",
    length: 30,
    nullable: true,
  })
  partnerOutcome?: string | null;

  @Column({ name: "partner_outcome_notes", type: "text", nullable: true })
  partnerOutcomeNotes?: string | null;

  @Column({
    name: "partner_outcome_updated_at",
    type: "datetime",
    precision: 6,
    nullable: true,
  })
  partnerOutcomeUpdatedAt?: Date | null;

  @Column({ name: "bm_remarks", type: "text", nullable: true })
  bmRemarks?: string | null;

  @Column({
    name: "bm_decided_at",
    type: "datetime",
    precision: 6,
    nullable: true,
  })
  bmDecidedAt?: Date | null;

  @Column({
    name: "bm_decided_by",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  bmDecidedBy?: number | null;

  @Column({
    name: "rm_with_customer_photo_url",
    type: "varchar",
    length: 500,
    nullable: true,
  })
  rmWithCustomerPhotoUrl?: string | null;

  @Column({
    name: "rm_with_customer_photo_at",
    type: "datetime",
    precision: 6,
    nullable: true,
  })
  rmWithCustomerPhotoAt?: Date | null;

  @Column({
    name: "rm_with_customer_lat",
    type: "decimal",
    precision: 10,
    scale: 7,
    nullable: true,
  })
  rmWithCustomerLat?: string | null;

  @Column({
    name: "rm_with_customer_lng",
    type: "decimal",
    precision: 10,
    scale: 7,
    nullable: true,
  })
  rmWithCustomerLng?: string | null;

  @VersionColumn()
  version: number;

  @CreateDateColumn({ name: "created_at", precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", precision: 6 })
  updatedAt: Date;

  @Column({
    name: "created_by",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  createdBy?: number;

  @Column({
    name: "updated_by",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  updatedBy?: number;

  @OneToOne(() => CustomerProfile, (profile) => profile.application)
  customerProfile?: CustomerProfile;

  @OneToMany(() => ContactPerson, (contact) => contact.application)
  contactPersons?: ContactPerson[];

  @OneToMany(() => FamilyMember, (familyMember) => familyMember.application)
  familyMembers?: FamilyMember[];

  @OneToMany(() => CoApplicant, (coApplicant) => coApplicant.application)
  coApplicants?: CoApplicant[];

  @OneToMany(() => Document, (document) => document.application)
  documents?: Document[];

  @OneToOne(() => Workflow, (workflow) => workflow.application)
  workflow?: Workflow;

  @OneToMany(
    () => ChargesReceipt,
    (chargesReceipt) => chargesReceipt.application,
  )
  chargesReceipts?: ChargesReceipt[];

  @OneToMany(
    () => KycVerificationStatus,
    (kycVerificationStatus) => kycVerificationStatus.application,
  )
  kycVerificationStatuses?: KycVerificationStatus[];
}
