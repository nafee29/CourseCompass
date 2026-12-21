-- Courses a student is taking now, from the current semester of their result card.
CREATE TABLE "studying_courses" (
    "id" SERIAL NOT NULL,
    "student_id" INTEGER NOT NULL,
    "course_id" INTEGER NOT NULL,
    "term" TEXT NOT NULL,

    CONSTRAINT "studying_courses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "studying_courses_student_id_course_id_key" ON "studying_courses"("student_id", "course_id");

ALTER TABLE "studying_courses" ADD CONSTRAINT "studying_courses_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "studying_courses" ADD CONSTRAINT "studying_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
