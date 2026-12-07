import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import { randomUUID, randomBytes, createHash } from 'crypto';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { pool } from './db';
import { authenticate, allow, signToken, Role } from './security';
import { audit } from './audit';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') || 'http://localhost:3000' }));
app.use(express.json({ limit: '1mb' }));
app.use((req, _res, next) => { req.requestId = randomUUID(); next(); });
app.use((req, res, next) => { res.setHeader('X-Request-Id', req.requestId!); next(); });

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req,res)).catch(next);

app.get('/api/health', wrap(async (_req,res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok', service: 'medicore-api', database: 'connected' });
}));

app.post('/api/auth/login', wrap(async (req,res) => {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(8) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid email and password are required' } });
  const result = await pool.query('SELECT id, full_name, email, password_hash, role FROM users WHERE email=$1 AND is_active=true', [parsed.data.email.toLowerCase()]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(parsed.data.password, user.password_hash))) return res.status(401).json({ error: { code: 'LOGIN_FAILED', message: 'Email or password is incorrect' } });
  const patient = user.role === 'patient' ? await pool.query('SELECT id FROM patients WHERE user_id=$1',[user.id]) : { rows: [] };
  const token = signToken({ id: user.id, email: user.email, role: user.role as Role, patientId: patient.rows[0]?.id });
  await audit({ ...req, user: { id: user.id } } as Request, 'auth.login', 'user', user.id);
  res.json({ token, user: { id: user.id, name: user.full_name, email: user.email, role: user.role, patientId: patient.rows[0]?.id } });
}));


// Public patient self-registration. Staff accounts should be provisioned by an administrator.
app.post('/api/auth/signup', wrap(async (req,res) => {
  const p = z.object({
    fullName:z.string().min(2).max(140),
    email:z.string().email(),
    password:z.string().min(10).max(128),
    dateOfBirth:z.string().optional(),
    phone:z.string().max(30).optional()
  }).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Enter valid details; password must be at least 10 characters'}});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const hash=await bcrypt.hash(p.data.password,12);
    const u=await client.query(
      `INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,'patient') RETURNING id,email,full_name,role`,
      [p.data.fullName,p.data.email.toLowerCase(),hash]
    );
    const patient=await client.query(
      `INSERT INTO patients(user_id,patient_number,date_of_birth,phone) VALUES($1,$2,$3,$4) RETURNING id,patient_number`,
      [u.rows[0].id,`MC-${randomUUID().slice(0,8).toUpperCase()}`,p.data.dateOfBirth||null,p.data.phone||null]
    );
    await client.query('COMMIT');
    const token=signToken({id:u.rows[0].id,email:u.rows[0].email,role:'patient',patientId:patient.rows[0].id});
    res.status(201).json({token,user:{id:u.rows[0].id,name:u.rows[0].full_name,email:u.rows[0].email,role:'patient',patientId:patient.rows[0].id,patientNumber:patient.rows[0].patient_number}});
  } catch(e:any) {
    await client.query('ROLLBACK');
    if(e.code==='23505') return res.status(409).json({error:{code:'EMAIL_EXISTS',message:'An account with this email already exists'}});
    throw e;
  } finally { client.release(); }
}));

// Always return the same public response to avoid revealing whether an email is registered.
// One common account activation flow. Only patients may self-register; staff/admin accounts
// are created by an authenticated administrator and receive a one-time setup link by email.
app.post('/api/auth/activate', wrap(async(req,res)=>{
  const p=z.object({token:z.string().min(32),newPassword:z.string().min(10).max(128)}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Use a valid setup link and a password of at least 10 characters'}});
  const tokenHash=createHash('sha256').update(p.data.token).digest('hex');
  const c=await pool.connect();
  try {
    await c.query('BEGIN');
    const row=await c.query(`SELECT id,user_id FROM account_setup_tokens WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE`,[tokenHash]);
    if(!row.rowCount){await c.query('ROLLBACK');return res.status(400).json({error:{code:'INVALID_SETUP_LINK',message:'Setup link is invalid, expired or already used'}})}
    const hash=await bcrypt.hash(p.data.newPassword,12);
    await c.query('UPDATE users SET password_hash=$1,is_active=true WHERE id=$2',[hash,row.rows[0].user_id]);
    await c.query('UPDATE account_setup_tokens SET used_at=now() WHERE id=$1',[row.rows[0].id]);
    await c.query('COMMIT');
    res.json({message:'Password created. You can now sign in using your email and new password.'});
  } catch(e){await c.query('ROLLBACK');throw e;} finally {c.release();}
}));

app.post('/api/auth/password-reset/request', wrap(async(req,res)=>{
  const p=z.object({email:z.string().email()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Enter a valid email address'}});
  const found=await pool.query('SELECT id,email FROM users WHERE email=$1 AND is_active=true',[p.data.email.toLowerCase()]);
  if(found.rowCount) {
    const rawToken=randomBytes(32).toString('hex');
    const tokenHash=createHash('sha256').update(rawToken).digest('hex');
    await pool.query(
      `INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 minutes')`,
      [found.rows[0].id,tokenHash]
    );
    if(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM) {
      const transporter=nodemailer.createTransport({
        host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),
        secure:process.env.SMTP_SECURE==='true',
        auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}
      });
      const link=`${process.env.APP_URL||'http://localhost:3000'}/?resetToken=${rawToken}`;
      await transporter.sendMail({
        from:process.env.SMTP_FROM,to:found.rows[0].email,
        subject:'MediCore password reset',
        text:`A password reset was requested for your MediCore account. Open this link within 30 minutes: ${link}\nIf you did not request this, ignore this email.`
      });
    } else {
      console.warn('SMTP is not configured; password reset email was not sent.');
    }
  }
  res.json({message:'If an account exists for that email, password reset instructions will be sent.'});
}));

app.post('/api/auth/password-reset/confirm', wrap(async(req,res)=>{
  const p=z.object({token:z.string().min(32),newPassword:z.string().min(10).max(128)}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'A valid reset token and a password of at least 10 characters are required'}});
  const tokenHash=createHash('sha256').update(p.data.token).digest('hex');
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const record=await client.query(
      `SELECT id,user_id FROM password_reset_tokens
       WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now()
       FOR UPDATE`,[tokenHash]
    );
    if(!record.rowCount) {
      await client.query('ROLLBACK');
      return res.status(400).json({error:{code:'INVALID_RESET_TOKEN',message:'Reset link is invalid or expired'}});
    }
    const hash=await bcrypt.hash(p.data.newPassword,12);
    await client.query('UPDATE users SET password_hash=$1 WHERE id=$2',[hash,record.rows[0].user_id]);
    await client.query('UPDATE password_reset_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[record.rows[0].user_id]);
    await client.query('COMMIT');
    res.json({message:'Password updated successfully. Please sign in again.'});
  } catch(e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}));

app.use('/api', authenticate);

app.post('/api/admin/accounts', allow('admin','receptionist'), wrap(async(req,res)=>{
  const p=z.object({fullName:z.string().min(2).max(140),email:z.string().email(),role:z.enum(['admin','receptionist','doctor','nurse','patient','billing_officer','lab_technician']),departmentId:z.string().uuid().optional(),specialization:z.string().max(120).optional(),dateOfBirth:z.string().optional(),phone:z.string().max(30).optional(),sex:z.string().max(30).optional(),address:z.string().max(500).optional(),emergencyContact:z.string().max(100).optional()}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Please provide valid account details'}});
  if(req.user!.role==='receptionist' && p.data.role!=='patient')return res.status(403).json({error:{code:'FORBIDDEN',message:'Reception can create patient accounts only'}});
  const rawToken=randomBytes(32).toString('hex');
  const tokenHash=createHash('sha256').update(rawToken).digest('hex');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const temporaryHash=await bcrypt.hash(randomBytes(24).toString('hex'),12);
    const u=await client.query(`INSERT INTO users(full_name,email,password_hash,role,is_active) VALUES($1,$2,$3,$4,true) RETURNING id,email,full_name,role`,[p.data.fullName,p.data.email.toLowerCase(),temporaryHash,p.data.role]);
    let patient=null;
    if(p.data.role==='patient'){
      const pat=await client.query(`INSERT INTO patients(user_id,patient_number,date_of_birth,sex,phone,address,emergency_contact) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,patient_number`,[u.rows[0].id,`MC-${randomUUID().slice(0,8).toUpperCase()}`,p.data.dateOfBirth||null,p.data.sex||null,p.data.phone||null,p.data.address||null,p.data.emergencyContact||null]);
      patient=pat.rows[0];
    }
    if(p.data.role==='doctor'){
      let deptId=p.data.departmentId;
      if(!deptId){const d=await client.query(`SELECT id FROM departments WHERE name='General Medicine' LIMIT 1`);deptId=d.rows[0]?.id;}
      if(!deptId)throw new Error('Create a department before adding a doctor');
      await client.query(`INSERT INTO providers(user_id,department_id,specialization) VALUES($1,$2,$3)`,[u.rows[0].id,deptId,p.data.specialization||'General Medicine']);
    }
    await client.query(`INSERT INTO account_setup_tokens(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '24 hours')`,[u.rows[0].id,tokenHash]);
    await client.query('COMMIT');
    const setupLink=`${process.env.APP_URL||'http://localhost:3001'}/?setupToken=${rawToken}`;
    let emailSent=false;
    if(process.env.SMTP_HOST&&process.env.SMTP_USER&&process.env.SMTP_PASS&&process.env.SMTP_FROM){
      const transporter=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
      try {
        await transporter.sendMail({from:process.env.SMTP_FROM,to:u.rows[0].email,subject:'Your MediCore account is ready',text:`Hello ${u.rows[0].full_name},\n\nYour MediCore ${u.rows[0].role} account has been created. Set your password using this one-time link (valid for 24 hours):\n${setupLink}\n\nYour login ID is ${u.rows[0].email}.`});
        emailSent=true;
      } catch(mailError:any) { console.error('Account setup email failed:',mailError.message); }
    }
    await audit(req,'account.provision','user',u.rows[0].id);
    res.status(201).json({data:{id:u.rows[0].id,name:u.rows[0].full_name,email:u.rows[0].email,role:u.rows[0].role,patient, emailSent, ...(emailSent?{}:{setupLink})}});
  }catch(e:any){await client.query('ROLLBACK');if(e.code==='23505')return res.status(409).json({error:{code:'EMAIL_EXISTS',message:'This email already has a MediCore account'}});throw e;}finally{client.release();}
}));


app.get('/api/me', (req,res) => res.json({ user: req.user }));

app.get('/api/departments', wrap(async (_req,res) => {
  const r = await pool.query('SELECT id,name,description FROM departments ORDER BY name');
  res.json({ data: r.rows });
}));

app.get('/api/patients', allow('admin','doctor','nurse','receptionist','billing_officer','lab_technician'), wrap(async (req,res) => {
  const r = await pool.query(
    `SELECT p.id,p.patient_number,p.date_of_birth,p.sex,p.phone,p.created_at,u.full_name
     FROM patients p LEFT JOIN users u ON u.id=p.user_id ORDER BY p.created_at DESC LIMIT 200`);
  await audit(req,'patient.list','patient');
  res.json({ data: r.rows });
}));

app.post('/api/patients', allow('admin','receptionist'), wrap(async (req,res) => {
  const schema = z.object({
    fullName:z.string().min(2).max(140), email:z.string().email(), password:z.string().min(10),
    dateOfBirth:z.string().optional(), sex:z.string().max(30).optional(), phone:z.string().max(30).optional(), address:z.string().max(500).optional(), emergencyContact:z.string().max(100).optional()
  });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error:{code:'VALIDATION_ERROR',message:'Invalid patient details',details:p.error.flatten()} });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const hash = await bcrypt.hash(p.data.password, 12);
    const u = await client.query(`INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,'patient') RETURNING id`,
      [p.data.fullName,p.data.email.toLowerCase(),hash]);
    const patient = await client.query(
      `INSERT INTO patients(user_id,patient_number,date_of_birth,sex,phone,address,emergency_contact)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [u.rows[0].id,`MC-${Date.now()}`,p.data.dateOfBirth || null,p.data.sex || null,p.data.phone || null,p.data.address || null,p.data.emergencyContact || null]);
    await client.query('COMMIT');
    await audit(req,'patient.create','patient',patient.rows[0].id);
    res.status(201).json({ data: patient.rows[0] });
  } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}));

app.get('/api/providers', wrap(async (_req,res) => {
  const r = await pool.query(`SELECT p.id,p.department_id,p.specialization,u.full_name,d.name AS department
    FROM providers p JOIN users u ON u.id=p.user_id LEFT JOIN departments d ON d.id=p.department_id
    WHERE p.active=true ORDER BY u.full_name`);
  res.json({ data:r.rows });
}));

app.get('/api/availability', wrap(async(req,res)=>{
  const p=z.object({providerId:z.string().uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).safeParse(req.query);
  if(!p.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Choose a doctor and valid date'}});
  const day=new Date(`${p.data.date}T00:00:00`);
  if(Number.isNaN(day.getTime())||day.getDay()===0)return res.json({data:[]});
  const busy=await pool.query(`SELECT starts_at,ends_at FROM appointments WHERE provider_id=$1 AND status IN ('scheduled','checked_in') AND starts_at::date=$2::date`,[p.data.providerId,p.data.date]);
  const slots:string[]=[];
  for(let mins=9*60;mins<17*60;mins+=30){
    const h=String(Math.floor(mins/60)).padStart(2,'0'),m=String(mins%60).padStart(2,'0');
    const start=new Date(`${p.data.date}T${h}:${m}:00`);const end=new Date(start.getTime()+30*60000);
    if(start.getTime()<=Date.now())continue;
    const clash=busy.rows.some((b:any)=>start<new Date(b.ends_at)&&end>new Date(b.starts_at));
    if(!clash)slots.push(`${h}:${m}`);
  }
  res.json({data:slots});
}));

app.post('/api/appointments', allow('admin','receptionist','patient'), wrap(async (req,res) => {
  const s = z.object({ patientId:z.string().uuid().optional(), providerId:z.string().uuid(), startsAt:z.string().datetime(), endsAt:z.string().datetime(), reason:z.string().max(500).optional() });
  const p=s.safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid appointment details'}});
  const patientId = req.user!.role==='patient' ? req.user!.patientId : p.data.patientId;
  if(!patientId) return res.status(400).json({error:{code:'PATIENT_REQUIRED',message:'Patient record is required'}});
  try {
    const r=await pool.query(`INSERT INTO appointments(patient_id,provider_id,starts_at,ends_at,reason,created_by)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
      [patientId,p.data.providerId,p.data.startsAt,p.data.endsAt,p.data.reason || null,req.user!.id]);
    await audit(req,'appointment.create','appointment',r.rows[0].id);
    res.status(201).json({data:r.rows[0]});
  } catch(e:any) {
    if(e.code==='23P01') return res.status(409).json({error:{code:'APPOINTMENT_CONFLICT',message:'Provider already has an appointment in this time range'}});
    if(e.code==='23503') return res.status(400).json({error:{code:'INVALID_REFERENCE',message:'Patient or provider was not found'}});
    throw e;
  }
}));

app.get('/api/appointments', wrap(async (req,res) => {
  const params:any[]=[];
  let where='';
  if(req.user!.role==='patient'){ params.push(req.user!.patientId); where='WHERE a.patient_id=$1'; }
  else if(req.user!.role==='doctor'){
    const provider=await pool.query('SELECT id FROM providers WHERE user_id=$1 AND active=true',[req.user!.id]);
    if(!provider.rowCount)return res.json({data:[]});
    params.push(provider.rows[0].id);where='WHERE a.provider_id=$1';
  }
  const r=await pool.query(`SELECT a.*,u.full_name AS provider_name,p.patient_number
    FROM appointments a JOIN providers pr ON pr.id=a.provider_id JOIN users u ON u.id=pr.user_id
    JOIN patients p ON p.id=a.patient_id ${where} ORDER BY a.starts_at DESC LIMIT 200`,params);
  res.json({data:r.rows});
}));

app.patch('/api/appointments/:id/cancel', wrap(async (req,res) => {
  const r=await pool.query(`UPDATE appointments SET status='cancelled' WHERE id=$1
    AND ($2 <> 'patient' OR patient_id=$3) AND status IN ('scheduled','checked_in') RETURNING *`,
    [String(req.params.id),req.user!.role,req.user!.patientId || null]);
  if(!r.rowCount) return res.status(404).json({error:{code:'NOT_FOUND',message:'Active appointment not found'}});
  await audit(req,'appointment.cancel','appointment',String(req.params.id));
  res.json({data:r.rows[0]});
}));

app.post('/api/encounters', allow('admin','doctor','nurse'), wrap(async(req,res)=>{
  const p=z.object({patientId:z.string().uuid(),providerId:z.string().uuid(),appointmentId:z.string().uuid().optional(),notes:z.string().max(5000).optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid encounter details'}});
  const r=await pool.query(`INSERT INTO encounters(patient_id,provider_id,appointment_id,notes)
    VALUES($1,$2,$3,$4) RETURNING *`,[p.data.patientId,p.data.providerId,p.data.appointmentId||null,p.data.notes||null]);
  await audit(req,'encounter.create','encounter',r.rows[0].id);
  res.status(201).json({data:r.rows[0]});
}));

app.get('/api/encounters', allow('admin','doctor','nurse'), wrap(async(_req,res)=>{
  const r=await pool.query('SELECT * FROM encounters ORDER BY created_at DESC LIMIT 200'); res.json({data:r.rows});
}));


app.post('/api/prescriptions', allow('admin','doctor'), wrap(async(req,res)=>{
  const p=z.object({
    encounterId:z.string().uuid(),
    medicationName:z.string().min(2).max(160),
    dosage:z.string().min(1).max(100),
    instructions:z.string().max(2000).optional(),
    frequency:z.string().max(100).optional(),
    route:z.string().max(80).optional(),
    durationDays:z.number().int().positive().max(365).optional(),
    quantity:z.string().max(100).optional(),
    startDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    scheduledTimes:z.array(z.string().datetime()).max(100).optional()
  }).safeParse(req.body);

  if(!p.success)
    return res.status(400).json({
      error:{code:'VALIDATION_ERROR',message:'Invalid prescription details'}
    });

  if(p.data.startDate && p.data.endDate && p.data.endDate < p.data.startDate)
    return res.status(400).json({
      error:{code:'INVALID_DATES',message:'End date cannot be before start date'}
    });

  const client=await pool.connect();

  try{
    await client.query('BEGIN');

    const encounter=await client.query(
      'SELECT id,patient_id,provider_id FROM encounters WHERE id=$1',
      [p.data.encounterId]
    );

    if(!encounter.rowCount){
      await client.query('ROLLBACK');
      return res.status(404).json({
        error:{code:'ENCOUNTER_NOT_FOUND',message:'Encounter not found'}
      });
    }

    if(req.user!.role==='doctor'){
      const provider=await client.query(
        'SELECT id FROM providers WHERE user_id=$1 AND active=true',
        [req.user!.id]
      );

      if(!provider.rowCount || provider.rows[0].id!==encounter.rows[0].provider_id){
        await client.query('ROLLBACK');
        return res.status(403).json({
          error:{code:'FORBIDDEN',message:'You can prescribe only for your own encounters'}
        });
      }
    }

    const d=p.data;

    const result=await client.query(
      `INSERT INTO prescriptions(
        encounter_id,medication_name,dosage,instructions,
        prescribed_by,frequency,route,duration_days,quantity,
        start_date,end_date
      )
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      RETURNING *`,
      [
        d.encounterId,d.medicationName,d.dosage,d.instructions||null,
        req.user!.id,d.frequency||null,d.route||null,
        d.durationDays||null,d.quantity||null,
        d.startDate||null,d.endDate||null
      ]
    );

    const prescription=result.rows[0];

    for(const scheduledTime of (d.scheduledTimes||[])){
      await client.query(
        `INSERT INTO medication_administrations(
          prescription_id,scheduled_for
        ) VALUES($1,$2)
        ON CONFLICT(prescription_id,scheduled_for) DO NOTHING`,
        [prescription.id,scheduledTime]
      );
    }

    await client.query('COMMIT');

    await audit(req,'prescription.create','prescription',prescription.id);

    res.status(201).json({data:prescription});

  }catch(e){
    await client.query('ROLLBACK');
    throw e;
  }finally{
    client.release();
  }
}));


// ================================================
// MEDICATION MANAGEMENT - DOCTOR / NURSE
// ================================================

// View prescriptions and their dose schedules
app.get('/api/prescriptions',
  allow('admin','doctor','nurse','patient'),
  wrap(async(req,res)=>{

    const params:any[]=[];
    let where='';

    if(req.user!.role==='patient'){
      params.push(req.user!.patientId);
      where='WHERE e.patient_id=$1';
    }else if(req.user!.role==='doctor'){
      const provider=await pool.query(
        'SELECT id FROM providers WHERE user_id=$1 AND active=true',
        [req.user!.id]
      );

      if(!provider.rowCount)
        return res.json({data:[]});

      params.push(provider.rows[0].id);
      where='WHERE e.provider_id=$1';
    }else if(req.query.patientId){
      params.push(String(req.query.patientId));
      where='WHERE e.patient_id=$1';
    }

    const result=await pool.query(
      `SELECT pr.*,e.patient_id,p.patient_number,
        u.full_name AS patient_name,
        COALESCE(
          (SELECT jsonb_agg(to_jsonb(ma) ORDER BY ma.scheduled_for)
           FROM medication_administrations ma
           WHERE ma.prescription_id=pr.id),
          '[]'::jsonb
        ) AS schedule
       FROM prescriptions pr
       JOIN encounters e ON e.id=pr.encounter_id
       JOIN patients p ON p.id=e.patient_id
       LEFT JOIN users u ON u.id=p.user_id
       ${where}
       ORDER BY pr.created_at DESC
       LIMIT 300`,
      params
    );

    res.json({data:result.rows});
}));


// Nurse medication administration dashboard
app.get('/api/medication-administrations',
  allow('admin','nurse','doctor'),
  wrap(async(req,res)=>{

    const params:any[]=[];
    const conditions:string[]=[];

    if(req.query.date){
      params.push(String(req.query.date));
      conditions.push(`ma.scheduled_for::date=$${params.length}::date`);
    }

    if(req.query.patientId){
      params.push(String(req.query.patientId));
      conditions.push(`e.patient_id=$${params.length}`);
    }

    if(req.user!.role==='doctor'){
      const provider=await pool.query(
        'SELECT id FROM providers WHERE user_id=$1 AND active=true',
        [req.user!.id]
      );

      if(!provider.rowCount)
        return res.json({data:[]});

      params.push(provider.rows[0].id);
      conditions.push(`e.provider_id=$${params.length}`);
    }

    const where=conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const result=await pool.query(
      `SELECT ma.*,pr.medication_name,pr.dosage,
        pr.frequency,pr.route,pr.instructions,
        e.patient_id,p.patient_number,u.full_name AS patient_name,
        recorder.full_name AS recorded_by_name
       FROM medication_administrations ma
       JOIN prescriptions pr ON pr.id=ma.prescription_id
       JOIN encounters e ON e.id=pr.encounter_id
       JOIN patients p ON p.id=e.patient_id
       LEFT JOIN users u ON u.id=p.user_id
       LEFT JOIN users recorder ON recorder.id=ma.administered_by
       ${where}
       ORDER BY ma.scheduled_for ASC
       LIMIT 500`,
      params
    );

    res.json({data:result.rows});
}));


// Nurse records medication administration status
app.patch('/api/medication-administrations/:id/status',
  allow('admin','nurse'),
  wrap(async(req,res)=>{

    const p=z.object({
      status:z.enum(['given','missed','refused','held']),
      notes:z.string().max(1000).optional()
    }).safeParse(req.body);

    if(!p.success)
      return res.status(400).json({
        error:{code:'VALIDATION_ERROR',message:'Invalid medication status'}
      });

    const result=await pool.query(
      `UPDATE medication_administrations
       SET status=$2,
           administered_by=$3,
           administered_at=CASE WHEN $2='given' THEN now() ELSE NULL END,
           notes=$4,
           updated_at=now()
       WHERE id=$1 AND status='pending'
       RETURNING *`,
      [
        String(req.params.id),
        p.data.status,
        req.user!.id,
        p.data.notes||null
      ]
    );

    if(!result.rowCount)
      return res.status(404).json({
        error:{code:'NOT_FOUND',message:'Pending medication dose not found or already recorded'}
      });

    await audit(
      req,
      'medication.administration',
      'medication_administration',
      String(req.params.id)
    );

    res.json({data:result.rows[0]});
}));


// ================================================
// SURGERY / OPERATION MANAGEMENT
// ================================================

// View operation schedule and history
app.get('/api/surgeries',
  allow('admin','doctor','nurse','receptionist','patient'),
  wrap(async(req,res)=>{

    const params:any[]=[];
    let where='';

    if(req.user!.role==='patient'){
      params.push(req.user!.patientId);
      where='WHERE s.patient_id=$1';
    }else if(req.user!.role==='doctor'){
      const provider=await pool.query(
        'SELECT id FROM providers WHERE user_id=$1 AND active=true',
        [req.user!.id]
      );

      if(!provider.rowCount)
        return res.json({data:[]});

      params.push(provider.rows[0].id);
      where='WHERE s.surgeon_provider_id=$1';
    }else if(req.query.patientId){
      params.push(String(req.query.patientId));
      where='WHERE s.patient_id=$1';
    }

    const result=await pool.query(
      `SELECT s.*,p.patient_number,
        pu.full_name AS patient_name,
        du.full_name AS surgeon_name,
        d.name AS department
       FROM surgeries s
       JOIN patients p ON p.id=s.patient_id
       LEFT JOIN users pu ON pu.id=p.user_id
       JOIN providers pr ON pr.id=s.surgeon_provider_id
       JOIN users du ON du.id=pr.user_id
       LEFT JOIN departments d ON d.id=s.department_id
       ${where}
       ORDER BY s.scheduled_at DESC NULLS LAST
       LIMIT 300`,
      params
    );

    res.json({data:result.rows});
}));


// Doctor / admin creates operation request
app.post('/api/surgeries',
  allow('admin','doctor'),
  wrap(async(req,res)=>{

    const p=z.object({
      patientId:z.string().uuid(),
      encounterId:z.string().uuid().optional(),
      surgeonProviderId:z.string().uuid().optional(),
      procedureName:z.string().min(2).max(200),
      departmentId:z.string().uuid().optional(),
      scheduledAt:z.string().datetime().optional(),
      anesthesiaType:z.string().max(100).optional(),
      operationNotes:z.string().max(5000).optional()
    }).safeParse(req.body);

    if(!p.success)
      return res.status(400).json({
        error:{code:'VALIDATION_ERROR',message:'Invalid operation details'}
      });

    let surgeonProviderId=p.data.surgeonProviderId;

    if(req.user!.role==='doctor'){
      const provider=await pool.query(
        'SELECT id FROM providers WHERE user_id=$1 AND active=true',
        [req.user!.id]
      );

      if(!provider.rowCount)
        return res.status(403).json({
          error:{code:'PROVIDER_NOT_FOUND',message:'Doctor provider profile not found'}
        });

      surgeonProviderId=provider.rows[0].id;
    }

    if(!surgeonProviderId)
      return res.status(400).json({
        error:{code:'SURGEON_REQUIRED',message:'Select a surgeon'}
      });

    const result=await pool.query(
      `INSERT INTO surgeries(
        patient_id,encounter_id,surgeon_provider_id,scheduled_by,
        procedure_name,department_id,scheduled_at,
        anesthesia_type,operation_notes,status
      )
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *`,
      [
        p.data.patientId,
        p.data.encounterId||null,
        surgeonProviderId,
        req.user!.id,
        p.data.procedureName,
        p.data.departmentId||null,
        p.data.scheduledAt||null,
        p.data.anesthesiaType||null,
        p.data.operationNotes||null,
        p.data.scheduledAt?'scheduled':'requested'
      ]
    );

    await audit(req,'surgery.create','surgery',result.rows[0].id);

    res.status(201).json({data:result.rows[0]});
}));


// Update operation status and notes
app.patch('/api/surgeries/:id/status',
  allow('admin','doctor'),
  wrap(async(req,res)=>{

    const p=z.object({
      status:z.enum([
        'scheduled',
        'in_progress',
        'completed',
        'cancelled',
        'postponed'
      ]),
      operationNotes:z.string().max(5000).optional(),
      outcome:z.string().max(3000).optional(),
      cancellationReason:z.string().max(1000).optional()
    }).safeParse(req.body);

    if(!p.success)
      return res.status(400).json({
        error:{code:'VALIDATION_ERROR',message:'Invalid surgery status'}
      });

    if(p.data.status==='cancelled' && !p.data.cancellationReason)
      return res.status(400).json({
        error:{code:'CANCELLATION_REASON_REQUIRED',message:'Enter cancellation reason'}
      });

    const params:any[]=[
      String(req.params.id),
      p.data.status,
      p.data.operationNotes||null,
      p.data.outcome||null,
      p.data.cancellationReason||null
    ];

    let doctorFilter='';

    if(req.user!.role==='doctor'){
      const provider=await pool.query(
        'SELECT id FROM providers WHERE user_id=$1 AND active=true',
        [req.user!.id]
      );

      if(!provider.rowCount)
        return res.status(403).json({
          error:{code:'PROVIDER_NOT_FOUND',message:'Doctor provider profile not found'}
        });

      params.push(provider.rows[0].id);
      doctorFilter=`AND surgeon_provider_id=$${params.length}`;
    }

    const result=await pool.query(
      `UPDATE surgeries
       SET status=$2,
           operation_notes=COALESCE($3,operation_notes),
           outcome=COALESCE($4,outcome),
           cancellation_reason=COALESCE($5,cancellation_reason),
           started_at=CASE
             WHEN $2='in_progress' AND started_at IS NULL THEN now()
             ELSE started_at END,
           completed_at=CASE
             WHEN $2='completed' THEN now()
             ELSE completed_at END,
           updated_at=now()
       WHERE id=$1 ${doctorFilter}
       RETURNING *`,
      params
    );

    if(!result.rowCount)
      return res.status(404).json({
        error:{code:'NOT_FOUND',message:'Operation not found or not assigned to you'}
      });

    await audit(req,'surgery.status.update','surgery',String(req.params.id));

    res.json({data:result.rows[0]});
}));



app.post('/api/lab-orders', allow('admin','doctor','nurse'), wrap(async(req,res)=>{
  const p=z.object({encounterId:z.string().uuid(),patientId:z.string().uuid(),testName:z.string().min(2)}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid lab order'}});
  const r=await pool.query(`INSERT INTO lab_orders(encounter_id,patient_id,test_name) VALUES($1,$2,$3) RETURNING *`,
    [p.data.encounterId,p.data.patientId,p.data.testName]);
  await audit(req,'lab_order.create','lab_order',r.rows[0].id);
  res.status(201).json({data:r.rows[0]});
}));

app.patch('/api/lab-orders/:id/result', allow('admin','lab_technician'), wrap(async(req,res)=>{
  const p=z.object({resultValue:z.string().min(1),unit:z.string().optional(),referenceRange:z.string().optional(),notes:z.string().optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid lab result'}});
  const r=await pool.query(`UPDATE lab_orders SET status='resulted',result_value=$2,unit=$3,reference_range=$4,result_notes=$5,resulted_at=now()
    WHERE id=$1 AND status IN ('ordered','collected') RETURNING *`,
    [String(req.params.id),p.data.resultValue,p.data.unit||null,p.data.referenceRange||null,p.data.notes||null]);
  if(!r.rowCount) return res.status(404).json({error:{code:'NOT_FOUND',message:'Open lab order not found'}});
  await audit(req,'lab_order.result','lab_order',String(req.params.id));
  res.json({data:r.rows[0]});
}));

app.post('/api/invoices', allow('admin','billing_officer'), wrap(async(req,res)=>{
  const p=z.object({patientId:z.string().uuid(),encounterId:z.string().uuid().optional(),amountCents:z.number().int().nonnegative(),description:z.string().max(500).optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid invoice'}});
  const r=await pool.query(`INSERT INTO invoices(patient_id,encounter_id,amount_cents,description)
    VALUES($1,$2,$3,$4) RETURNING *`,[p.data.patientId,p.data.encounterId||null,p.data.amountCents,p.data.description||null]);
  await audit(req,'invoice.create','invoice',r.rows[0].id);
  res.status(201).json({data:r.rows[0]});
}));
app.get('/api/invoices', allow('admin','billing_officer'), wrap(async(_req,res)=>{
  const r=await pool.query('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 200');res.json({data:r.rows});
}));

app.post('/api/consents', allow('admin','doctor','nurse','receptionist'), wrap(async(req,res)=>{
  const p=z.object({patientId:z.string().uuid(),consentType:z.string().min(2),granted:z.boolean(),notes:z.string().optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid consent record'}});
  const r=await pool.query(`INSERT INTO consents(patient_id,consent_type,granted,recorded_by,notes)
    VALUES($1,$2,$3,$4,$5) RETURNING *`,[p.data.patientId,p.data.consentType,p.data.granted,req.user!.id,p.data.notes||null]);
  await audit(req,'consent.record','consent',r.rows[0].id);
  res.status(201).json({data:r.rows[0]});
}));
app.get('/api/audit', allow('admin'), wrap(async(_req,res)=>{
  const r=await pool.query('SELECT id,actor_id,action,resource_type,resource_id,request_id,created_at FROM audit_logs ORDER BY created_at DESC LIMIT 300');
  res.json({data:r.rows});
}));

// Educational FHIR-shaped adapter for synthetic resources only.
app.get('/api/fhir/Patient', allow('admin','doctor','nurse','receptionist','lab_technician'), wrap(async(_req,res)=>{
  const r=await pool.query(`SELECT p.id,p.patient_number,u.full_name,p.date_of_birth,p.sex
    FROM patients p LEFT JOIN users u ON u.id=p.user_id LIMIT 100`);
  res.json({resourceType:'Bundle',type:'searchset',entry:r.rows.map(x=>({resource:{resourceType:'Patient',id:x.id,identifier:[{value:x.patient_number}],name:[{text:x.full_name}],birthDate:x.date_of_birth,gender:x.sex}}))});
}));
app.post('/api/fhir/Patient', allow('admin','receptionist'), (req,res)=>res.status(501).json({error:{code:'SANDBOX_ADAPTER',message:'FHIR write mapping is intentionally not enabled in this MVP'}}));
app.get('/api/fhir/Appointment', allow('admin','doctor','nurse','receptionist'), wrap(async(_req,res)=>{
  const r=await pool.query('SELECT id,patient_id,provider_id,starts_at,ends_at,status FROM appointments LIMIT 100');
  res.json({resourceType:'Bundle',type:'searchset',entry:r.rows.map(x=>({resource:{resourceType:'Appointment',id:x.id,status:x.status, start:x.starts_at,end:x.ends_at, participant:[{actor:{reference:`Patient/${x.patient_id}`}},{actor:{reference:`Practitioner/${x.provider_id}`}}]}}))});
}));


// Hospital front-desk search: staff can find synthetic patient records by name, phone or ID.
app.get('/api/patients/search', allow('admin','receptionist','doctor','nurse','billing_officer','lab_technician'), wrap(async(req,res)=>{
  const q=String(req.query.q||'').trim();
  if(q.length<2) return res.json({data:[]});
  const r=await pool.query(`SELECT p.id,p.patient_number,p.date_of_birth,p.sex,p.phone,p.address,p.emergency_contact,
    u.full_name,u.email FROM patients p LEFT JOIN users u ON u.id=p.user_id
    WHERE u.full_name ILIKE $1 OR p.phone ILIKE $1 OR p.patient_number ILIKE $1
    ORDER BY u.full_name LIMIT 30`,[`%${q}%`]);
  await audit(req,'patient.search','patient',undefined,{query_length:q.length});
  res.json({data:r.rows});
}));

app.get('/api/patients/:id/overview', wrap(async(req,res)=>{
  const isPatient=req.user!.role==='patient';
  if(isPatient && req.user!.patientId!==String(req.params.id)) return res.status(403).json({error:{code:'FORBIDDEN',message:'You can only view your own patient record'}});
  if(!isPatient && !['admin','receptionist','doctor','nurse','billing_officer','lab_technician'].includes(req.user!.role))
    return res.status(403).json({error:{code:'FORBIDDEN',message:'Not permitted'}});
  const patient=await pool.query(`SELECT p.*,u.full_name,u.email FROM patients p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=$1`,[String(req.params.id)]);
  if(!patient.rowCount) return res.status(404).json({error:{code:'NOT_FOUND',message:'Patient not found'}});
  const [admissions,appointments,vitals,treatments,encounters,labOrders,invoices]=await Promise.all([
    pool.query(`SELECT a.*,r.room_number,r.ward,r.room_type,r.floor,b.bed_number FROM admissions a JOIN beds b ON b.id=a.bed_id JOIN rooms r ON r.id=b.room_id WHERE a.patient_id=$1 ORDER BY a.admitted_at DESC LIMIT 20`,[String(req.params.id)]),
    pool.query(`SELECT a.id,a.starts_at,a.ends_at,a.status,a.reason,u.full_name AS doctor_name,d.name AS department FROM appointments a JOIN providers pr ON pr.id=a.provider_id JOIN users u ON u.id=pr.user_id LEFT JOIN departments d ON d.id=pr.department_id WHERE a.patient_id=$1 ORDER BY a.starts_at DESC LIMIT 30`,[String(req.params.id)]),
    pool.query('SELECT * FROM vital_signs WHERE patient_id=$1 ORDER BY recorded_at DESC LIMIT 20',[String(req.params.id)]),
    pool.query(`SELECT t.*,u.full_name AS author_name,u.role AS author_role FROM treatment_notes t JOIN users u ON u.id=t.author_id WHERE t.patient_id=$1 ORDER BY t.created_at DESC LIMIT 30`,[String(req.params.id)]),
    pool.query(`SELECT e.id,e.status,e.notes,e.created_at,u.full_name AS doctor_name FROM encounters e JOIN providers pr ON pr.id=e.provider_id JOIN users u ON u.id=pr.user_id WHERE e.patient_id=$1 ORDER BY e.created_at DESC LIMIT 20`,[String(req.params.id)]),
    pool.query('SELECT * FROM lab_orders WHERE patient_id=$1 ORDER BY created_at DESC LIMIT 30',[String(req.params.id)]),
    pool.query('SELECT * FROM invoices WHERE patient_id=$1 ORDER BY created_at DESC LIMIT 30',[String(req.params.id)])
  ]);
  await audit(req,'patient.view','patient',String(req.params.id));
  res.json({data:{patient:patient.rows[0],admissions:admissions.rows,appointments:appointments.rows,vitals:vitals.rows,treatments:treatments.rows,encounters:encounters.rows,labOrders:labOrders.rows,invoices:invoices.rows}});
}));

app.get('/api/rooms', allow('admin','receptionist','doctor','nurse'), wrap(async(_req,res)=>{
  const r=await pool.query(`SELECT r.id,r.room_number,r.ward,r.room_type,r.floor,b.id AS bed_id,b.bed_number,b.status
    FROM rooms r JOIN beds b ON b.room_id=r.id WHERE r.active=true ORDER BY r.room_type,r.room_number,b.bed_number`);
  res.json({data:r.rows});
}));

app.post('/api/admissions', allow('admin','receptionist'), wrap(async(req,res)=>{
  const p=z.object({patientId:z.string().uuid(),bedId:z.string().uuid(),admissionType:z.enum(['inpatient','icu','emergency','observation']).default('inpatient'),diagnosis:z.string().max(2000).optional(),attendingProviderId:z.string().uuid().optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Valid patient, bed and admission type are required'}});
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    const bed=await c.query('SELECT b.status,r.room_type FROM beds b JOIN rooms r ON r.id=b.room_id WHERE b.id=$1 FOR UPDATE OF b',[p.data.bedId]);
    if(!bed.rowCount){await c.query('ROLLBACK');return res.status(404).json({error:{code:'BED_NOT_FOUND',message:'Bed not found'}});}
    if(bed.rows[0].status!=='available'){await c.query('ROLLBACK');return res.status(409).json({error:{code:'BED_UNAVAILABLE',message:'Selected bed is not available'}});}
    if(p.data.admissionType==='icu' && bed.rows[0].room_type!=='icu'){await c.query('ROLLBACK');return res.status(400).json({error:{code:'ICU_BED_REQUIRED',message:'Select a bed in the ICU ward for ICU admission'}});}
    const active=await c.query("SELECT id FROM admissions WHERE patient_id=$1 AND status='admitted' LIMIT 1",[p.data.patientId]);
    if(active.rowCount){await c.query('ROLLBACK');return res.status(409).json({error:{code:'ALREADY_ADMITTED',message:'Patient already has an active admission'}});}
    const a=await c.query(`INSERT INTO admissions(patient_id,bed_id,admitted_by,attending_provider_id,admission_type,diagnosis)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[p.data.patientId,p.data.bedId,req.user!.id,p.data.attendingProviderId||null,p.data.admissionType,p.data.diagnosis||null]);
    await c.query("UPDATE beds SET status='occupied' WHERE id=$1",[p.data.bedId]);
    await c.query('COMMIT');
    await audit(req,'admission.create','admission',a.rows[0].id);
    res.status(201).json({data:a.rows[0]});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}));

app.patch('/api/admissions/:id/discharge', allow('admin','receptionist','doctor'), wrap(async(req,res)=>{
  const p=z.object({notes:z.string().max(2000).optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid discharge notes'}});
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    const a=await c.query("UPDATE admissions SET status='discharged',discharged_at=now(),discharge_notes=$2 WHERE id=$1 AND status='admitted' RETURNING bed_id,patient_id",[String(req.params.id),p.data.notes||null]);
    if(!a.rowCount){await c.query('ROLLBACK');return res.status(404).json({error:{code:'NOT_FOUND',message:'Active admission not found'}});}
    await c.query("UPDATE beds SET status='available' WHERE id=$1",[a.rows[0].bed_id]);
    await c.query('COMMIT');
    await audit(req,'admission.discharge','admission',String(req.params.id));
    res.json({message:'Patient discharged and bed released'});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}));

app.post('/api/vitals', allow('admin','doctor','nurse'), wrap(async(req,res)=>{
  const p=z.object({patientId:z.string().uuid(),temperatureC:z.number().min(25).max(45).optional(),systolicBp:z.number().int().min(40).max(300).optional(),diastolicBp:z.number().int().min(20).max(200).optional(),pulseBpm:z.number().int().min(20).max(250).optional(),respiratoryRate:z.number().int().min(4).max(80).optional(),spo2Percent:z.number().min(50).max(100).optional(),notes:z.string().max(1000).optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Check vital sign values'}});
  const d=p.data;
  const r=await pool.query(`INSERT INTO vital_signs(patient_id,recorded_by,temperature_c,systolic_bp,diastolic_bp,pulse_bpm,respiratory_rate,spo2_percent,notes)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[d.patientId,req.user!.id,d.temperatureC??null,d.systolicBp??null,d.diastolicBp??null,d.pulseBpm??null,d.respiratoryRate??null,d.spo2Percent??null,d.notes||null]);
  await audit(req,'vitals.record','vital_signs',r.rows[0].id);res.status(201).json({data:r.rows[0]});
}));

app.post('/api/treatment-notes', allow('admin','doctor','nurse'), wrap(async(req,res)=>{
  const p=z.object({patientId:z.string().uuid(),noteType:z.enum(['doctor_note','nursing_note','treatment_update']),diagnosis:z.string().max(2000).optional(),treatment:z.string().min(2).max(5000),followUp:z.string().max(2000).optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Treatment note is required'}});
  if(req.user!.role==='nurse' && p.data.noteType==='doctor_note') return res.status(403).json({error:{code:'FORBIDDEN',message:'Nurses cannot create doctor diagnosis notes'}});
  const d=p.data;
  const r=await pool.query(`INSERT INTO treatment_notes(patient_id,author_id,note_type,diagnosis,treatment,follow_up) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[d.patientId,req.user!.id,d.noteType,d.diagnosis||null,d.treatment,d.followUp||null]);
  await audit(req,'treatment_note.create','treatment_note',r.rows[0].id);res.status(201).json({data:r.rows[0]});
}));

app.use((err:any,req:Request,res:Response,_next:NextFunction)=>{
  console.error(JSON.stringify({requestId:req.requestId,error:err?.message || 'unknown'}));
  res.status(500).json({error:{code:'INTERNAL_ERROR',message:'An unexpected server error occurred',requestId:req.requestId}});
});

async function seed() {
  // Demo-only credentials for local assessment. Change them before any public deployment.
  const demoPassword='Suraj@1234';
  const passwordHash=await bcrypt.hash(demoPassword,12);
  const accounts=[
    ['Suraj Vishwakarma - Admin','admin@medicore.local','admin'],
    ['Suraj Reception','reception@medicore.local','receptionist'],
    ['Dr. Suraj','doctor@medicore.local','doctor'],
    ['Suraj Nurse','nurse@medicore.local','nurse'],
    ['Suraj Patient','patient@medicore.local','patient']
  ] as const;
  const ids:Record<string,string>={};
  for(const [name,email,role] of accounts){
    const r=await pool.query(`INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,$4)
      ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name,password_hash=EXCLUDED.password_hash,is_active=true
      RETURNING id`,[name,email,passwordHash,role]);
    ids[role]=r.rows[0].id;
  }
  const dept=await pool.query("SELECT id FROM departments WHERE name='General Medicine' LIMIT 1");
  const provider=await pool.query(`INSERT INTO providers(user_id,department_id,specialization) VALUES($1,$2,'General Medicine')
    ON CONFLICT(user_id) DO UPDATE SET department_id=EXCLUDED.department_id,specialization=EXCLUDED.specialization RETURNING id`,[ids.doctor,dept.rows[0]?.id]);
  const pat=await pool.query(`INSERT INTO patients(user_id,patient_number,date_of_birth,sex,phone,address,emergency_contact)
    VALUES($1,'MC-DEMO-SURAJ','1998-01-01','unspecified','9000000000','Demo Address, Indore','9000000001')
    ON CONFLICT(user_id) DO UPDATE SET date_of_birth=EXCLUDED.date_of_birth,phone=EXCLUDED.phone,address=EXCLUDED.address,emergency_contact=EXCLUDED.emergency_contact RETURNING id`,[ids.patient]);
  // Keep demo records idempotent; a single seeded bed admission is not created automatically.
  console.log(`Demo roles ready. Shared demo password: ${demoPassword}. Demo patient: ${pat.rows[0].id}. Provider: ${provider.rows[0].id}`);
}

const port = Number(process.env.PORT || 5000);

async function startServer() {
  try {
    if (
      process.env.NODE_ENV !== 'production' &&
      process.env.ENABLE_DEMO_SEED === 'true'
    ) {
      await seed();
      console.log('Local demo seed completed.');
    }

    app.listen(port, () => {
      console.log(`MediCore API running on port ${port}`);
    });
  } catch (err: any) {
    console.error('Startup failed', err.message);
    process.exit(1);
  }
}

startServer();