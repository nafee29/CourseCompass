-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('STUDENT', 'ADVISOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "Decision" AS ENUM ('APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "CourseType" AS ENUM ('THEORY', 'LAB', 'THEORY_LAB');

-- CreateEnum
CREATE TYPE "SlotKind" AS ENUM ('LECTURE', 'LAB');

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'STUDENT',
    "reg_no" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_groups" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "required_count" INTEGER,

    CONSTRAINT "course_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courses" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "credit_hours" INTEGER NOT NULL,
    "type" "CourseType" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "group_id" INTEGER NOT NULL,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prerequisites" (
    "id" SERIAL NOT NULL,
    "course_id" INTEGER NOT NULL,
    "prereq_course_id" INTEGER NOT NULL,
    "group_no" INTEGER NOT NULL,
    "min_grade" TEXT NOT NULL DEFAULT 'D',
    "concurrent" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "prerequisites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "terms" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "registration_open" TIMESTAMP(3) NOT NULL,
    "registration_close" TIMESTAMP(3) NOT NULL,
    "min_credits" INTEGER NOT NULL,
    "max_credits" INTEGER NOT NULL,

    CONSTRAINT "terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sections" (
    "id" SERIAL NOT NULL,
    "course_id" INTEGER NOT NULL,
    "term_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "instructor" TEXT NOT NULL,
    "room" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "enrolled_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_slots" (
    "id" SERIAL NOT NULL,
    "section_id" INTEGER NOT NULL,
    "day" INTEGER NOT NULL,
    "start_time" INTEGER NOT NULL,
    "end_time" INTEGER NOT NULL,
    "kind" "SlotKind" NOT NULL DEFAULT 'LECTURE',
    "room" TEXT,

    CONSTRAINT "section_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_conflicts" (
    "section_a_id" INTEGER NOT NULL,
    "section_b_id" INTEGER NOT NULL,

    CONSTRAINT "section_conflicts_pkey" PRIMARY KEY ("section_a_id","section_b_id")
);

-- CreateTable
CREATE TABLE "completed_courses" (
    "id" SERIAL NOT NULL,
    "student_id" INTEGER NOT NULL,
    "course_id" INTEGER NOT NULL,
    "grade" TEXT NOT NULL,
    "term" TEXT NOT NULL,

    CONSTRAINT "completed_courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" SERIAL NOT NULL,
    "student_id" INTEGER NOT NULL,
    "term_id" INTEGER NOT NULL,
    "advisor_id" INTEGER,
    "name" TEXT NOT NULL,
    "status" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "total_credits" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_items" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "section_id" INTEGER NOT NULL,

    CONSTRAINT "plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvals" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "advisor_id" INTEGER NOT NULL,
    "decision" "Decision" NOT NULL,
    "remarks" TEXT NOT NULL DEFAULT '',
    "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_status_history" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "from_status" "PlanStatus",
    "to_status" "PlanStatus" NOT NULL,
    "changed_by" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_reg_no_key" ON "users"("reg_no");

-- CreateIndex
CREATE UNIQUE INDEX "course_groups_name_key" ON "course_groups"("name");

-- CreateIndex
CREATE UNIQUE INDEX "courses_code_key" ON "courses"("code");

-- CreateIndex
CREATE INDEX "prerequisites_prereq_course_id_idx" ON "prerequisites"("prereq_course_id");

-- CreateIndex
CREATE UNIQUE INDEX "prerequisites_course_id_group_no_prereq_course_id_key" ON "prerequisites"("course_id", "group_no", "prereq_course_id");

-- CreateIndex
CREATE UNIQUE INDEX "terms_name_key" ON "terms"("name");

-- CreateIndex
CREATE INDEX "sections_course_id_idx" ON "sections"("course_id");

-- CreateIndex
CREATE INDEX "sections_term_id_idx" ON "sections"("term_id");

-- CreateIndex
CREATE UNIQUE INDEX "sections_course_id_term_id_name_key" ON "sections"("course_id", "term_id", "name");

-- CreateIndex
CREATE INDEX "section_slots_section_id_idx" ON "section_slots"("section_id");

-- CreateIndex
CREATE INDEX "section_conflicts_section_b_id_idx" ON "section_conflicts"("section_b_id");

-- CreateIndex
CREATE INDEX "completed_courses_student_id_idx" ON "completed_courses"("student_id");

-- CreateIndex
CREATE UNIQUE INDEX "completed_courses_student_id_course_id_key" ON "completed_courses"("student_id", "course_id");

-- CreateIndex
CREATE INDEX "plans_status_idx" ON "plans"("status");

-- CreateIndex
CREATE INDEX "plans_student_id_term_id_idx" ON "plans"("student_id", "term_id");

-- CreateIndex
CREATE INDEX "plans_advisor_id_status_idx" ON "plans"("advisor_id", "status");

-- CreateIndex
CREATE INDEX "plan_items_section_id_idx" ON "plan_items"("section_id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_items_plan_id_section_id_key" ON "plan_items"("plan_id", "section_id");

-- CreateIndex
CREATE INDEX "approvals_plan_id_idx" ON "approvals"("plan_id");

-- CreateIndex
CREATE INDEX "plan_status_history_plan_id_idx" ON "plan_status_history"("plan_id");

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "course_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prerequisites" ADD CONSTRAINT "prerequisites_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prerequisites" ADD CONSTRAINT "prerequisites_prereq_course_id_fkey" FOREIGN KEY ("prereq_course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sections" ADD CONSTRAINT "sections_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sections" ADD CONSTRAINT "sections_term_id_fkey" FOREIGN KEY ("term_id") REFERENCES "terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_slots" ADD CONSTRAINT "section_slots_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_conflicts" ADD CONSTRAINT "section_conflicts_section_a_id_fkey" FOREIGN KEY ("section_a_id") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_conflicts" ADD CONSTRAINT "section_conflicts_section_b_id_fkey" FOREIGN KEY ("section_b_id") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "completed_courses" ADD CONSTRAINT "completed_courses_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "completed_courses" ADD CONSTRAINT "completed_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plans" ADD CONSTRAINT "plans_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plans" ADD CONSTRAINT "plans_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plans" ADD CONSTRAINT "plans_term_id_fkey" FOREIGN KEY ("term_id") REFERENCES "terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_status_history" ADD CONSTRAINT "plan_status_history_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_status_history" ADD CONSTRAINT "plan_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written integrity rules
-- ---------------------------------------------------------------------------

-- Last line of defence for FR8: the database itself refuses to over-enrol.
ALTER TABLE "sections" ADD CONSTRAINT "sections_capacity_check"
  CHECK ("capacity" > 0 AND "enrolled_count" >= 0 AND "enrolled_count" <= "capacity");
ALTER TABLE "section_slots" ADD CONSTRAINT "section_slots_time_check"
  CHECK ("day" BETWEEN 1 AND 6 AND "start_time" >= 0 AND "end_time" <= 1440 AND "start_time" < "end_time");
ALTER TABLE "section_conflicts" ADD CONSTRAINT "section_conflicts_order_check"
  CHECK ("section_a_id" < "section_b_id");
ALTER TABLE "terms" ADD CONSTRAINT "terms_limits_check"
  CHECK ("min_credits" >= 0 AND "min_credits" <= "max_credits" AND "registration_open" < "registration_close");
ALTER TABLE "courses" ADD CONSTRAINT "courses_credit_check" CHECK ("credit_hours" BETWEEN 0 AND 6);
ALTER TABLE "prerequisites" ADD CONSTRAINT "prerequisites_not_self_check"
  CHECK ("course_id" <> "prereq_course_id");

-- A student may have only one plan waiting for or holding approval per term.
CREATE UNIQUE INDEX "plans_one_active_per_term" ON "plans" ("student_id", "term_id")
  WHERE "status" IN ('SUBMITTED', 'APPROVED');
