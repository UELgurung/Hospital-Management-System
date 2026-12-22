'use strict';

/**
 * Demo data seeder.
 *
 *   npm run seed          # wipes the HMS collections and reseeds
 *
 * Creates one admin, three doctors, three patients, plus appointments in every
 * state (booked / completed / cancelled) with the medical records, prescriptions
 * and invoices that hang off them — so the UI has something to show on first run.
 */

const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const logger = require('../utils/logger');

const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Department = require('../models/Department');
const Appointment = require('../models/Appointment');
const MedicalRecord = require('../models/MedicalRecord');
const Prescription = require('../models/Prescription');
const Invoice = require('../models/Invoice');
const Medicine = require('../models/Medicine');
const StockBatch = require('../models/StockBatch');
const Dispense = require('../models/Dispense');
const LabTest = require('../models/LabTest');
const LabOrder = require('../models/LabOrder');
const Notification = require('../models/Notification');
const Staff = require('../models/Staff');
const Attendance = require('../models/Attendance');
const notify = require('../services/notification.service');

const { hashPassword } = require('../utils/hashPassword');
const { calculateInvoice } = require('../utils/invoiceCalculator');
const { addDays, combineDateAndTime, toDateKey } = require('../utils/formatDate');

const PASSWORD = env.SEED_PASSWORD;

/** Mon–Fri, 09:00–13:00 and 14:00–17:00 UTC, 30-minute slots. */
const WEEKDAY_SLOTS = [1, 2, 3, 4, 5].flatMap((dayOfWeek) => [
  { dayOfWeek, startTime: '09:00', endTime: '13:00', slotDurationMinutes: 30 },
  { dayOfWeek, startTime: '14:00', endTime: '17:00', slotDurationMinutes: 30 },
]);

/** Tue/Thu/Sat mornings only — gives the SlotPicker a doctor with a different shape. */
const PARTTIME_SLOTS = [2, 4, 6].map((dayOfWeek) => ({
  dayOfWeek, startTime: '10:00', endTime: '14:00', slotDurationMinutes: 20,
}));

/** Next future UTC datetime that lands on `dayOfWeek` at `hhmm`. */
function nextOccurrence(dayOfWeek, hhmm, fromDaysAhead = 1) {
  let cursor = addDays(new Date(), fromDaysAhead);
  for (let i = 0; i < 14; i += 1) {
    if (cursor.getUTCDay() === dayOfWeek) {
      const dt = combineDateAndTime(toDateKey(cursor), hhmm);
      if (dt.getTime() > Date.now()) return dt;
    }
    cursor = addDays(cursor, 1);
  }
  throw new Error(`Could not find an upcoming slot for day ${dayOfWeek} ${hhmm}`);
}

/** A past UTC datetime `daysAgo` days back at `hhmm`. */
function pastOccurrence(daysAgo, hhmm) {
  return combineDateAndTime(toDateKey(addDays(new Date(), -daysAgo)), hhmm);
}

async function wipe() {
  await Promise.all([
    Attendance.deleteMany({}),
    Staff.deleteMany({}),
    Dispense.deleteMany({}),
    StockBatch.deleteMany({}),
    Medicine.deleteMany({}),
    LabOrder.deleteMany({}),
    LabTest.deleteMany({}),
    Notification.deleteMany({}),
    Invoice.deleteMany({}),
    Prescription.deleteMany({}),
    MedicalRecord.deleteMany({}),
    Appointment.deleteMany({}),
    Doctor.deleteMany({}),
    Patient.deleteMany({}),
    Department.deleteMany({}),
    User.deleteMany({}),
  ]);
  logger.info('Cleared existing collections');
}

async function createUser({ name, email, role, phone }) {
  return User.create({ name, email, role, phone, passwordHash: await hashPassword(PASSWORD) });
}

async function seed() {
  await connectDB();
  await wipe();

  // Make sure the partial unique index on (doctorId, dateTime) actually exists.
  await Appointment.syncIndexes();
  await Notification.syncIndexes();

  /* ----------------------------- departments ----------------------------- */
  const [cardiology, neurology, general, orthopaedics] = await Department.create([
    { name: 'Cardiology', description: 'Heart and vascular care', location: 'Block A, Floor 2', consultationFee: 900 },
    { name: 'Neurology', description: 'Brain, spine and nervous system', location: 'Block B, Floor 3', consultationFee: 1100 },
    { name: 'General Medicine', description: 'Primary care and diagnostics', location: 'Block A, Floor 1', consultationFee: 500 },
    { name: 'Orthopaedics', description: 'Bones, joints and sports injuries', location: 'Block C, Floor 1', consultationFee: 800 },
  ]);

  /* -------------------------------- admin -------------------------------- */
  const adminUser = await createUser({
    name: 'Asha Menon', email: 'admin@hospital.test', role: 'admin', phone: '+91 90000 00001',
  });

  /* ------------------------------- doctors ------------------------------- */
  const doctorSeeds = [
    {
      user: { name: 'Dr. Alice Reed', email: 'doctor@hospital.test', role: 'doctor', phone: '+91 90000 00002' },
      profile: {
        specialization: 'Interventional Cardiology',
        departmentId: cardiology._id,
        additionalDepartmentIds: [general._id],
        licenseNumber: 'MCI-CARD-4411',
        experienceYears: 12,
        consultationFee: 900,
        bio: 'Cardiologist focused on preventive care and post-operative follow-up.',
        availableSlots: WEEKDAY_SLOTS,
      },
    },
    {
      user: { name: 'Dr. Ben Ortiz', email: 'doctor.neuro@hospital.test', role: 'doctor', phone: '+91 90000 00003' },
      profile: {
        specialization: 'Neurology',
        departmentId: neurology._id,
        licenseNumber: 'MCI-NEUR-2210',
        experienceYears: 8,
        consultationFee: 1100,
        bio: 'Treats migraine, epilepsy and movement disorders.',
        availableSlots: PARTTIME_SLOTS,
      },
    },
    {
      user: { name: 'Dr. Chen Wu', email: 'doctor.gp@hospital.test', role: 'doctor', phone: '+91 90000 00004' },
      profile: {
        specialization: 'General Physician',
        departmentId: general._id,
        licenseNumber: 'MCI-GEN-8890',
        experienceYears: 5,
        consultationFee: 500,
        bio: 'Everyday primary care, health checks and referrals.',
        availableSlots: WEEKDAY_SLOTS,
      },
    },
  ];

  const doctors = [];
  for (const s of doctorSeeds) {
    const user = await createUser(s.user);
    doctors.push(await Doctor.create({ userId: user._id, ...s.profile }));
  }
  const [drReed, drOrtiz, drWu] = doctors;

  /* ------------------------------- patients ------------------------------ */
  const patientSeeds = [
    {
      user: { name: 'John Doe', email: 'patient@hospital.test', role: 'patient', phone: '+91 90000 00010' },
      profile: {
        dob: new Date('1988-04-17T00:00:00.000Z'),
        gender: 'male',
        bloodGroup: 'O+',
        address: { line1: '12 Rose Lane', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', country: 'India' },
        emergencyContact: { name: 'Priya Doe', relationship: 'spouse', phone: '+91 90000 00011' },
        allergies: ['Penicillin'],
        chronicConditions: ['Hypertension'],
      },
    },
    {
      user: { name: 'Maya Singh', email: 'patient.maya@hospital.test', role: 'patient', phone: '+91 90000 00012' },
      profile: {
        dob: new Date('1996-11-02T00:00:00.000Z'),
        gender: 'female',
        bloodGroup: 'A+',
        address: { line1: '88 Lake View', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'India' },
        allergies: [],
        chronicConditions: ['Migraine'],
      },
    },
    {
      user: { name: 'Omar Haddad', email: 'patient.omar@hospital.test', role: 'patient', phone: '+91 90000 00013' },
      profile: {
        dob: new Date('1971-01-25T00:00:00.000Z'),
        gender: 'male',
        bloodGroup: 'B-',
        address: { line1: '5 Hill Road', city: 'Kochi', state: 'Kerala', postalCode: '682001', country: 'India' },
        chronicConditions: ['Type 2 Diabetes'],
      },
    },
  ];

  const patients = [];
  for (const s of patientSeeds) {
    const user = await createUser(s.user);
    patients.push(await Patient.create({ userId: user._id, ...s.profile }));
  }
  const [john, maya, omar] = patients;

  /* ----------------------------- appointments ---------------------------- */
  // Two completed visits in the past...
  const completedJohn = await Appointment.create({
    patientId: john._id,
    doctorId: drReed._id,
    departmentId: cardiology._id,
    dateTime: pastOccurrence(9, '10:00'),
    durationMinutes: 30,
    status: 'completed',
    reason: 'Chest tightness while climbing stairs',
    completedAt: pastOccurrence(9, '10:30'),
    createdBy: john.userId,
  });

  const completedMaya = await Appointment.create({
    patientId: maya._id,
    doctorId: drOrtiz._id,
    departmentId: neurology._id,
    dateTime: pastOccurrence(4, '10:20'),
    durationMinutes: 20,
    status: 'completed',
    reason: 'Recurring migraine, 3x per week',
    completedAt: pastOccurrence(4, '10:40'),
    createdBy: maya.userId,
  });

  // ...three upcoming bookings...
  const upcoming = await Appointment.create([
    {
      patientId: john._id,
      doctorId: drReed._id,
      departmentId: cardiology._id,
      dateTime: nextOccurrence(3, '09:30'), // Wednesday
      durationMinutes: 30,
      status: 'booked',
      reason: 'Follow-up on ECG results',
      createdBy: john.userId,
    },
    {
      patientId: omar._id,
      doctorId: drWu._id,
      departmentId: general._id,
      dateTime: nextOccurrence(2, '11:00'), // Tuesday
      durationMinutes: 30,
      status: 'booked',
      reason: 'Annual diabetes review',
      createdBy: omar.userId,
    },
    {
      patientId: maya._id,
      doctorId: drReed._id,
      departmentId: cardiology._id,
      dateTime: nextOccurrence(5, '14:00'), // Friday
      durationMinutes: 30,
      status: 'booked',
      reason: 'Palpitations after exercise',
      createdBy: maya.userId,
    },
  ]);

  // ...and one cancellation, so the UI shows every status.
  await Appointment.create({
    patientId: omar._id,
    doctorId: drOrtiz._id,
    departmentId: neurology._id,
    dateTime: pastOccurrence(2, '11:00'),
    durationMinutes: 20,
    status: 'cancelled',
    reason: 'Numbness in left hand',
    cancelledAt: pastOccurrence(3, '09:00'),
    cancelledBy: omar.userId,
    cancellationReason: 'Patient rescheduled',
  });

  /* -------------------- records, prescriptions, invoices ------------------ */
  const johnRecord = await MedicalRecord.create({
    patientId: john._id,
    doctorId: drReed._id,
    appointmentId: completedJohn._id,
    diagnosis: 'Stable angina, well-controlled hypertension',
    symptoms: ['Chest tightness on exertion', 'Shortness of breath'],
    notes: 'ECG unremarkable at rest. Advised stress test in 4 weeks. Continue current antihypertensive.',
    vitals: { temperatureC: 36.8, pulseBpm: 78, systolic: 138, diastolic: 86, weightKg: 82, heightCm: 176 },
    followUpDate: addDays(new Date(), 21),
  });

  const johnRx = await Prescription.create({
    medicalRecordId: johnRecord._id,
    patientId: john._id,
    doctorId: drReed._id,
    medicines: [
      { name: 'Amlodipine', dosage: '5mg', frequency: 'once daily', duration: '30 days', instructions: 'Take in the morning' },
      { name: 'Aspirin', dosage: '75mg', frequency: 'once daily', duration: '30 days', instructions: 'After food' },
    ],
    advice: 'Reduce salt intake. 30 minutes of walking, five days a week.',
  });

  const mayaRecord = await MedicalRecord.create({
    patientId: maya._id,
    doctorId: drOrtiz._id,
    appointmentId: completedMaya._id,
    diagnosis: 'Episodic migraine without aura',
    symptoms: ['Unilateral throbbing headache', 'Photophobia', 'Nausea'],
    notes: 'Trigger diary advised. Start prophylaxis if frequency exceeds 4/month.',
    vitals: { temperatureC: 36.6, pulseBpm: 72, systolic: 118, diastolic: 74 },
  });

  await Prescription.create({
    medicalRecordId: mayaRecord._id,
    patientId: maya._id,
    doctorId: drOrtiz._id,
    medicines: [
      { name: 'Sumatriptan', dosage: '50mg', frequency: 'as needed', duration: '10 doses', instructions: 'At onset of headache, max 2/day' },
    ],
    advice: 'Keep a headache diary; avoid skipped meals and irregular sleep.',
  });

  // Invoice 1 — fully paid
  const johnTotals = calculateInvoice(
    [
      { description: 'Consultation — Cardiology', quantity: 1, unitPrice: 900 },
      { description: 'ECG (12-lead)', quantity: 1, unitPrice: 450 },
    ],
    { taxRate: env.INVOICE_TAX_RATE }
  );
  await Invoice.create({
    invoiceNumber: 'INV-SEED-0001',
    patientId: john._id,
    appointmentId: completedJohn._id,
    ...johnTotals,
    amountPaid: johnTotals.totalAmount,
    status: 'paid',
    payments: [{ amount: johnTotals.totalAmount, method: 'card', reference: 'TXN-88213', paidAt: pastOccurrence(9, '11:00'), recordedBy: adminUser._id }],
    dueDate: addDays(new Date(), 5),
    generatedBy: adminUser._id,
  });

  // Invoice 2 — partially paid, so the patient billing view has a live balance
  const mayaTotals = calculateInvoice(
    [
      { description: 'Consultation — Neurology', quantity: 1, unitPrice: 1100 },
      { description: 'Neurological assessment', quantity: 1, unitPrice: 600 },
    ],
    { taxRate: env.INVOICE_TAX_RATE, discount: 100 }
  );
  const mayaInvoice = await Invoice.create({
    invoiceNumber: 'INV-SEED-0002',
    patientId: maya._id,
    appointmentId: completedMaya._id,
    ...mayaTotals,
    amountPaid: 500,
    status: 'partially_paid',
    payments: [{ amount: 500, method: 'upi', reference: 'UPI-4417', paidAt: pastOccurrence(3, '12:00'), recordedBy: adminUser._id }],
    dueDate: addDays(new Date(), 10),
    generatedBy: adminUser._id,
  });

  /* --------------------------- notifications ---------------------------- */
  await notify.emitAppointment('booked', upcoming[0]);
  await notify.emitAppointment('completed', completedJohn);
  await notify.emitInvoice('generated', mayaInvoice);
  await notify.emitInvoice('payment', mayaInvoice, { amount: 500 });

  /* --------------------------- pharmacy + lab --------------------------- */
  const [amlodipine, aspirin, paracetamol, amoxicillin, insulin] = await Medicine.create([
    { name: 'Amlodipine', genericName: 'Amlodipine besylate', category: 'antihypertensive', strength: '5mg', form: 'tablet', manufacturer: 'Cipla', unitPrice: 4.5, reorderLevel: 20 },
    { name: 'Aspirin', genericName: 'Acetylsalicylic acid', category: 'analgesic', strength: '75mg', form: 'tablet', manufacturer: 'Bayer', unitPrice: 2, reorderLevel: 30 },
    { name: 'Paracetamol', genericName: 'Acetaminophen', category: 'analgesic', strength: '500mg', form: 'tablet', manufacturer: 'GSK', unitPrice: 1.5, reorderLevel: 40 },
    { name: 'Amoxicillin', genericName: 'Amoxicillin', category: 'antibiotic', strength: '500mg', form: 'capsule', manufacturer: 'Sun Pharma', unitPrice: 8, reorderLevel: 20 },
    { name: 'Insulin', genericName: 'Insulin regular', category: 'antidiabetic', strength: '100IU/ml', form: 'injection', manufacturer: 'Novo Nordisk', unitPrice: 180, reorderLevel: 15 },
  ]);

  const in40 = addDays(new Date(), 18);
  const in200 = addDays(new Date(), 200);
  const in400 = addDays(new Date(), 400);

  const [amlNearExpiry, , aspBatch] = await StockBatch.create([
    { medicineId: amlodipine._id, batchNumber: 'AML-24A', quantityReceived: 80, quantityRemaining: 50, expiryDate: in40, costPrice: 2, supplier: 'MedSupply', receivedBy: adminUser._id },
    { medicineId: amlodipine._id, batchNumber: 'AML-25B', quantityReceived: 100, quantityRemaining: 100, expiryDate: in400, costPrice: 2.2, supplier: 'MedSupply', receivedBy: adminUser._id },
    { medicineId: aspirin._id, batchNumber: 'ASP-25A', quantityReceived: 200, quantityRemaining: 170, expiryDate: in200, costPrice: 0.8, supplier: 'City Drugs', receivedBy: adminUser._id },
    { medicineId: paracetamol._id, batchNumber: 'PCM-25A', quantityReceived: 300, quantityRemaining: 300, expiryDate: in400, costPrice: 0.4, supplier: 'City Drugs', receivedBy: adminUser._id },
    { medicineId: amoxicillin._id, batchNumber: 'AMX-25A', quantityReceived: 60, quantityRemaining: 60, expiryDate: in200, costPrice: 4, supplier: 'MedSupply', receivedBy: adminUser._id },
    { medicineId: insulin._id, batchNumber: 'INS-25A', quantityReceived: 8, quantityRemaining: 8, expiryDate: in40, costPrice: 120, supplier: 'ColdChain Pharma', receivedBy: adminUser._id },
  ]);

  await Dispense.create({
    dispenseNumber: 'RX-SEED-0001',
    patientId: john._id,
    doctorId: drReed._id,
    prescriptionId: johnRx._id,
    items: [
      {
        medicineId: amlodipine._id, name: 'Amlodipine', strength: '5mg', quantity: 30, unitPrice: 4.5, amount: 135,
        allocations: [{ batchId: amlNearExpiry._id, batchNumber: 'AML-24A', quantity: 30, expiryDate: in40 }],
      },
      {
        medicineId: aspirin._id, name: 'Aspirin', strength: '75mg', quantity: 30, unitPrice: 2, amount: 60,
        allocations: [{ batchId: aspBatch._id, batchNumber: 'ASP-25A', quantity: 30, expiryDate: in200 }],
      },
    ],
    totalAmount: 195,
    notes: 'Filled against cardiology prescription. Near-expiry amlodipine batch used first.',
    dispensedBy: adminUser._id,
    status: 'dispensed',
  });

  const [cbc, fbs, lipid] = await LabTest.create([
    { name: 'Complete blood count', code: 'CBC', category: 'hematology', sampleType: 'blood', price: 350, unit: '10^9/L', normalMin: 4, normalMax: 11, normalRange: '4–11 10^9/L', turnaroundHours: 6 },
    { name: 'Fasting blood sugar', code: 'FBS', category: 'biochemistry', sampleType: 'blood', price: 180, unit: 'mg/dL', normalMin: 70, normalMax: 99, normalRange: '70–99 mg/dL', turnaroundHours: 4 },
    { name: 'Lipid profile', code: 'LIPID', category: 'biochemistry', sampleType: 'blood', price: 650, unit: 'mg/dL', normalMax: 200, normalRange: '≤ 200 mg/dL', turnaroundHours: 12 },
  ]);

  await LabOrder.create({
    orderNumber: 'LAB-SEED-0001',
    patientId: john._id,
    doctorId: drReed._id,
    appointmentId: completedJohn._id,
    tests: [
      { testId: cbc._id, code: cbc.code, name: cbc.name, price: cbc.price, unit: cbc.unit, normalMin: 4, normalMax: 11, normalRange: cbc.normalRange, resultValue: '7.2', flag: 'normal' },
      { testId: lipid._id, code: lipid.code, name: lipid.name, price: lipid.price, unit: lipid.unit, normalMax: 200, normalRange: lipid.normalRange, resultValue: '228', flag: 'high', remarks: 'Dietary advice given' },
    ],
    totalAmount: cbc.price + lipid.price,
    priority: 'routine',
    status: 'completed',
    clinicalNotes: 'Baseline labs after chest tightness.',
    orderedAt: pastOccurrence(9, '10:40'),
    collectedAt: pastOccurrence(9, '11:00'),
    completedAt: pastOccurrence(9, '16:00'),
    reportedBy: adminUser._id,
  });

  await LabOrder.create({
    orderNumber: 'LAB-SEED-0002',
    patientId: maya._id,
    doctorId: drOrtiz._id,
    appointmentId: completedMaya._id,
    tests: [
      { testId: fbs._id, code: fbs.code, name: fbs.name, price: fbs.price, unit: fbs.unit, normalMin: 70, normalMax: 99, normalRange: fbs.normalRange },
    ],
    totalAmount: fbs.price,
    priority: 'urgent',
    status: 'sample_collected',
    clinicalNotes: 'Rule out metabolic trigger for migraine.',
    orderedAt: pastOccurrence(4, '10:50'),
    collectedAt: pastOccurrence(4, '11:10'),
  });

  /* --------------------------- staff & attendance --------------------------- */
  const staffMembers = await Staff.create([
    { employeeCode: 'STF-0001', name: 'Priya Nair', staffRole: 'nurse', departmentId: cardiology._id, phone: '+91 90000 10001', email: 'priya.nair@hospital.test' },
    { employeeCode: 'STF-0002', name: 'Rohit Verma', staffRole: 'receptionist', departmentId: general._id, phone: '+91 90000 10002', shiftStart: '08:00', shiftEnd: '16:00' },
    { employeeCode: 'STF-0003', name: 'Sunita Rao', staffRole: 'lab_technician', phone: '+91 90000 10003' },
    { employeeCode: 'STF-0004', name: 'Imran Qureshi', staffRole: 'pharmacist', phone: '+91 90000 10004', shiftStart: '10:00', shiftEnd: '18:00' },
    { employeeCode: 'STF-0005', name: 'Lakshmi Iyer', staffRole: 'nurse', departmentId: neurology._id, phone: '+91 90000 10005' },
  ]);

  // The previous 7 days (skipping Sundays): mostly present, a few late/absent/leave.
  const attendanceRows = [];
  for (let daysAgo = 1; daysAgo <= 7; daysAgo += 1) {
    const day = addDays(new Date(), -daysAgo);
    if (day.getUTCDay() === 0) continue;
    const date = toDateKey(day);
    staffMembers.forEach((member, i) => {
      const pick = (daysAgo + i) % 7;
      const base = { staffId: member._id, date, markedBy: adminUser._id };
      if (pick === 3) return attendanceRows.push({ ...base, status: 'absent' });
      if (pick === 5) return attendanceRows.push({ ...base, status: 'on_leave', notes: 'Approved leave' });
      const late = pick === 1;
      const inTime = late ? '09:40' : member.shiftStart;
      const checkIn = combineDateAndTime(date, inTime);
      const checkOut = combineDateAndTime(date, member.shiftEnd);
      return attendanceRows.push({
        ...base,
        status: late ? 'late' : 'present',
        checkIn,
        checkOut,
        workedMinutes: Math.floor((checkOut - checkIn) / 60000),
      });
    });
  }
  await Attendance.syncIndexes();
  await Attendance.create(attendanceRows);

  /* -------------------------------- report ------------------------------- */
  logger.info('Seed complete.');
  // eslint-disable-next-line no-console
  console.log(`
────────────────────────────────────────────────────────────
  Demo accounts (password for all: ${PASSWORD})
────────────────────────────────────────────────────────────
  admin    admin@hospital.test          Asha Menon
  doctor   doctor@hospital.test         Dr. Alice Reed (Cardiology, Mon–Fri)
  doctor   doctor.neuro@hospital.test   Dr. Ben Ortiz  (Neurology, Tue/Thu/Sat)
  doctor   doctor.gp@hospital.test      Dr. Chen Wu    (General Medicine)
  patient  patient@hospital.test        John Doe
  patient  patient.maya@hospital.test   Maya Singh
  patient  patient.omar@hospital.test   Omar Haddad
────────────────────────────────────────────────────────────
  ${await Department.countDocuments()} departments · ${await Doctor.countDocuments()} doctors · ${await Patient.countDocuments()} patients
  ${await Appointment.countDocuments()} appointments (${upcoming.length} upcoming) · ${await MedicalRecord.countDocuments()} records · ${await Invoice.countDocuments()} invoices
  ${await Medicine.countDocuments()} medicines · ${await Dispense.countDocuments()} dispenses · ${await LabTest.countDocuments()} lab tests · ${await LabOrder.countDocuments()} lab orders
  ${await Notification.countDocuments()} notifications (in-app + email channel)
  ${await Staff.countDocuments()} staff · ${await Attendance.countDocuments()} attendance records

  All times are UTC. Doctor availability is stored as UTC "HH:mm" windows.
────────────────────────────────────────────────────────────
`);

  await disconnectDB();
}

seed().catch(async (err) => {
  logger.error(`Seed failed: ${err.message}`);
  // eslint-disable-next-line no-console
  console.error(err);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
