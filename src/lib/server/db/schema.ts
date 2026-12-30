import { relations } from 'drizzle-orm';
import {
	boolean,
	date,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';

// ============================================================================
// JSONB Payload Types
// ============================================================================

export interface EquipmentSpecItem {
	label: string;
	value: string;
}

export interface EquipmentAccessoryItem {
	name: string;
	quantity: number;
	required: boolean;
}

export interface InspectionChecklistItem {
	itemName: string;
	expectedQuantity: number;
	checked: boolean;
	note?: string;
}

// ============================================================================
// PostgreSQL Enums (English system identifiers per AGENTS.md)
// ============================================================================

export const picRoleEnum = pgEnum('pic_role', ['SUPER_ADMIN', 'LAB_PIC']);

export const equipmentCategoryEnum = pgEnum('equipment_category', [
	'COMPUTING_LAPTOP',
	'CAMERA_MULTIMEDIA',
	'AUDIO_VISUAL',
	'NETWORKING_IOT',
	'STUDIO_ACCESSORIES',
	'MEASUREMENT_TOOLS'
]);

export const equipmentConditionEnum = pgEnum('equipment_condition', [
	'EXCELLENT',
	'GOOD',
	'FAIR',
	'UNDER_MAINTENANCE'
]);

export const borrowerRoleEnum = pgEnum('borrower_role', ['STUDENT', 'LECTURER', 'STAFF']);

export const loanStatusEnum = pgEnum('loan_status', [
	'PENDING_VERIFICATION',
	'PENDING_APPROVAL',
	'APPROVED',
	'BORROWED',
	'OVERDUE',
	'RETURNED',
	'REJECTED',
	'CANCELLED',
	'EXPIRED'
]);

export const handoverTypeEnum = pgEnum('handover_type', ['CHECKOUT', 'CHECKIN']);

export const inspectionConditionEnum = pgEnum('inspection_condition', [
	'EXCELLENT',
	'GOOD',
	'MINOR_DAMAGE',
	'MAJOR_DAMAGE'
]);

export const magicLinkPurposeEnum = pgEnum('magic_link_purpose', [
	'VERIFY_REQUEST',
	'STATUS_ACCESS'
]);

export const auditActorTypeEnum = pgEnum('audit_actor_type', ['PIC', 'BORROWER', 'SYSTEM']);

export const auditEventTypeEnum = pgEnum('audit_event_type', [
	'REQUEST_CREATED',
	'EMAIL_VERIFIED',
	'APPROVED',
	'REJECTED',
	'CANCELLED',
	'CHECKOUT_BAST',
	'CHECKIN_BAST',
	'RETURNED',
	'MARKED_OVERDUE',
	'PENALTY_APPLIED',
	'PENALTY_LIFTED',
	'INVENTORY_UPDATED',
	'HOLIDAY_UPDATED'
]);

export const notificationTypeEnum = pgEnum('notification_type', ['DUE_TODAY', 'OVERDUE']);

// ============================================================================
// Tables
// ============================================================================

export const picUsers = pgTable(
	'pic_users',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		name: text('name').notNull(),
		nip: text('nip').notNull().unique(),
		email: text('email').notNull().unique(),
		passwordHash: text('password_hash').notNull(),
		labName: text('lab_name').notNull(),
		phone: text('phone'),
		role: picRoleEnum('role').notNull().default('LAB_PIC'),
		isDemoAccount: boolean('is_demo_account').notNull().default(false),
		isActive: boolean('is_active').notNull().default(true),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [index('idx_pic_users_is_demo').on(table.isDemoAccount)]
);

export const picSessions = pgTable(
	'pic_sessions',
	{
		id: text('id').primaryKey(),
		picUserId: uuid('pic_user_id')
			.notNull()
			.references(() => picUsers.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		index('idx_pic_sessions_user_id').on(table.picUserId),
		index('idx_pic_sessions_expires_at').on(table.expiresAt)
	]
);

export const equipment = pgTable(
	'equipment',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		slug: text('slug').notNull().unique(),
		sku: text('sku').notNull().unique(),
		name: text('name').notNull(),
		description: text('description').notNull(),
		category: equipmentCategoryEnum('category').notNull(),
		totalStock: integer('total_stock').notNull(),
		maintenanceStock: integer('maintenance_stock').notNull().default(0),
		conditionStatus: equipmentConditionEnum('condition_status').notNull().default('GOOD'),
		conditionNote: text('condition_note'),
		specs: jsonb('specs').$type<EquipmentSpecItem[]>().notNull().default([]),
		accessories: jsonb('accessories').$type<EquipmentAccessoryItem[]>().notNull().default([]),
		storageLocation: text('storage_location').notNull(),
		picId: uuid('pic_id')
			.notNull()
			.references(() => picUsers.id, { onDelete: 'restrict' }),
		imageUrl: text('image_url'),
		isActive: boolean('is_active').notNull().default(true),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		index('idx_equipment_category').on(table.category),
		index('idx_equipment_pic_id').on(table.picId),
		index('idx_equipment_is_active').on(table.isActive)
	]
);

export const loanRequests = pgTable(
	'loan_requests',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		requestCode: text('request_code').notNull().unique(),
		borrowerRole: borrowerRoleEnum('borrower_role').notNull(),
		borrowerName: text('borrower_name').notNull(),
		borrowerIdNumber: text('borrower_id_number').notNull(),
		borrowerEmail: text('borrower_email').notNull(),
		borrowerWhatsapp: text('borrower_whatsapp').notNull(),
		equipmentId: uuid('equipment_id')
			.notNull()
			.references(() => equipment.id, { onDelete: 'restrict' }),
		quantity: integer('quantity').notNull(),
		purpose: text('purpose').notNull(),
		pickupAt: timestamp('pickup_at', { withTimezone: true }).notNull(),
		plannedReturnAt: timestamp('planned_return_at', { withTimezone: true }).notNull(),
		effectiveDueAt: timestamp('effective_due_at', { withTimezone: true }).notNull(),
		status: loanStatusEnum('status').notNull().default('PENDING_VERIFICATION'),
		verificationTokenHash: text('verification_token_hash'),
		qrTokenHash: text('qr_token_hash'),
		rejectionReason: text('rejection_reason'),
		approvedBy: uuid('approved_by').references(() => picUsers.id, { onDelete: 'set null' }),
		verifiedAt: timestamp('verified_at', { withTimezone: true }),
		approvedAt: timestamp('approved_at', { withTimezone: true }),
		checkedOutAt: timestamp('checked_out_at', { withTimezone: true }),
		returnedAt: timestamp('returned_at', { withTimezone: true }),
		cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		index('idx_loan_requests_availability').on(
			table.equipmentId,
			table.status,
			table.pickupAt,
			table.effectiveDueAt
		),
		index('idx_loan_requests_status_due').on(table.status, table.effectiveDueAt),
		index('idx_loan_requests_borrower_id').on(table.borrowerIdNumber),
		index('idx_loan_requests_borrower_email').on(table.borrowerEmail),
		index('idx_loan_requests_created_at').on(table.createdAt)
	]
);

export const magicLinks = pgTable(
	'magic_links',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		requestId: uuid('request_id')
			.notNull()
			.references(() => loanRequests.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash').notNull().unique(),
		purpose: magicLinkPurposeEnum('purpose').notNull(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		usedAt: timestamp('used_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		index('idx_magic_links_request_id').on(table.requestId),
		index('idx_magic_links_expires_at').on(table.expiresAt)
	]
);

export const handoverInspections = pgTable(
	'handover_inspections',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		requestId: uuid('request_id')
			.notNull()
			.references(() => loanRequests.id, { onDelete: 'cascade' }),
		type: handoverTypeEnum('type').notNull(),
		checklist: jsonb('checklist').$type<InspectionChecklistItem[]>().notNull().default([]),
		conditionRating: inspectionConditionEnum('condition_rating').notNull(),
		notes: text('notes'),
		bastPdfUrl: text('bast_pdf_url'),
		inspectedBy: uuid('inspected_by')
			.notNull()
			.references(() => picUsers.id, { onDelete: 'restrict' }),
		inspectedAt: timestamp('inspected_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		uniqueIndex('uq_handover_inspections_request_type').on(table.requestId, table.type),
		index('idx_handover_inspections_inspected_by').on(table.inspectedBy)
	]
);

export const borrowerPenalties = pgTable(
	'borrower_penalties',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		borrowerEmail: text('borrower_email').notNull(),
		borrowerIdNumber: text('borrower_id_number').notNull(),
		reason: text('reason').notNull(),
		startsAt: timestamp('starts_at', { withTimezone: true }).notNull().defaultNow(),
		blockedUntil: timestamp('blocked_until', { withTimezone: true }).notNull(),
		sourceLoanId: uuid('source_loan_id')
			.notNull()
			.unique()
			.references(() => loanRequests.id, { onDelete: 'restrict' }),
		liftedAt: timestamp('lifted_at', { withTimezone: true }),
		liftedBy: uuid('lifted_by').references(() => picUsers.id, { onDelete: 'set null' }),
		liftReason: text('lift_reason'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		index('idx_borrower_penalties_id_number').on(table.borrowerIdNumber),
		index('idx_borrower_penalties_email').on(table.borrowerEmail),
		index('idx_borrower_penalties_blocked_until').on(table.blockedUntil)
	]
);

export const labHolidays = pgTable(
	'lab_holidays',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		holidayDate: date('holiday_date', { mode: 'string' }).notNull().unique(),
		name: text('name').notNull(),
		createdBy: uuid('created_by').references(() => picUsers.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [index('idx_lab_holidays_date').on(table.holidayDate)]
);

export const auditLogs = pgTable(
	'audit_logs',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		requestId: uuid('request_id').references(() => loanRequests.id, { onDelete: 'set null' }),
		eventType: auditEventTypeEnum('event_type').notNull(),
		actorType: auditActorTypeEnum('actor_type').notNull(),
		actorPicId: uuid('actor_pic_id').references(() => picUsers.id, { onDelete: 'set null' }),
		actorName: text('actor_name').notNull(),
		summary: text('summary').notNull(),
		metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		index('idx_audit_logs_request_id').on(table.requestId),
		index('idx_audit_logs_event_type').on(table.eventType),
		index('idx_audit_logs_created_at').on(table.createdAt)
	]
);

export const notificationLogs = pgTable(
	'notification_logs',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		requestId: uuid('request_id')
			.notNull()
			.references(() => loanRequests.id, { onDelete: 'cascade' }),
		notificationType: notificationTypeEnum('notification_type').notNull(),
		sentDateWib: date('sent_date_wib', { mode: 'string' }).notNull(),
		sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		uniqueIndex('uq_notification_logs_dedup').on(
			table.requestId,
			table.notificationType,
			table.sentDateWib
		)
	]
);

// ============================================================================
// Drizzle Relational Definitions (0.45.x stable syntax)
// ============================================================================

export const picUsersRelations = relations(picUsers, ({ many }) => ({
	sessions: many(picSessions),
	managedEquipment: many(equipment),
	approvedRequests: many(loanRequests),
	inspections: many(handoverInspections),
	liftedPenalties: many(borrowerPenalties),
	createdHolidays: many(labHolidays),
	auditLogs: many(auditLogs)
}));

export const picSessionsRelations = relations(picSessions, ({ one }) => ({
	picUser: one(picUsers, {
		fields: [picSessions.picUserId],
		references: [picUsers.id]
	})
}));

export const equipmentRelations = relations(equipment, ({ one, many }) => ({
	pic: one(picUsers, {
		fields: [equipment.picId],
		references: [picUsers.id]
	}),
	loanRequests: many(loanRequests)
}));

export const loanRequestsRelations = relations(loanRequests, ({ one, many }) => ({
	equipment: one(equipment, {
		fields: [loanRequests.equipmentId],
		references: [equipment.id]
	}),
	approver: one(picUsers, {
		fields: [loanRequests.approvedBy],
		references: [picUsers.id]
	}),
	magicLinks: many(magicLinks),
	inspections: many(handoverInspections),
	penalty: one(borrowerPenalties, {
		fields: [loanRequests.id],
		references: [borrowerPenalties.sourceLoanId]
	}),
	auditLogs: many(auditLogs),
	notificationLogs: many(notificationLogs)
}));

export const magicLinksRelations = relations(magicLinks, ({ one }) => ({
	loanRequest: one(loanRequests, {
		fields: [magicLinks.requestId],
		references: [loanRequests.id]
	})
}));

export const handoverInspectionsRelations = relations(handoverInspections, ({ one }) => ({
	loanRequest: one(loanRequests, {
		fields: [handoverInspections.requestId],
		references: [loanRequests.id]
	}),
	inspector: one(picUsers, {
		fields: [handoverInspections.inspectedBy],
		references: [picUsers.id]
	})
}));

export const borrowerPenaltiesRelations = relations(borrowerPenalties, ({ one }) => ({
	sourceLoan: one(loanRequests, {
		fields: [borrowerPenalties.sourceLoanId],
		references: [loanRequests.id]
	}),
	liftedByPic: one(picUsers, {
		fields: [borrowerPenalties.liftedBy],
		references: [picUsers.id]
	})
}));

export const labHolidaysRelations = relations(labHolidays, ({ one }) => ({
	creator: one(picUsers, {
		fields: [labHolidays.createdBy],
		references: [picUsers.id]
	})
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
	loanRequest: one(loanRequests, {
		fields: [auditLogs.requestId],
		references: [loanRequests.id]
	}),
	actorPic: one(picUsers, {
		fields: [auditLogs.actorPicId],
		references: [picUsers.id]
	})
}));

export const notificationLogsRelations = relations(notificationLogs, ({ one }) => ({
	loanRequest: one(loanRequests, {
		fields: [notificationLogs.requestId],
		references: [loanRequests.id]
	})
}));

// ============================================================================
// Inferred TypeScript Types
// ============================================================================

export type PicRole = (typeof picRoleEnum.enumValues)[number];
export type EquipmentCategory = (typeof equipmentCategoryEnum.enumValues)[number];
export type EquipmentCondition = (typeof equipmentConditionEnum.enumValues)[number];
export type BorrowerRole = (typeof borrowerRoleEnum.enumValues)[number];
export type LoanStatus = (typeof loanStatusEnum.enumValues)[number];
export type HandoverType = (typeof handoverTypeEnum.enumValues)[number];
export type InspectionCondition = (typeof inspectionConditionEnum.enumValues)[number];
export type MagicLinkPurpose = (typeof magicLinkPurposeEnum.enumValues)[number];
export type AuditActorType = (typeof auditActorTypeEnum.enumValues)[number];
export type AuditEventType = (typeof auditEventTypeEnum.enumValues)[number];
export type NotificationType = (typeof notificationTypeEnum.enumValues)[number];

export type PicUser = typeof picUsers.$inferSelect;
export type NewPicUser = typeof picUsers.$inferInsert;

export type PicSession = typeof picSessions.$inferSelect;
export type NewPicSession = typeof picSessions.$inferInsert;

export type Equipment = typeof equipment.$inferSelect;
export type NewEquipment = typeof equipment.$inferInsert;

export type LoanRequest = typeof loanRequests.$inferSelect;
export type NewLoanRequest = typeof loanRequests.$inferInsert;

export type MagicLink = typeof magicLinks.$inferSelect;
export type NewMagicLink = typeof magicLinks.$inferInsert;

export type HandoverInspection = typeof handoverInspections.$inferSelect;
export type NewHandoverInspection = typeof handoverInspections.$inferInsert;

export type BorrowerPenalty = typeof borrowerPenalties.$inferSelect;
export type NewBorrowerPenalty = typeof borrowerPenalties.$inferInsert;

export type LabHoliday = typeof labHolidays.$inferSelect;
export type NewLabHoliday = typeof labHolidays.$inferInsert;

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;

export type NotificationLog = typeof notificationLogs.$inferSelect;
export type NewNotificationLog = typeof notificationLogs.$inferInsert;
