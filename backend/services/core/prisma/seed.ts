import { SEED_IDS } from '@nit-help/microservice-common';
import {
  PrismaClient,
  TicketHistoryAction,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '../node_modules/.prisma/core-client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding Core schema (user replicas, departments, services, specialists, tickets)...');

  const userReplicas = [
    {
      id: SEED_IDS.USERS.ADMIN,
      nationalId: '0010000001',
      email: 'admin@nit.ac.ir',
      fullName: 'مهندس محمد علوی (مدیر ارشد سامانه)',
      role: UserRole.ADMIN,
      departmentId: null,
    },
    {
      id: SEED_IDS.USERS.IT_MANAGER,
      nationalId: '0010000002',
      email: 'it.manager@nit.ac.ir',
      fullName: 'دکتر رضا حسینی (مدیر فناوری اطلاعات)',
      role: UserRole.MANAGER,
      departmentId: SEED_IDS.DEPARTMENTS.IT,
    },
    {
      id: SEED_IDS.USERS.EDU_MANAGER,
      nationalId: '0010000003',
      email: 'edu.manager@nit.ac.ir',
      fullName: 'دکتر مریم صادقی (مدیر امور آموزشی)',
      role: UserRole.MANAGER,
      departmentId: SEED_IDS.DEPARTMENTS.EDU,
    },
    {
      id: SEED_IDS.USERS.FAC_MANAGER,
      nationalId: '0010000004',
      email: 'facilities.manager@nit.ac.ir',
      fullName: 'مهندس علی کاظمی (مدیر تأسیسات)',
      role: UserRole.MANAGER,
      departmentId: SEED_IDS.DEPARTMENTS.FAC,
    },
    {
      id: SEED_IDS.USERS.IT_SPECIALIST,
      nationalId: '0010000005',
      email: 'it.specialist@nit.ac.ir',
      fullName: 'مهندس امیر قاسمی (کارشناس شبکه و سامانه‌ها)',
      role: UserRole.SPECIALIST,
      departmentId: SEED_IDS.DEPARTMENTS.IT,
    },
    {
      id: SEED_IDS.USERS.EDU_SPECIALIST,
      nationalId: '0010000006',
      email: 'edu.specialist@nit.ac.ir',
      fullName: 'سرکار خانم ناصری (کارشناس فارغ‌التحصیلان)',
      role: UserRole.SPECIALIST,
      departmentId: SEED_IDS.DEPARTMENTS.EDU,
    },
    {
      id: SEED_IDS.USERS.FAC_SPECIALIST,
      nationalId: '0010000007',
      email: 'fac.specialist@nit.ac.ir',
      fullName: 'آقای احمد مرادی (کارشناس تأسیسات و نگهداری)',
      role: UserRole.SPECIALIST,
      departmentId: SEED_IDS.DEPARTMENTS.FAC,
    },
    {
      id: SEED_IDS.USERS.STUDENT,
      nationalId: '0010000008',
      email: null,
      fullName: 'علی اکبری (دانشجوی مهندسی کامپیوتر)',
      role: UserRole.STUDENT,
      departmentId: null,
    },
    {
      id: SEED_IDS.USERS.FACULTY,
      nationalId: '0010000009',
      email: 'faculty@nit.ac.ir',
      fullName: 'دکتر بهنام مرادی (عضو هیئت علمی دانشکده برق)',
      role: UserRole.FACULTY,
      departmentId: null,
    },
    {
      id: '7c7b1b8e-6a9c-4f2b-9a11-000000000010',
      nationalId: '0010000010',
      email: 'welfare.specialist@nit.ac.ir',
      fullName: 'خانم زهرا کریمی (کارشناس امور دانشجویی و تغذیه)',
      role: UserRole.SPECIALIST,
      departmentId: '7c7b1b8e-6a9c-4f2b-9a11-000000000011',
    },
  ];

  const itDept = await prisma.department.upsert({
    where: { code: 'IT' },
    update: {
      name: 'مرکز فناوری اطلاعات و ارتباطات',
    },
    create: {
      id: SEED_IDS.DEPARTMENTS.IT,
      name: 'مرکز فناوری اطلاعات و ارتباطات',
      code: 'IT',
      description: 'پشتیبانی شبکه، سامانه‌های جامع دانشگاهی، اکانت‌های کاربری و سرورها',
      isActive: true,
    },
  });

  const eduDept = await prisma.department.upsert({
    where: { code: 'EDU' },
    update: {
      name: 'معاونت آموزشی و تحصیلات تکمیلی',
    },
    create: {
      id: SEED_IDS.DEPARTMENTS.EDU,
      name: 'معاونت آموزشی و تحصیلات تکمیلی',
      code: 'EDU',
      description: 'امور ثبت‌نام، فارغ‌التحصیلی، نظام وظیفه، انتخاب واحد و گواهی‌های آموزشی',
      isActive: true,
    },
  });

  const facDept = await prisma.department.upsert({
    where: { code: 'FAC' },
    update: {
      name: 'اداره پشتیبانی، فنی و تأسیسات',
    },
    create: {
      id: SEED_IDS.DEPARTMENTS.FAC,
      name: 'اداره پشتیبانی، فنی و تأسیسات',
      code: 'FAC',
      description: 'تعمیرات ابنیه و تجهیزات، روشنایی، سرمایش و گرمایش، و خدمات عمومی',
      isActive: true,
    },
  });

  const welfareDept = await prisma.department.upsert({
    where: { code: 'STU' },
    update: { name: 'معاونت دانشجویی و اداره امور رفاه' },
    create: {
      id: '7c7b1b8e-6a9c-4f2b-9a11-000000000011',
      name: 'معاونت دانشجویی و اداره امور رفاه',
      code: 'STU',
      description: 'امور تغذیه، خوابگاه، وام‌ها و تسهیلات دانشجویی و خدمات رفاهی',
      isActive: true,
    },
  });

  for (const u of userReplicas) {
    await prisma.userReplica.upsert({
      where: { id: u.id },
      update: { ...u, isActive: true },
      create: { ...u, isActive: true },
    });
  }

  const itCategory = await prisma.serviceCategory.upsert({
    where: { id: SEED_IDS.CATEGORIES.IT },
    update: {},
    create: {
      id: SEED_IDS.CATEGORIES.IT,
      name: 'خدمات فناوری اطلاعات و سامانه‌ها',
      description: 'امور مربوط به اینترنت، پست الکترونیک، سامانه‌های آموزشی و دسترسی‌های شبکه',
      icon: 'Network',
      displayOrder: 1,
      isActive: true,
    },
  });

  const eduCategory = await prisma.serviceCategory.upsert({
    where: { id: SEED_IDS.CATEGORIES.EDU },
    update: {},
    create: {
      id: SEED_IDS.CATEGORIES.EDU,
      name: 'خدمات آموزشی و تحصیلات تکمیلی',
      description: 'امور ثبت‌نام، انتخاب واحد، گواهی اشتغال به تحصیل، تسویه‌حساب و دانشنامه',
      icon: 'GraduationCap',
      displayOrder: 2,
      isActive: true,
    },
  });

  const facCategory = await prisma.serviceCategory.upsert({
    where: { id: SEED_IDS.CATEGORIES.FAC },
    update: {},
    create: {
      id: SEED_IDS.CATEGORIES.FAC,
      name: 'امور فنی، رفاهی و پشتیبانی دانشگاه',
      description: 'تعمیرات فضاها، خدمات رفاهی دانشجویی و اساتید، و تأسیسات دانشگاهی',
      icon: 'Wrench',
      displayOrder: 3,
      isActive: true,
    },
  });

  const studentCategory = await prisma.serviceCategory.upsert({
    where: { id: '7c7b1b8e-6a9c-4f2b-9a11-000000000012' },
    update: {},
    create: {
      id: '7c7b1b8e-6a9c-4f2b-9a11-000000000012',
      name: 'امور دانشجویی، تغذیه و رفاه',
      description: 'سامانه تغذیه، رزرو غذا، خوابگاه، تسهیلات و خدمات رفاهی دانشجویان',
      icon: 'Utensils',
      displayOrder: 4,
      isActive: true,
    },
  });

  const internetService = await prisma.service.upsert({
    where: { id: SEED_IDS.SERVICES.INTERNET },
    update: {},
    create: {
      id: SEED_IDS.SERVICES.INTERNET,
      name: 'اتصال اینترنت، وای‌فای و VPN دانشگاه',
      description: 'رفع مشکلات اتصال، افزایش ترافیک، بازیابی رمز عبور هات‌اسپات و تنظیم کانکشن دانشگاه',
      categoryId: itCategory.id,
      departmentId: itDept.id,
      defaultPriority: TicketPriority.NORMAL,
      targetResolutionHours: 24,
      isActive: true,
    },
  });

  const portalService = await prisma.service.upsert({
    where: { id: SEED_IDS.SERVICES.PORTAL },
    update: {},
    create: {
      id: SEED_IDS.SERVICES.PORTAL,
      name: 'پشتیبانی سامانه آموزش و پرتال دانشجویی',
      description: 'گزارش خطای ثبت‌نام، مشکلات ورود به سامانه، خطای نمایش نمرات و انتخاب واحد',
      categoryId: itCategory.id,
      departmentId: itDept.id,
      defaultPriority: TicketPriority.HIGH,
      targetResolutionHours: 12,
      isActive: true,
    },
  });

  const certService = await prisma.service.upsert({
    where: { id: SEED_IDS.SERVICES.CERT },
    update: {},
    create: {
      id: SEED_IDS.SERVICES.CERT,
      name: 'صدور گواهی اشتغال به تحصیل و معرفی‌نامه',
      description: 'صدور گواهی برای نظام وظیفه، بیمه، ادارات دولتی و سفارتخانه‌ها',
      categoryId: eduCategory.id,
      departmentId: eduDept.id,
      defaultPriority: TicketPriority.NORMAL,
      targetResolutionHours: 48,
      isActive: true,
    },
  });

  const repairService = await prisma.service.upsert({
    where: { id: SEED_IDS.SERVICES.REPAIR },
    update: {},
    create: {
      id: SEED_IDS.SERVICES.REPAIR,
      name: 'تعمیرات تأسیسات، روشنایی و تهویه کلاس‌ها',
      description: 'ثبت خرابی پروژکتور، سیستم‌های سرمایش/گرمایش، برق و روشنایی دانشکده‌ها و آزمایشگاه‌ها',
      categoryId: facCategory.id,
      departmentId: facDept.id,
      defaultPriority: TicketPriority.LOW,
      targetResolutionHours: 72,
      isActive: true,
    },
  });

  // Additional services reflect common workflows in Iranian universities.
  // Stable UUIDs make this block safe to run repeatedly.
  const additionalServices = [
    // IT and university systems
    { id: '8a000001-0000-4000-8000-000000000001', name: 'ایجاد، فعال‌سازی و بازیابی حساب کاربری دانشگاه', description: 'درخواست فعال‌سازی حساب دانشجویی، بازیابی رمز عبور و رفع مشکل ورود به سامانه‌های دانشگاه', categoryId: itCategory.id, departmentId: itDept.id, priority: TicketPriority.NORMAL, hours: 24, specialistId: SEED_IDS.USERS.IT_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000002', name: 'پشتیبانی سامانه آموزش مجازی و کلاس‌های آنلاین', description: 'مشکل ورود به کلاس مجازی، قطعی صدا و تصویر، بارگذاری تکلیف و دسترسی به محتوای دروس', categoryId: itCategory.id, departmentId: itDept.id, priority: TicketPriority.HIGH, hours: 12, specialistId: SEED_IDS.USERS.IT_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000003', name: 'پشتیبانی پست الکترونیکی دانشگاهی', description: 'ایجاد یا بازیابی ایمیل دانشگاهی، مشکل ارسال و دریافت پیام و تنظیمات ایمیل', categoryId: itCategory.id, departmentId: itDept.id, priority: TicketPriority.NORMAL, hours: 24, specialistId: SEED_IDS.USERS.IT_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000004', name: 'مشکل کارت دانشجویی هوشمند و دسترسی‌های آن', description: 'خرابی یا مفقودی کارت، خطای اطلاعات چاپ‌شده و مشکل استفاده از کارت برای تردد یا خدمات دانشگاه', categoryId: itCategory.id, departmentId: itDept.id, priority: TicketPriority.NORMAL, hours: 48, specialistId: SEED_IDS.USERS.IT_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000005', name: 'پشتیبانی سامانه کتابخانه و دسترسی به منابع دیجیتال', description: 'مشکل ورود به سامانه کتابخانه، تمدید یا رزرو کتاب، دسترسی به پایگاه‌های علمی و منابع الکترونیکی', categoryId: itCategory.id, departmentId: itDept.id, priority: TicketPriority.NORMAL, hours: 48, specialistId: SEED_IDS.USERS.IT_SPECIALIST },

    // Education and academic administration
    { id: '8a000001-0000-4000-8000-000000000006', name: 'مشکلات انتخاب واحد و حذف و اضافه', description: 'خطای اخذ درس، تداخل زمانی، رعایت نشدن پیش‌نیاز یا هم‌نیاز و محدودیت سقف واحد', categoryId: eduCategory.id, departmentId: eduDept.id, priority: TicketPriority.HIGH, hours: 24, specialistId: SEED_IDS.USERS.EDU_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000007', name: 'اعتراض به نمره و پیگیری ثبت نمرات', description: 'ثبت نشدن نمره در سامانه، مغایرت نمره اعلام‌شده با کارنامه و پیگیری درخواست بازبینی نمره', categoryId: eduCategory.id, departmentId: eduDept.id, priority: TicketPriority.NORMAL, hours: 72, specialistId: SEED_IDS.USERS.EDU_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000008', name: 'درخواست اصلاح مشخصات هویتی و آموزشی', description: 'اصلاح نام و نام خانوادگی، شماره شناسنامه، کد ملی یا سایر اطلاعات ثبت‌شده در پرونده آموزشی', categoryId: eduCategory.id, departmentId: eduDept.id, priority: TicketPriority.NORMAL, hours: 72, specialistId: SEED_IDS.USERS.EDU_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000009', name: 'درخواست مرخصی تحصیلی، انصراف یا بازگشت به تحصیل', description: 'ثبت و پیگیری درخواست مرخصی، انصراف از تحصیل، بازگشت به تحصیل و تغییر وضعیت آموزشی', categoryId: eduCategory.id, departmentId: eduDept.id, priority: TicketPriority.NORMAL, hours: 72, specialistId: SEED_IDS.USERS.EDU_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000010', name: 'امور فارغ‌التحصیلی، تسویه‌حساب و دریافت دانشنامه', description: 'پیگیری مراحل تسویه با آموزش، کتابخانه، خوابگاه و امور مالی و درخواست گواهی موقت یا دانشنامه', categoryId: eduCategory.id, departmentId: eduDept.id, priority: TicketPriority.NORMAL, hours: 120, specialistId: SEED_IDS.USERS.EDU_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000011', name: 'درخواست مهمانی، انتقالی و تغییر رشته', description: 'راهنمایی و پیگیری درخواست مهمانی، انتقال به دانشگاه دیگر یا تغییر رشته در چارچوب مقررات آموزشی', categoryId: eduCategory.id, departmentId: eduDept.id, priority: TicketPriority.NORMAL, hours: 120, specialistId: SEED_IDS.USERS.EDU_SPECIALIST },

    // Student affairs, food, dormitory and welfare
    { id: '8a000001-0000-4000-8000-000000000012', name: 'اصلاح یا بارگذاری مجدد تصویر چهره در سامانه تغذیه', description: 'درخواست ثبت یا اصلاح عکس پرسنلی دانشجو به دلیل ناخوانا، قدیمی، اشتباه یا خراب بودن تصویر مورد استفاده برای احراز هویت چهره‌ای در سلف', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.HIGH, hours: 24, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000013', name: 'عدم شناسایی چهره هنگام دریافت غذا در سلف', description: 'گزارش خطای تشخیص چهره، شناسایی نشدن دانشجو توسط دوربین یا گیت و نیاز به بررسی اطلاعات بیومتریک ثبت‌شده', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.HIGH, hours: 12, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000014', name: 'ثبت نشدن دریافت غذا در سامانه تغذیه', description: 'چهره دانشجو شناسایی شده یا غذا تحویل گرفته شده اما وضعیت دریافت در سامانه ثبت نشده است', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.HIGH, hours: 24, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000015', name: 'مشکل رزرو، لغو یا تغییر وعده غذایی', description: 'رزرو نشدن غذا، نمایش ندادن وعده‌ها، بسته بودن غیرمنتظره ظرفیت یا ثبت نشدن لغو رزرو در مهلت مقرر', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.NORMAL, hours: 24, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000016', name: 'مغایرت اعتبار یا هزینه غذای دانشجو', description: 'کسر اعتبار بدون دریافت غذا، محاسبه اشتباه هزینه، مغایرت مانده حساب یا ثبت تراکنش ناموفق', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.HIGH, hours: 24, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000017', name: 'شارژ حساب و پرداخت الکترونیکی تغذیه', description: 'ناموفق بودن پرداخت آنلاین، شارژ نشدن کیف پول تغذیه یا مشکل اتصال درگاه پرداخت به حساب دانشجو', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.NORMAL, hours: 24, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000018', name: 'اصلاح اطلاعات دانشجو در سامانه تغذیه', description: 'عدم تطابق شماره دانشجویی، وضعیت تحصیلی، مقطع یا اطلاعات فردی با اطلاعات سامانه رزرو غذا', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.NORMAL, hours: 48, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000019', name: 'ثبت درخواست غذای دانشجوی مهمان یا رژیم خاص', description: 'درخواست هماهنگی برای استفاده از سلف دیگر، غذای مهمان یا بررسی امکان تأمین غذای دارای محدودیت غذایی با تأیید امور رفاه', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.NORMAL, hours: 72, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000020', name: 'درخواست اسکان، جابه‌جایی یا تمدید خوابگاه', description: 'درخواست خوابگاه، تمدید سنوات سکونت، تغییر اتاق یا جابه‌جایی بین بلوک‌ها و پیگیری وضعیت اسکان', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.NORMAL, hours: 72, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },
    { id: '8a000001-0000-4000-8000-000000000021', name: 'خرابی و مشکلات امکانات خوابگاه', description: 'گزارش خرابی تخت، کمد، سرویس بهداشتی، دوش، لباسشویی، آب گرم یا سایر امکانات داخل خوابگاه', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.NORMAL, hours: 48, specialistId: SEED_IDS.USERS.FAC_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000022', name: 'درخواست وام و تسهیلات دانشجویی', description: 'راهنمایی و پیگیری وام‌های دانشجویی، وام تحصیلی، ضروری، ودیعه مسکن و مشکلات ثبت درخواست در سامانه صندوق رفاه', categoryId: studentCategory.id, departmentId: welfareDept.id, priority: TicketPriority.NORMAL, hours: 120, specialistId: '7c7b1b8e-6a9c-4f2b-9a11-000000000010' },

    // Campus facilities
    { id: '8a000001-0000-4000-8000-000000000023', name: 'درخواست نظافت و خدمات عمومی فضاهای دانشگاه', description: 'گزارش نظافت نامناسب کلاس، راهرو، سرویس بهداشتی، سالن مطالعه یا محوطه دانشگاه', categoryId: facCategory.id, departmentId: facDept.id, priority: TicketPriority.LOW, hours: 48, specialistId: SEED_IDS.USERS.FAC_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000024', name: 'خرابی تجهیزات کلاس و آزمایشگاه', description: 'گزارش خرابی میز و صندلی، پریز برق، تجهیزات آزمایشگاهی، تخته هوشمند و تجهیزات کمک‌آموزشی', categoryId: facCategory.id, departmentId: facDept.id, priority: TicketPriority.NORMAL, hours: 48, specialistId: SEED_IDS.USERS.FAC_SPECIALIST },
    { id: '8a000001-0000-4000-8000-000000000025', name: 'گزارش مشکلات ایمنی و حوادث محیط دانشگاه', description: 'گزارش خطرات ایمنی، نشتی آب، سیم‌کشی آسیب‌دیده، موانع تردد و موارد نیازمند رسیدگی فوری', categoryId: facCategory.id, departmentId: facDept.id, priority: TicketPriority.HIGH, hours: 12, specialistId: SEED_IDS.USERS.FAC_SPECIALIST },
  ];

  for (const service of additionalServices) {
    await prisma.service.upsert({
      where: { id: service.id },
      update: {
        name: service.name,
        description: service.description,
        categoryId: service.categoryId,
        departmentId: service.departmentId,
        defaultPriority: service.priority,
        targetResolutionHours: service.hours,
        isActive: true,
      },
      create: {
        id: service.id,
        name: service.name,
        description: service.description,
        categoryId: service.categoryId,
        departmentId: service.departmentId,
        defaultPriority: service.priority,
        targetResolutionHours: service.hours,
        isActive: true,
      },
    });
  }

  // Service responsibilities (active services require at least one active specialist)
  const serviceSpecialists = [
    { serviceId: internetService.id, userId: SEED_IDS.USERS.IT_SPECIALIST },
    { serviceId: portalService.id, userId: SEED_IDS.USERS.IT_SPECIALIST },
    { serviceId: certService.id, userId: SEED_IDS.USERS.EDU_SPECIALIST },
    { serviceId: repairService.id, userId: SEED_IDS.USERS.FAC_SPECIALIST },
    ...additionalServices.map((service) => ({
      serviceId: service.id,
      userId: service.specialistId,
    })),
  ];

  for (const ss of serviceSpecialists) {
    await prisma.serviceSpecialist.upsert({
      where: {
        serviceId_userId: {
          serviceId: ss.serviceId,
          userId: ss.userId,
        },
      },
      update: { isActive: true },
      create: {
        serviceId: ss.serviceId,
        userId: ss.userId,
        isActive: true,
      },
    });
  }

  const t1 = await prisma.ticket.upsert({
    where: { ticketNumber: 'NIT-20261107-1001' },
    update: {},
    create: {
      id: SEED_IDS.TICKETS.T1,
      ticketNumber: 'NIT-20261107-1001',
      subject: 'عدم اتصال به اینترنت پرسرعت در خوابگاه شهید بهشتی',
      description:
        'با سلام، از دیروز اتصال وای‌فای خوابگاه بلوک ۳ به طور مکرر قطع می‌شود و امکان اتصال به منابع کتابخانه دانشگاه وجود ندارد. لطفا بررسی فرمایید.',
      requesterId: SEED_IDS.USERS.STUDENT,
      serviceId: internetService.id,
      assignedToId: SEED_IDS.USERS.IT_SPECIALIST,
      status: TicketStatus.IN_PROGRESS,
      priority: TicketPriority.HIGH,
    },
  });

  const existingT1Messages = await prisma.ticketMessage.count({ where: { ticketId: t1.id } });
  if (existingT1Messages === 0) {
    await prisma.ticketMessage.createMany({
      data: [
        {
          ticketId: t1.id,
          authorId: SEED_IDS.USERS.STUDENT,
          content:
            'با سلام، از دیروز اتصال وای‌فای خوابگاه بلوک ۳ به طور مکرر قطع می‌شود و امکان اتصال به منابع کتابخانه دانشگاه وجود ندارد. لطفا بررسی فرمایید.',
          isInternal: false,
        },
        {
          ticketId: t1.id,
          authorId: SEED_IDS.USERS.IT_SPECIALIST,
          content:
            'سلام و احترام؛ روتر اکسس پوینت طبقه دوم خوابگاه ریستارت شد. لطفا MAC آدرس کارت شبکه لپ‌تاپ خود را جهت اختصاص IP استاتیک ارسال کنید.',
          isInternal: false,
        },
        {
          ticketId: t1.id,
          authorId: SEED_IDS.USERS.IT_SPECIALIST,
          content:
            'یادداشت داخلی کارشناس: سوئیچ سیسکو طبقه ۲ دارای نوسان پورت است. به آقای مهندس مرادی برای بررسی کابل‌کشی اطلاع داده شود.',
          isInternal: true,
        },
      ],
    });
  }

  const existingT1History = await prisma.ticketHistory.count({ where: { ticketId: t1.id } });
  if (existingT1History === 0) {
    await prisma.ticketHistory.createMany({
      data: [
        {
          ticketId: t1.id,
          actorId: SEED_IDS.USERS.STUDENT,
          action: TicketHistoryAction.CREATED,
          newValue: {
            status: TicketStatus.NEW,
            serviceId: internetService.id,
            departmentId: itDept.id,
          },
          note: 'تیکت توسط دانشجو ایجاد شد',
        },
        {
          ticketId: t1.id,
          actorId: SEED_IDS.USERS.IT_SPECIALIST,
          action: TicketHistoryAction.ASSIGNED,
          oldValue: { status: TicketStatus.NEW, assignedToId: null },
          newValue: { status: TicketStatus.ASSIGNED, assignedToId: SEED_IDS.USERS.IT_SPECIALIST },
          note: 'تیکت توسط کارشناس شبکه پذیرفته شد',
        },
        {
          ticketId: t1.id,
          actorId: SEED_IDS.USERS.IT_SPECIALIST,
          action: TicketHistoryAction.STATUS_CHANGED,
          oldValue: { status: TicketStatus.ASSIGNED },
          newValue: { status: TicketStatus.IN_PROGRESS },
          note: 'تغییر وضعیت به در حال بررسی',
        },
      ],
    });
  }

  const t2 = await prisma.ticket.upsert({
    where: { ticketNumber: 'NIT-20261107-1002' },
    update: {},
    create: {
      id: SEED_IDS.TICKETS.T2,
      ticketNumber: 'NIT-20261107-1002',
      subject: 'درخواست صدور گواهی اشتغال به تحصیل جهت ارائه به نظام وظیفه',
      description:
        'احتراما اینجانب نیازمند گواهی اشتغال به تحصیل رسمی با ذکر تعداد واحدهای گذرانده شده جهت تمدید معافیت تحصیلی هستم.',
      requesterId: SEED_IDS.USERS.STUDENT,
      serviceId: certService.id,
      assignedToId: SEED_IDS.USERS.EDU_SPECIALIST,
      status: TicketStatus.RESOLVED,
      priority: TicketPriority.NORMAL,
      resolvedAt: new Date(),
    },
  });

  await prisma.ticketFeedback.upsert({
    where: { ticketId: t2.id },
    update: {},
    create: {
      ticketId: t2.id,
      requesterId: SEED_IDS.USERS.STUDENT,
      rating: 5,
      comment: 'بسیار سریع و با دقت بالا گواهی صادر و ارسال گردید. با تشکر از اداره آموزش.',
    },
  });

  await prisma.ticket.upsert({
    where: { ticketNumber: 'NIT-20261107-1003' },
    update: {},
    create: {
      id: SEED_IDS.TICKETS.T3,
      ticketNumber: 'NIT-20261107-1003',
      subject: 'نقص فنی ویدئو پروژکتور کلاس ۱۰۲ دانشکده برق',
      description:
        'تصویر ویدئو پروژکتور کلاس ۱۰۲ چشمک می‌زند و پس از چند دقیقه خاموش می‌شود. لطفا پیش از شروع کلاس‌های فردا بررسی فرمایید.',
      requesterId: SEED_IDS.USERS.FACULTY,
      serviceId: repairService.id,
      assignedToId: null,
      status: TicketStatus.NEW,
      priority: TicketPriority.NORMAL,
    },
  });

  console.log('✅ Core schema seeded successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Error seeding Core schema:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
