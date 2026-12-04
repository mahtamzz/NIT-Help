import { SEED_IDS } from '@nit-help/microservice-common';
import * as bcrypt from 'bcrypt';
import { PrismaClient, UserRole } from '../node_modules/.prisma/iam-client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding IAM schema (users & department replicas)...');

  const saltRounds = 10;
  const adminPasswordHash = await bcrypt.hash('Admin@123456', saltRounds);
  const managerPasswordHash = await bcrypt.hash('Manager@123456', saltRounds);
  const specialistPasswordHash = await bcrypt.hash('Specialist@123456', saltRounds);
  const studentPasswordHash = await bcrypt.hash('Student@123456', saltRounds);
  const facultyPasswordHash = await bcrypt.hash('Faculty@123456', saltRounds);

  const deptReplicas = [
    {
      id: SEED_IDS.DEPARTMENTS.IT,
      name: 'مرکز فناوری اطلاعات و ارتباطات',
      code: 'IT',
    },
    {
      id: SEED_IDS.DEPARTMENTS.EDU,
      name: 'معاونت آموزشی و تحصیلات تکمیلی',
      code: 'EDU',
    },
    {
      id: SEED_IDS.DEPARTMENTS.FAC,
      name: 'اداره پشتیبانی، فنی و تأسیسات',
      code: 'FAC',
    },
  ];

  for (const dept of deptReplicas) {
    await prisma.departmentReplica.upsert({
      where: { id: dept.id },
      update: { name: dept.name, code: dept.code, isActive: true },
      create: { id: dept.id, name: dept.name, code: dept.code, isActive: true },
    });
  }

  const users = [
    {
      id: SEED_IDS.USERS.ADMIN,
      nationalId: '0010000001',
      email: 'admin@nit.ac.ir',
      username: 'admin',
      fullName: 'مهندس محمد علوی (مدیر ارشد سامانه)',
      passwordHash: adminPasswordHash,
      role: UserRole.ADMIN,
      departmentId: null,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.IT_MANAGER,
      nationalId: '0010000002',
      email: 'it.manager@nit.ac.ir',
      username: 'it_manager',
      fullName: 'دکتر رضا حسینی (مدیر فناوری اطلاعات)',
      passwordHash: managerPasswordHash,
      role: UserRole.MANAGER,
      departmentId: SEED_IDS.DEPARTMENTS.IT,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.EDU_MANAGER,
      nationalId: '0010000003',
      email: 'edu.manager@nit.ac.ir',
      username: 'edu_manager',
      fullName: 'دکتر مریم صادقی (مدیر امور آموزشی)',
      passwordHash: managerPasswordHash,
      role: UserRole.MANAGER,
      departmentId: SEED_IDS.DEPARTMENTS.EDU,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.FAC_MANAGER,
      nationalId: '0010000004',
      email: 'facilities.manager@nit.ac.ir',
      username: 'fac_manager',
      fullName: 'مهندس علی کاظمی (مدیر تأسیسات)',
      passwordHash: managerPasswordHash,
      role: UserRole.MANAGER,
      departmentId: SEED_IDS.DEPARTMENTS.FAC,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.IT_SPECIALIST,
      nationalId: '0010000005',
      email: 'it.specialist@nit.ac.ir',
      username: 'it_spec',
      fullName: 'مهندس امیر قاسمی (کارشناس شبکه و سامانه‌ها)',
      passwordHash: specialistPasswordHash,
      role: UserRole.SPECIALIST,
      departmentId: SEED_IDS.DEPARTMENTS.IT,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.EDU_SPECIALIST,
      nationalId: '0010000006',
      email: 'edu.specialist@nit.ac.ir',
      username: 'edu_spec',
      fullName: 'سرکار خانم ناصری (کارشناس فارغ‌التحصیلان)',
      passwordHash: specialistPasswordHash,
      role: UserRole.SPECIALIST,
      departmentId: SEED_IDS.DEPARTMENTS.EDU,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.FAC_SPECIALIST,
      nationalId: '0010000007',
      email: 'fac.specialist@nit.ac.ir',
      username: 'fac_spec',
      fullName: 'آقای احمد مرادی (کارشناس تأسیسات و نگهداری)',
      passwordHash: specialistPasswordHash,
      role: UserRole.SPECIALIST,
      departmentId: SEED_IDS.DEPARTMENTS.FAC,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.STUDENT,
      nationalId: '0010000008',
      email: null,
      username: 'student',
      fullName: 'علی اکبری (دانشجوی مهندسی کامپیوتر)',
      passwordHash: studentPasswordHash,
      role: UserRole.STUDENT,
      departmentId: null,
      emailPromptDismissed: false,
    },
    {
      id: SEED_IDS.USERS.FACULTY,
      nationalId: '0010000009',
      email: 'faculty@nit.ac.ir',
      username: 'faculty',
      fullName: 'دکتر بهنام مرادی (عضو هیئت علمی دانشکده برق)',
      passwordHash: facultyPasswordHash,
      role: UserRole.FACULTY,
      departmentId: null,
      emailPromptDismissed: false,
    },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: {
        nationalId: u.nationalId,
        email: u.email,
        username: u.username,
        passwordHash: u.passwordHash,
        fullName: u.fullName,
        role: u.role,
        departmentId: u.departmentId,
        emailPromptDismissed: u.emailPromptDismissed,
        isActive: true,
      },
      create: {
        id: u.id,
        nationalId: u.nationalId,
        email: u.email,
        username: u.username,
        fullName: u.fullName,
        passwordHash: u.passwordHash,
        role: u.role,
        departmentId: u.departmentId,
        emailPromptDismissed: u.emailPromptDismissed,
        isActive: true,
      },
    });
  }

  console.log('✅ IAM schema seeded successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Error seeding IAM schema:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
